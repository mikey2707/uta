import io
import os
import sys
from unittest.mock import patch
import pytest
from fastapi.testclient import TestClient

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import main  # noqa: E402

client = TestClient(main.app)


@pytest.fixture(autouse=True)
def reset_rate_limits():
    with main._rate_limit_lock:
        main._rate_limit_buckets.clear()
    yield
    with main._rate_limit_lock:
        main._rate_limit_buckets.clear()


def test_security_headers_present():
    resp = client.get("/")
    assert resp.status_code == 200
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert resp.headers.get("x-frame-options") == "DENY"
    assert resp.headers.get("referrer-policy") == "no-referrer"
    assert "camera=()" in (resp.headers.get("permissions-policy") or "")
    assert resp.headers.get("cross-origin-resource-policy") == "same-site"


@pytest.mark.parametrize(
    "malicious_url",
    [
        "http://localhost:8000/",
        "http://127.0.0.1/",
        "http://0.0.0.0/",
        "http://[::1]/",
        "http://[::ffff:127.0.0.1]/",
        "http://[::ffff:169.254.169.254]/latest/meta-data/",
        "http://169.254.169.254/latest/meta-data/",
        "http://metadata.google.internal/computeMetadata/v1/",
        "http://192.168.1.1/admin",
        "http://10.0.0.5/secret",
        "http://172.16.0.10/",
        "http://router.local/video",
        "http://db.internal/video",
        "file:///etc/passwd",
        "ftp://example.com/video.mp4",
        "gopher://127.0.0.1:6379/_INFO",
        "javascript:alert(1)",
        "https://user:pass@www.youtube.com/watch?v=123",
        "https://www.youtube.com:6379/watch?v=123",
        "-o /tmp/pwned",
        "https://www.youtube.com/" + ("a" * 2100),
    ],
)
def test_ssrf_and_url_injection_blocked(malicious_url: str):
    resp = client.post("/api/get-video-info", data={"url": malicious_url})
    assert resp.status_code == 400, f"Expected 400 for {malicious_url}, got {resp.status_code}"

    resp_dl = client.post("/api/download-video", data={"url": malicious_url})
    assert resp_dl.status_code == 400, f"Expected 400 for download {malicious_url}, got {resp_dl.status_code}"


@pytest.mark.parametrize(
    "bad_filename",
    [
        "../../etc/passwd",
        "..\\..\\windows\\win.ini",
        "../backend/main.py",
        "*",
        "*.png",
        "nobg_?.png",
        "[a-z]*",
        ".env",
        "cookies.txt",
    ],
)
def test_download_path_traversal_and_glob_blocked(bad_filename: str):
    resp = client.get(f"/api/download/{bad_filename}")
    assert resp.status_code in (400, 404), f"Unexpected status {resp.status_code} for {bad_filename}"


def test_remove_background_rejects_disguised_html_payload():
    files = [("files", ("xss.png", b"<html><script>alert(1)</script></html>", "image/png"))]
    resp = client.post("/api/remove-background", files=files)
    assert resp.status_code == 400
    assert "Invalid or unsupported image file" in resp.json()["detail"]


def test_remove_background_rejects_excessive_file_count():
    tiny_png = b"\x89PNG\r\n\x1a\n"
    files = [("files", (f"img_{i}.png", tiny_png, "image/png")) for i in range(main.MAX_UPLOAD_FILES + 1)]
    resp = client.post("/api/remove-background", files=files)
    assert resp.status_code == 400
    assert "Maximum" in resp.json()["detail"]


def test_remove_background_rejects_oversized_file(monkeypatch):
    monkeypatch.setattr(main, "MAX_UPLOAD_FILE_BYTES", 1024)
    big_payload = b"A" * 2048
    files = [("files", ("huge.png", big_payload, "image/png"))]
    resp = client.post("/api/remove-background", files=files)
    assert resp.status_code == 413


def test_tiktok_url_detection_and_spoof_rejection():
    assert main.is_tiktok_url("https://www.tiktok.com/@user/video/7123456789012345678") is True
    assert main.is_tiktok_url("https://vm.tiktok.com/ZM8abc123/") is True
    assert main.is_tiktok_url("https://vt.tiktok.com/ZS8xyz999/") is True
    assert main.is_tiktok_url("https://evil-tiktok.com/@user/video/1") is False
    assert main.is_tiktok_url("https://youtube.com/watch?v=abc") is False


def test_tiktok_prefers_watermark_free_format():
    mock_tiktok_info = {
        "title": "Sample TikTok Clip",
        "thumbnail": "https://p16-sign.tiktokcdn.com/thumb.jpeg",
        "creator": "creator_handle",
        "duration": 15,
        "extractor_key": "TikTok",
        "formats": [
            {
                "format_id": "download_addr-0",
                "format_note": "Direct video (watermarked)",
                "height": 1080,
                "fps": 30,
                "vcodec": "h264",
                "acodec": "aac",
                "ext": "mp4",
                "protocol": "https",
                "filesize": 5_000_000,
            },
            {
                "format_id": "h264_1080p_play",
                "format_note": "Playback video",
                "height": 1080,
                "fps": 30,
                "vcodec": "h264",
                "acodec": "aac",
                "ext": "mp4",
                "protocol": "https",
                "filesize": 4_500_000,
            },
        ],
    }

    with patch.object(main, "_extract_video_info_sync", return_value=mock_tiktok_info):
        resp = client.post(
            "/api/get-video-info",
            data={"url": "https://www.tiktok.com/@creator/video/7123456789012345678"},
        )
    assert resp.status_code == 200
    data = resp.json()
    assert data["platform"] == "tiktok"
    assert len(data["formats"]) == 1
    assert data["formats"][0]["format_id"] == "h264_1080p_play"
    assert "(No Watermark)" in data["formats"][0]["resolution"]


def test_rate_limiting_triggers_429():
    with patch.object(main, "validate_external_media_url", side_effect=main.HTTPException(status_code=400, detail="bad")):
        for _ in range(30):
            r = client.post("/api/get-video-info", data={"url": "invalid"})
            assert r.status_code == 400
        # 31st request within 60s window must be rate-limited
        r31 = client.post("/api/get-video-info", data={"url": "invalid"})
        assert r31.status_code == 429
