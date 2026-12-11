from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
from collections import defaultdict, deque
import uvicorn
import os
import uuid
from pathlib import Path
from typing import Optional, List, Dict, Any
import asyncio
import time
import shutil
import threading
import ipaddress
import re
import socket
from urllib.parse import urlparse
from PIL import Image, ImageOps, UnidentifiedImageError
import yt_dlp

# Prevent Pillow decompression bomb DoS attacks (cap at 40 megapixels)
Image.MAX_IMAGE_PIXELS = 40_000_000
MAX_UPLOAD_FILES = 20
MAX_UPLOAD_FILE_BYTES = 25 * 1024 * 1024  # 25 MB per image
MAX_URL_LENGTH = 2048
import logging
import traceback
from threading import Lock
from starlette.concurrency import run_in_threadpool

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

from rembg import remove, new_session

ALLOWED_REMBG_MODELS = {
    "isnet-general-use",
    "birefnet-general-lite",
    "birefnet-general",
    "birefnet-portrait",
    "u2net_human_seg",
    "isnet-anime",
    "u2net",
    "u2netp",
    "silueta",
}
DEFAULT_REMBG_MODEL = "isnet-general-use"
_rembg_sessions: Dict[str, Any] = {}
_rembg_session_lock = Lock()


def get_rembg_session(model_name: str):
    """Return a cached ONNX session for the requested rembg model."""
    resolved_model = model_name if model_name in ALLOWED_REMBG_MODELS else DEFAULT_REMBG_MODEL
    with _rembg_session_lock:
        if resolved_model not in _rembg_sessions:
            logger.info(f"Initializing rembg ONNX session for model: {resolved_model}")
            _rembg_sessions[resolved_model] = new_session(resolved_model)
        return _rembg_sessions[resolved_model], resolved_model

app = FastAPI(title="Unified Tools API")


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    response.headers.setdefault("Cross-Origin-Resource-Policy", "same-site")
    return response


# Lightweight in-memory sliding-window rate limiter per client IP
_rate_limit_buckets: Dict[str, deque] = defaultdict(deque)
_rate_limit_lock = Lock()


def enforce_rate_limit(request: Request, bucket: str, max_requests: int = 30, window_seconds: int = 60) -> None:
    if os.getenv("DISABLE_RATE_LIMIT", "").lower() == "true":
        return
    client_ip = request.client.host if request.client else "unknown"
    key = f"{bucket}:{client_ip}"
    now = time.time()
    with _rate_limit_lock:
        q = _rate_limit_buckets[key]
        while q and now - q[0] > window_seconds:
            q.popleft()
        if len(q) >= max_requests:
            raise HTTPException(
                status_code=429,
                detail="Too many requests. Please wait a moment and try again.",
            )
        q.append(now)


# Configure CORS
_extra_cors = [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3010",
        "http://localhost:3000",
        "http://localhost:5173",
        "https://tools.mikey.host",
        *_extra_cors,
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def sanitize_filename(filename: Optional[str], fallback: str = "upload.bin") -> str:
    """Strip directory components, glob wildcards, and dangerous characters to prevent path traversal."""
    if not filename:
        return fallback
    name = Path(filename).name.strip()
    name = re.sub(r'[\x00-\x1f/\\*?\[\]]', '_', name)
    if name in ("", ".", "..") or name.startswith("."):
        return fallback
    return name[:180]

def sanitize_task_id(task_id: Optional[str]) -> str:
    """Ensure task_id contains only safe alphanumeric, dash, or underscore characters."""
    if not task_id:
        return uuid.uuid4().hex[:12]
    cleaned = re.sub(r'[^a-zA-Z0-9_-]', '', task_id)[:64]
    return cleaned or uuid.uuid4().hex[:12]

def _is_forbidden_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped:
        ip_obj = ip_obj.ipv4_mapped
    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    )

def is_tiktok_url(url: str) -> bool:
    host = (urlparse(url).hostname or "").lower()
    return host == "tiktok.com" or host.endswith(".tiktok.com")

def validate_external_media_url(raw_url: str) -> str:
    """Validate that a media URL is public HTTP/HTTPS and does not target private/loopback SSRF hosts."""
    if not raw_url or not isinstance(raw_url, str):
        raise HTTPException(status_code=400, detail="Invalid URL")
    url = raw_url.strip()
    if len(url) > MAX_URL_LENGTH:
        raise HTTPException(status_code=400, detail="URL is too long")
    if url.startswith("-") or any(ord(c) < 32 for c in url):
        raise HTTPException(status_code=400, detail="Invalid characters in URL")

    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status_code=400, detail="Only valid http:// or https:// URLs are allowed")
    if parsed.username or parsed.password:
        raise HTTPException(status_code=400, detail="URLs containing embedded credentials are not allowed")
    if parsed.port not in (None, 80, 443):
        raise HTTPException(status_code=400, detail="Only standard HTTP/HTTPS ports (80, 443) are allowed")

    hostname = parsed.hostname.lower().strip().rstrip(".")
    if (
        hostname in ("localhost", "0.0.0.0", "metadata.google.internal", "169.254.169.254")
        or hostname.endswith((".local", ".internal", ".lan", ".home", ".localhost"))
    ):
        raise HTTPException(status_code=400, detail="Internal or local network URLs are not allowed")

    # Direct IP literal check (handles IPv4, IPv6, and IPv6-mapped IPv4)
    try:
        literal_ip = ipaddress.ip_address(hostname.strip("[]"))
        if _is_forbidden_ip(literal_ip):
            raise HTTPException(status_code=400, detail="URLs resolving to private or internal IPs are not allowed")
    except ValueError:
        pass

    try:
        addr_info = socket.getaddrinfo(hostname, None)
        for item in addr_info:
            ip_str = item[4][0]
            ip_obj = ipaddress.ip_address(ip_str)
            if _is_forbidden_ip(ip_obj):
                raise HTTPException(status_code=400, detail="URLs resolving to private or internal IPs are not allowed")
    except HTTPException:
        raise
    except socket.gaierror:
        # Let yt-dlp handle external DNS failures naturally
        pass

    return url

# Configure logging


@app.get("/")
async def health_check():
    return {"status": "ok", "service": "Unified Tools API"}

# Create necessary directories
UPLOAD_DIR = Path("uploads")
OUTPUT_DIR = Path("outputs")
DOWNLOAD_DIR = Path("downloads")

for directory in [UPLOAD_DIR, OUTPUT_DIR, DOWNLOAD_DIR]:
    directory.mkdir(exist_ok=True)

def format_speed(bytes_per_sec):
    if not bytes_per_sec:
        return "0 B/s"
    try:
        bytes_per_sec = float(bytes_per_sec)
    except Exception:
        return "0 B/s"
    for unit in ['B/s', 'KB/s', 'MB/s', 'GB/s']:
        if bytes_per_sec < 1024:
            return f"{bytes_per_sec:.1f} {unit}"
        bytes_per_sec /= 1024
    return f"{bytes_per_sec:.1f} TB/s"

def format_eta(seconds):
    if seconds is None:
        return "Calculating..."
    try:
        seconds = int(seconds)
    except Exception:
        return "Calculating..."
    minutes, secs = divmod(seconds, 60)
    hours, minutes = divmod(minutes, 60)
    if hours > 0:
        return f"{hours:02d}:{minutes:02d}:{secs:02d}"
    return f"{minutes:02d}:{secs:02d}"

# Global download progress tracking
download_progress = {
    'status': 'idle',
    'downloaded_bytes': 0,
    'total_bytes': 0,
    'speed': '0 B/s',
    'eta': 'Calculating...',
    'filename': '',
    'progress': 0,
    'downloaded': 0,
    'total': 0,
    'is_downloading': False,
    'title': ''
}
progress_lock = Lock()

def _parse_bgcolor(bgcolor: Optional[str]) -> Optional[tuple]:
    """Parse optional hex (#RRGGBB or #RRGGBBAA) or comma-separated RGBA background color."""
    if not bgcolor:
        return None
    raw = bgcolor.strip()
    if not raw or raw.lower() in ("transparent", "none"):
        return None
    if raw.startswith("#"):
        hex_val = raw[1:]
        if len(hex_val) == 6:
            try:
                r = int(hex_val[0:2], 16)
                g = int(hex_val[2:4], 16)
                b = int(hex_val[4:6], 16)
                return (r, g, b, 255)
            except ValueError:
                return None
        elif len(hex_val) == 8:
            try:
                r = int(hex_val[0:2], 16)
                g = int(hex_val[2:4], 16)
                b = int(hex_val[4:6], 16)
                a = int(hex_val[6:8], 16)
                return (r, g, b, a)
            except ValueError:
                return None
    return None


@app.post("/api/remove-background")
async def remove_background_handler(
    request: Request,
    files: List[UploadFile] = File(...),
    model: str = Form(DEFAULT_REMBG_MODEL),
    alpha_matting: bool = Form(False),
    alpha_matting_foreground_threshold: int = Form(240),
    alpha_matting_background_threshold: int = Form(10),
    alpha_matting_erode_size: int = Form(10),
    post_process_mask: bool = Form(True),
    bgcolor: Optional[str] = Form(None),
):
    enforce_rate_limit(request, "remove-bg", max_requests=30, window_seconds=60)
    if len(files) > MAX_UPLOAD_FILES:
        raise HTTPException(
            status_code=400,
            detail=f"Maximum {MAX_UPLOAD_FILES} files allowed per request.",
        )
    try:
        fg_thresh = max(1, min(255, int(alpha_matting_foreground_threshold)))
        bg_thresh = max(0, min(254, int(alpha_matting_background_threshold)))
        if bg_thresh >= fg_thresh:
            bg_thresh = max(0, fg_thresh - 10)
        erode_sz = max(1, min(40, int(alpha_matting_erode_size)))
        parsed_bgcolor = _parse_bgcolor(bgcolor)

        output_files = []
        for file in files:
            safe_name = sanitize_filename(file.filename, "image.png")
            file_path = UPLOAD_DIR / f"{uuid.uuid4().hex[:8]}_{safe_name}"
            try:
                # Stream upload in chunks and enforce max file size to prevent disk exhaustion DoS
                bytes_written = 0
                with open(file_path, "wb") as buffer:
                    while True:
                        chunk = await file.read(1024 * 1024)
                        if not chunk:
                            break
                        bytes_written += len(chunk)
                        if bytes_written > MAX_UPLOAD_FILE_BYTES:
                            raise HTTPException(
                                status_code=413,
                                detail=f"File exceeds maximum allowed size of {MAX_UPLOAD_FILE_BYTES // (1024 * 1024)} MB.",
                            )
                        buffer.write(chunk)

                # Process image in a separate thread to avoid blocking the FastAPI event loop
                def process_image(fp, out_p):
                    session, resolved_model = get_rembg_session(model)
                    try:
                        with Image.open(fp) as raw_image:
                            logger.info(
                                f"Input image format: {raw_image.format}, mode: {raw_image.mode}, "
                                f"model: {resolved_model}, alpha_matting: {alpha_matting}, "
                                f"post_process_mask: {post_process_mask}"
                            )
                            input_image = ImageOps.exif_transpose(raw_image)
                            remove_kwargs: Dict[str, Any] = {
                                "session": session,
                                "post_process_mask": post_process_mask,
                            }
                            if parsed_bgcolor is not None:
                                remove_kwargs["bgcolor"] = parsed_bgcolor

                            if alpha_matting:
                                try:
                                    result = remove(
                                        input_image,
                                        alpha_matting=True,
                                        alpha_matting_foreground_threshold=fg_thresh,
                                        alpha_matting_background_threshold=bg_thresh,
                                        alpha_matting_erode_size=erode_sz,
                                        **remove_kwargs,
                                    )
                                except Exception as mat_err:
                                    logger.warning(
                                        f"Alpha matting fallback triggered ({mat_err}); retrying with standard mask."
                                    )
                                    result = remove(
                                        input_image,
                                        alpha_matting=False,
                                        **remove_kwargs,
                                    )
                            else:
                                result = remove(
                                    input_image,
                                    alpha_matting=False,
                                    **remove_kwargs,
                                )

                            logger.info(f"Result mode: {result.mode}")
                            # Always save as PNG to preserve transparency
                            result.save(str(out_p), "PNG", optimize=True)
                    except (UnidentifiedImageError, Image.DecompressionBombError) as img_err:
                        raise HTTPException(
                            status_code=400,
                            detail=f"Invalid or unsupported image file: {img_err}",
                        )
                    return resolved_model

                output_filename = f"nobg_{Path(safe_name).stem}.png"
                output_path = OUTPUT_DIR / output_filename

                used_model = await run_in_threadpool(process_image, file_path, output_path)

                output_files.append({
                    "filename": output_filename,
                    "url": f"/api/download/{output_filename}",
                    "preview_url": f"/api/download/{output_filename}?preview=true",
                    "model": used_model,
                })
            finally:
                # Always clean up the uploaded temporary source file
                try:
                    if file_path.exists():
                        file_path.unlink()
                except Exception as ex:
                    logger.warning(f"Failed to delete temp upload {file_path}: {ex}")

        return {"message": "Background removal processed", "files": output_files}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error in remove_background: {str(e)}\n{traceback.format_exc()}")
        raise HTTPException(status_code=500, detail="Background removal failed on server.")

# In-memory storage for isolated download tasks
active_downloads: Dict[str, Dict[str, Any]] = {}
active_downloads_lock = Lock()

def get_cookie_file() -> Optional[str]:
    """Find valid cookie file path if it exists."""
    candidates = [
        Path(__file__).resolve().parent / 'cookies' / 'cookies.txt',
        Path('/app/backend/cookies/cookies.txt'),
        Path('cookies/cookies.txt'),
        Path(__file__).resolve().parent / 'cookies.txt'
    ]
    for c in candidates:
        if c.exists() and c.is_file() and c.stat().st_size > 0:
            return str(c)
    return None

def build_base_ytdlp_opts(progress_hook=None, postprocessor_hook=None, url: str = "") -> Dict[str, Any]:
    """Common yt-dlp options configured for YouTube, TikTok, Vimeo, TLS verification, and speed."""
    opts: Dict[str, Any] = {
        'quiet': False,
        'no_warnings': False,
        'extract_flat': False,
        'no_color': True,
        'noprogress': True,
        'noplaylist': True,
        'no_check_certificates': False,  # Enforce TLS certificate verification
        'retries': 5,
        'fragment_retries': 5,
        'concurrent_fragments': 5,      # High-speed parallel chunk downloads
        'buffersize': 1024 * 1024,       # 1MB buffer for fast I/O
        'prefer_ffmpeg': True,
        'restrictfilenames': True,
        'windowsfilenames': True,
        'socket_timeout': 30,
        'http_headers': {
            'User-Agent': (
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) '
                'AppleWebKit/537.36 (KHTML, like Gecko) '
                'Chrome/131.0.0.0 Safari/537.36'
            ),
            'Accept-Language': 'en-US,en;q=0.9',
        },
        # Enable Node.js JS runtime for modern challenge solving
        'js_runtimes': {'node': {}},
    }
    if url and is_tiktok_url(url):
        opts['http_headers']['Referer'] = 'https://www.tiktok.com/'
    cookie_path = get_cookie_file()
    if cookie_path and not (url and is_tiktok_url(url)):
        opts['cookiefile'] = cookie_path
    if progress_hook:
        opts['progress_hooks'] = [progress_hook]
    if postprocessor_hook:
        opts['postprocessor_hooks'] = [postprocessor_hook]
    return opts

class TaskProgressHandler:
    def __init__(self, task_id: str, is_audio_only: bool = False, target_resolution: str = ""):
        self.task_id = task_id
        self.is_audio_only = is_audio_only
        self.target_resolution = target_resolution
        self.current_stream = 0
        self.stream_bytes: Dict[str, int] = {}
        self.stream_totals: Dict[str, int] = {}
        self.max_progress = 0.0

    def progress_hook(self, d: Dict[str, Any]):
        global download_progress
        status = d.get('status', 'downloading')
        downloaded = d.get('downloaded_bytes', 0)
        total = d.get('total_bytes', 0) or d.get('total_bytes_estimate', 0)
        speed = d.get('speed', 0)
        eta = d.get('eta', 0)
        filename = d.get('filename', '')

        stream_key = f"stream_{self.current_stream}"
        self.stream_bytes[stream_key] = downloaded
        if total:
            self.stream_totals[stream_key] = total

        # Calculate phase and normalized progress
        if self.is_audio_only:
            # Audio-only: 0 to 90% downloading, 90 to 100% converting
            if total > 0:
                raw_pct = (downloaded / total) * 90.0
            else:
                raw_pct = 0.0
            phase_msg = "Downloading audio stream..."
        else:
            if self.current_stream == 0:
                # Video stream: 0 to 80%
                if total > 0:
                    raw_pct = (downloaded / total) * 80.0
                else:
                    raw_pct = 0.0
                res_info = f" ({self.target_resolution})" if self.target_resolution else ""
                phase_msg = f"Downloading video stream{res_info}..."
            else:
                # Audio stream: 80% to 95%
                if total > 0:
                    raw_pct = 80.0 + ((downloaded / total) * 15.0)
                else:
                    raw_pct = 80.0
                phase_msg = "Downloading audio track..."

        if status == 'finished':
            self.current_stream += 1
            if self.is_audio_only:
                raw_pct = 90.0
                phase_msg = "Extracting MP3 audio..."
            else:
                if self.current_stream == 1:
                    raw_pct = 80.0
                    phase_msg = "Downloading audio track..."
                else:
                    raw_pct = 95.0
                    phase_msg = "Merging video & audio..."

        self.max_progress = max(self.max_progress, min(raw_pct, 98.0))
        progress_pct = round(self.max_progress, 1)

        speed_str = format_speed(speed)
        eta_str = format_eta(eta) if eta is not None else "Calculating..."
        title_val = Path(filename).name if filename else ''

        total_downloaded = sum(self.stream_bytes.values())
        total_estimate = sum(self.stream_totals.values()) if self.stream_totals else total

        data = {
            'task_id': self.task_id,
            'status': status,
            'phase': phase_msg,
            'status_message': phase_msg,
            'downloaded_bytes': total_downloaded,
            'total_bytes': total_estimate,
            'speed': speed_str,
            'eta': eta_str,
            'filename': filename,
            'progress': progress_pct,
            'downloaded': total_downloaded,
            'total': total_estimate,
            'is_downloading': True,
            'title': title_val,
            'updated_at': time.time()
        }

        with active_downloads_lock:
            if self.task_id in active_downloads:
                active_downloads[self.task_id].update(data)
            else:
                active_downloads[self.task_id] = data

        with progress_lock:
            download_progress.update(data)

    def postprocessor_hook(self, d: Dict[str, Any]):
        pp_status = d.get('status', '')

        if self.is_audio_only:
            phase_msg = "Transcoding audio to 320kbps MP3..."
        else:
            phase_msg = "Merging video and audio into MP4..."

        if pp_status == 'started':
            self.max_progress = max(self.max_progress, 96.0)
        elif pp_status == 'finished':
            self.max_progress = max(self.max_progress, 99.0)

        data = {
            'phase': phase_msg,
            'status_message': phase_msg,
            'progress': round(self.max_progress, 1),
            'updated_at': time.time()
        }
        with active_downloads_lock:
            if self.task_id in active_downloads:
                active_downloads[self.task_id].update(data)

@app.get("/api/download-progress")
async def get_download_progress():
    """Legacy global progress endpoint for backward compatibility."""
    global download_progress
    with progress_lock:
        return download_progress

@app.get("/api/download-progress/{task_id}")
async def get_task_download_progress(task_id: str):
    """Isolated download progress endpoint per task."""
    with active_downloads_lock:
        task_data = active_downloads.get(task_id)
        if task_data:
            return task_data
    # Return placeholder if not yet populated
    return {
        'task_id': task_id,
        'status': 'starting',
        'phase': 'Starting download...',
        'status_message': 'Starting download...',
        'progress': 0,
        'downloaded': 0,
        'total': 0,
        'speed': '0 B/s',
        'eta': 'Calculating...',
        'is_downloading': True,
        'title': ''
    }

def _extract_video_info_sync(url: str):
    opts = build_base_ytdlp_opts(url=url)
    opts.update({
        'quiet': True,
        'no_warnings': True,
        'extract_flat': False,
    })
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            host = urlparse(url).hostname or "external"
            logger.info(f"Extracting video metadata from host: {host}")
            return ydl.extract_info(url, download=False)
    except Exception as e:
        err_msg = str(e)
        if "name resolution" in err_msg.lower() or "errno -3" in err_msg.lower():
            logger.error(f"DNS Resolution Error during video extraction: {err_msg}")
            raise HTTPException(
                status_code=502,
                detail="Network DNS resolution failed inside container. Ensure Docker DNS is configured with 8.8.8.8 in docker-compose.yml."
            )
        raise

@app.post("/api/get-video-info")
async def get_video_info(request: Request, url: str = Form(...)):
    enforce_rate_limit(request, "video-info", max_requests=30, window_seconds=60)
    try:
        validated_url = validate_external_media_url(url)
        tiktok_mode = is_tiktok_url(validated_url)
        info = await run_in_threadpool(_extract_video_info_sync, validated_url)
        if not info:
            raise HTTPException(status_code=400, detail="Could not retrieve video information")

        formats = info.get('formats') or []

        # Find best audio stream size to add to video streams
        audio_fmts = [f for f in formats if f.get('vcodec') == 'none' and f.get('acodec') != 'none']
        best_audio_size = 0
        if audio_fmts:
            best_a = max(audio_fmts, key=lambda f: f.get('abr') or f.get('tbr') or 0)
            best_audio_size = best_a.get('filesize') or best_a.get('filesize_approx') or 0

        # Filter video formats
        video_fmts = [
            f for f in formats
            if f.get('vcodec') != 'none'
            and f.get('height')
            and 'storyboard' not in (f.get('format_note') or '').lower()
            and f.get('ext') != 'mhtml'
        ]

        # Group by (height, is_high_fps)
        grouped: Dict[tuple, list] = {}
        for f in video_fmts:
            h = f.get('height')
            fps = f.get('fps') or 30
            is_60 = fps >= 50
            key = (h, is_60)
            if key not in grouped:
                grouped[key] = []
            grouped[key].append(f)

        def _is_watermarked(item: Dict[str, Any]) -> bool:
            fid = str(item.get('format_id') or '').lower()
            note = str(item.get('format_note') or '').lower()
            return 'watermark' in note or 'watermark' in fid or fid.startswith('download')

        quality_list = []
        for (h, is_60), flist in sorted(grouped.items(), key=lambda x: (x[0][0], x[0][1]), reverse=True):
            def fmt_score(item):
                vcodec = item.get('vcodec', '') or ''
                ext = item.get('ext', '') or ''
                size = item.get('filesize') or item.get('filesize_approx') or 0
                proto = item.get('protocol', '') or ''
                score = 0
                if tiktok_mode:
                    # Strongly prefer watermark-free H.264 MP4 streams on TikTok
                    if not _is_watermarked(item):
                        score += 100
                    if item.get('acodec') not in (None, 'none'):
                        score += 30
                if size > 0: score += 50
                if proto == 'https': score += 20
                if 'avc' in vcodec or 'h264' in vcodec: score += 10
                elif 'vp9' in vcodec or 'vp09' in vcodec: score += 5
                elif 'av01' in vcodec: score += 3
                if ext == 'mp4': score += 4
                return score

            best_f = max(flist, key=fmt_score)
            size = best_f.get('filesize') or best_f.get('filesize_approx') or 0
            if size > 0 and best_f.get('acodec') == 'none':
                size += best_audio_size

            res_label = f"{h}p"
            if h >= 2160: res_label = "4K (2160p)"
            elif h >= 1440: res_label = "2K (1440p)"
            elif h >= 1080: res_label = "1080p Full HD"
            elif h >= 720: res_label = "720p HD"
            elif h >= 480: res_label = "480p SD"

            if is_60:
                res_label += f" {int(best_f.get('fps') or 60)}fps"
            if tiktok_mode and not _is_watermarked(best_f):
                res_label += " (No Watermark)"

            quality_list.append({
                'format_id': best_f['format_id'],
                'height': h,
                'fps': best_f.get('fps', 30),
                'resolution': res_label,
                'filesize_approx': size,
                'ext': best_f.get('ext', 'mp4'),
                'vcodec': best_f.get('vcodec', ''),
            })

        # Fallback for single-stream direct videos (some TikTok / short-form clips)
        if not quality_list and info.get('url'):
            quality_list.append({
                'format_id': info.get('format_id') or 'best',
                'height': info.get('height') or 720,
                'fps': info.get('fps') or 30,
                'resolution': 'Best Available (No Watermark)' if tiktok_mode else 'Best Available',
                'filesize_approx': info.get('filesize') or info.get('filesize_approx') or 0,
                'ext': info.get('ext') or 'mp4',
                'vcodec': info.get('vcodec') or 'h264',
            })

        return {
            'title': info.get('title', 'Unknown Title'),
            'thumbnail': info.get('thumbnail', ''),
            'uploader': info.get('uploader') or info.get('channel') or info.get('creator') or '',
            'platform': 'tiktok' if tiktok_mode else (info.get('extractor_key') or 'web').lower(),
            'formats': quality_list,
            'duration': info.get('duration', 0)
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error in get_video_info: {str(e)}\n{traceback.format_exc()}")
        raise HTTPException(status_code=400, detail="Could not analyze this media URL. Verify the link is public and supported.")

def _download_video_sync(url: str, format_id: Optional[str], audio_only: bool, format_ext: str, task_id: str, target_resolution: str = ""):
    task_dir = DOWNLOAD_DIR / task_id
    task_dir.mkdir(parents=True, exist_ok=True)

    progress_handler = TaskProgressHandler(task_id, is_audio_only=audio_only, target_resolution=target_resolution)
    base_opts = build_base_ytdlp_opts(
        progress_hook=progress_handler.progress_hook,
        postprocessor_hook=progress_handler.postprocessor_hook,
        url=url,
    )
    base_opts['outtmpl'] = str(task_dir / '%(title).120s.%(ext)s')

    if audio_only:
        ydl_opts = {
            **base_opts,
            'format': 'bestaudio/best',
            'postprocessors': [{
                'key': 'FFmpegExtractAudio',
                'preferredcodec': 'mp3',
                'preferredquality': '320',
            }],
            'updatetime': False,
            'writeinfojson': False,
            'writedescription': False,
            'writethumbnail': False,
            'writesubtitles': False,
        }
    else:
        if format_id and format_id != 'best':
            # Support both split video+audio (YouTube) and pre-muxed combined streams (TikTok)
            format_spec = f'{format_id}+bestaudio/{format_id}/best'
        else:
            format_spec = 'bestvideo+bestaudio/best'
        ydl_opts = {
            **base_opts,
            'format': format_spec,
            'merge_output_format': 'mp4',
        }

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            host = urlparse(url).hostname or "external"
            logger.info(f"Task {task_id}: Downloading media from host {host}")
            info = ydl.extract_info(url, download=True)
            if not info:
                raise Exception("Failed to extract or download video")

            if audio_only:
                media_files = list(task_dir.glob('*.mp3'))
            else:
                media_files = list(task_dir.glob('*.mp4')) + list(task_dir.glob('*.webm')) + list(task_dir.glob('*.mkv'))

            if media_files:
                final_file = max(media_files, key=lambda p: p.stat().st_mtime)
                final_filename = final_file.name
            else:
                raw_filename = ydl.prepare_filename(info)
                final_filename = Path(raw_filename).with_suffix('.mp3' if audio_only else '.mp4').name

            # Mark task finished
            with active_downloads_lock:
                if task_id in active_downloads:
                    active_downloads[task_id].update({
                        'status': 'finished',
                        'phase': 'Download complete! File is ready.',
                        'status_message': 'Download complete! File is ready.',
                        'progress': 100,
                        'is_downloading': False,
                        'filename': final_filename,
                        'download_path': final_filename
                    })

            return {
                "task_id": task_id,
                "title": info.get("title"),
                "duration": info.get("duration"),
                "thumbnail": info.get("thumbnail"),
                "download_path": final_filename
            }
    except Exception as e:
        with active_downloads_lock:
            if task_id in active_downloads:
                active_downloads[task_id].update({
                    'status': 'error',
                    'error': str(e),
                    'phase': f"Error: {str(e)}",
                    'status_message': f"Error: {str(e)}",
                    'is_downloading': False
                })
        err_msg = str(e)
        if "name resolution" in err_msg.lower() or "errno -3" in err_msg.lower():
            raise HTTPException(
                status_code=502,
                detail="DNS Resolution failed inside container. Check network and DNS settings."
            )
        raise

@app.post("/api/download-video")
async def download_video(
    request: Request,
    url: str = Form(...),
    format_id: str = Form(None),
    audio_only: bool = Form(False),
    format: str = Form("mp4"),
    task_id: Optional[str] = Form(None),
    target_resolution: Optional[str] = Form("")
):
    enforce_rate_limit(request, "video-dl", max_requests=20, window_seconds=60)
    try:
        validated_url = validate_external_media_url(url)
        safe_format_id = re.sub(r'[^a-zA-Z0-9._+-]', '', format_id)[:64] if format_id else None
        tid = sanitize_task_id(task_id)
        with active_downloads_lock:
            active_downloads[tid] = {
                'task_id': tid,
                'status': 'starting',
                'phase': 'Initializing download...',
                'status_message': 'Initializing download...',
                'progress': 0,
                'downloaded': 0,
                'total': 0,
                'speed': '0 B/s',
                'eta': 'Calculating...',
                'is_downloading': True,
                'title': '',
                'updated_at': time.time()
            }

        result = await run_in_threadpool(
            _download_video_sync,
            validated_url,
            safe_format_id,
            audio_only,
            format,
            tid,
            target_resolution or ""
        )
        return result
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error in download_video: {str(e)}\n{traceback.format_exc()}")
        raise HTTPException(status_code=500, detail="Video download failed. Please check the URL and try again.")

def cleanup_after_transfer(path: Path, task_id: Optional[str] = None):
    """Immediately remove file from server storage once client finishes downloading it."""
    def _delayed_delete():
        time.sleep(2.5)  # Short grace period for TCP socket completion
        try:
            if path.exists() and path.is_file():
                path.unlink(missing_ok=True)
                logger.info(f"Cleaned up transferred file from server: {path}")
            if task_id:
                task_dir = DOWNLOAD_DIR / task_id
                if task_dir.exists() and task_dir.is_dir():
                    shutil.rmtree(task_dir, ignore_errors=True)
                    logger.info(f"Cleaned up task directory: {task_dir}")
            parent = path.parent
            if parent != DOWNLOAD_DIR and parent != OUTPUT_DIR and parent.is_dir():
                if not any(parent.iterdir()):
                    shutil.rmtree(parent, ignore_errors=True)
        except Exception as e:
            logger.warning(f"Error in cleanup_after_transfer for {path}: {e}")

    threading.Thread(target=_delayed_delete, daemon=True).start()

def _is_within_dir(candidate: Path, base: Path) -> bool:
    try:
        candidate.resolve().relative_to(base.resolve())
        return True
    except ValueError:
        return False


@app.get("/api/download/{filename:path}")
async def download_file(filename: str, task_id: Optional[str] = None, preview: bool = False):
    try:
        # Reject traversal attempts, glob wildcards, or dotfiles
        if any(tok in filename for tok in ("..", "*", "?", "[", "]", "\\", "\x00")):
            raise HTTPException(status_code=400, detail="Invalid filename")
        clean_name = sanitize_filename(filename, "")
        if not clean_name or clean_name != Path(filename).name.strip():
            raise HTTPException(status_code=404, detail="File not found")
        safe_tid = sanitize_task_id(task_id) if task_id else None
        target_path: Optional[Path] = None
        resolved_task_id = safe_tid

        # 1. Check in OUTPUT_DIR
        out_direct = OUTPUT_DIR / clean_name
        if _is_within_dir(out_direct, OUTPUT_DIR) and out_direct.exists() and out_direct.is_file():
            target_path = out_direct

        # 2. Check in specific task subdirectory in DOWNLOAD_DIR
        if not target_path and safe_tid:
            task_specific = DOWNLOAD_DIR / safe_tid / clean_name
            if _is_within_dir(task_specific, DOWNLOAD_DIR) and task_specific.exists() and task_specific.is_file():
                target_path = task_specific

        # 3. Check in root DOWNLOAD_DIR
        if not target_path:
            dl_direct = DOWNLOAD_DIR / clean_name
            if _is_within_dir(dl_direct, DOWNLOAD_DIR) and dl_direct.exists() and dl_direct.is_file():
                target_path = dl_direct

        # 4. Exact filename check inside task subdirectories (no wildcard expansion)
        if not target_path and DOWNLOAD_DIR.exists():
            for sub in DOWNLOAD_DIR.iterdir():
                if sub.is_dir():
                    cand = sub / clean_name
                    if _is_within_dir(cand, DOWNLOAD_DIR) and cand.exists() and cand.is_file():
                        target_path = cand
                        resolved_task_id = sub.name
                        break

        if not target_path:
            raise HTTPException(status_code=404, detail="File not found")

        if preview:
            media_type = "image/png" if clean_name.lower().endswith(".png") else "application/octet-stream"
            return FileResponse(
                path=target_path,
                filename=clean_name,
                media_type=media_type,
            )

        # Return file and schedule immediate server-side deletion after client download finishes
        cleanup_task = BackgroundTask(cleanup_after_transfer, target_path, resolved_task_id)
        return FileResponse(
            path=target_path,
            filename=clean_name,
            media_type='application/octet-stream',
            background=cleanup_task
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error in download_file: {str(e)}\n{traceback.format_exc()}")
        raise HTTPException(status_code=500, detail="Unable to serve requested file.")

MAX_AGE_SECONDS = 1800 # 30 minutes for any abandoned/uncollected files

async def cleanup_old_files():
    """Background task to delete leftover files and task directories older than 30 minutes."""
    while True:
        now = time.time()
        for directory in [UPLOAD_DIR, OUTPUT_DIR, DOWNLOAD_DIR]:
            if not directory.exists():
                continue
            for path in directory.glob("*"):
                if path.name == "cookies.txt":
                    continue
                try:
                    if path.is_file():
                        if now - path.stat().st_mtime > MAX_AGE_SECONDS:
                            path.unlink()
                            logger.info(f"Cleaned up old file: {path}")
                    elif path.is_dir():
                        if now - path.stat().st_mtime > MAX_AGE_SECONDS:
                            shutil.rmtree(path, ignore_errors=True)
                            logger.info(f"Cleaned up old task directory: {path}")
                except Exception as e:
                    logger.error(f"Failed to delete {path}: {e}")

        # Also purge in-memory task metadata older than 30 minutes
        with active_downloads_lock:
            expired_tasks = [
                tid for tid, data in active_downloads.items()
                if now - data.get('updated_at', 0) > 1800
            ]
            for tid in expired_tasks:
                active_downloads.pop(tid, None)

        await asyncio.sleep(300)

@app.on_event("startup")
async def startup_event():
    logger.info("Starting background cleanup task...")
    asyncio.create_task(cleanup_old_files())

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)