# Unified Tools App (UTA)

[![React](https://img.shields.io/badge/Frontend-React%2019%20%7C%20TypeScript-61dafb?logo=react)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Bundler-Vite%206-7c3aed?logo=vite)](https://vite.dev/)
[![TailwindCSS](https://img.shields.io/badge/Styling-Tailwind%20CSS%204-38bdf8?logo=tailwindcss)](https://tailwindcss.com/)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688?logo=fastapi)](https://fastapi.tiangolo.com/)
[![Docker](https://img.shields.io/badge/Deployment-Docker%20Compose-2496ED?logo=docker)](https://www.docker.com/)
[![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python)](https://python.org)

A **privacy-first, all-in-one browser utility suite** packing **551 tools** across 12 categories inside a single self-hosted container — styled with a **Purple Liquid Glass** aesthetic and expandable frosted-glass sidebar.

Nearly all document, PDF, image, audio, developer, security, and data tools run **100% locally inside your web browser** (WebAssembly, Canvas, `pdf-lib`, `pdf.js`, FFmpeg WASM, ONNX Web) with zero uploads and **no external Stirling-PDF container required**.

---

## Highlights & Signature Tools

### 1. Universal File Dropper (`Ctrl+O` / `⌘+O` or Drag & Drop)
- Drop, pick, or paste (`Ctrl+V` / `⌘+V`) any file directly on the home screen.
- Detects file formats locally via magic bytes & heuristics, then recommends matching tools and hands off the file in one click.
- Instant `Ctrl+K` / `⌘+K` command palette search across all **551 tools** with OS-aware shortcut hints.

### 2. AI Background Remover Studio (Hybrid Local + Server)
- **Browser Private Mode (Default):** 100% local ONNX WASM/WebGPU segmentation (`IS-Net FP16`, `IS-Net Full`, `IS-Net Quantized`) — images never leave your device.
- **Server Studio Mode:** Self-hosted ONNX backend presets (`isnet-general-use`, `birefnet-general-lite`, `u2net_human_seg`, `isnet-anime`, `u2net`), mask smoothing, and trimap **Hair & Fur Alpha Matting**.
- **Interactive Erase / Restore Touch-Up Brush:** Native-resolution canvas editor with soft feathered brush, Original Ghost Hint overlay, 300% zoom/pan, 20-step Undo/Redo, backdrop preview swatches, and Before/After comparison slider.

### 3. Complete In-Browser PDF Suite (61 Tools — No Stirling-PDF Needed)
- Merge, split, extract, rotate, reorder, watermark, redact, compress, password-protect (`128-bit`), inspect metadata, convert PDF ↔ Images, and more — all powered locally by `pdf-lib`, locally staged `pdfjs-dist`, `fflate`, and `@pdfsmaller/pdf-encrypt-lite`.

### 4. FFmpeg Audio Converter (100% In-Browser WASM)
- Extract audio tracks from video (`MP4`, `MOV`, `MKV`, `WebM`, `AVI`) or convert between **MP3, WAV, AAC, FLAC, OGG, and M4A** with selectable bitrates (`128k`–`320k`) using locally bundled `@ffmpeg/ffmpeg` + `@ffmpeg/core` WebAssembly.

### 5. Video & Audio Downloader (Ephemeral Server-Assisted `yt-dlp`)
- Download multi-resolution MP4 videos (up to 4K) or 320kbps MP3 audio from **YouTube**, **TikTok (No Watermark preference + `vm.tiktok.com` / `vt.tiktok.com` short links)**, **Vimeo**, **Reddit**, and more.
- **Privacy-first ephemeral proxy:** Browser Same-Origin/CORS restrictions prevent direct client-side media fetching from platforms like TikTok and YouTube, so the self-hosted backend handles extraction with **zero URL logging** (hostname-only logs), task-isolated directories, and automatic file deletion **2.5 seconds** after transfer.

### 6. 551 Total Tools Across 12 Categories
- **Developer (91)** · **Images (86)** · **Utilities (79)** · **PDF (61)** · **Text (61)** · **Media (43)** · **Design (33)** · **Data (25)** · **Business (23)** · **Security (20)** · **Social (17)** · **Files (12)**

---

## Security & Privacy Hardening

- **100% Browser-First Architecture:** 549+ tools execute entirely in client-side WebAssembly/JavaScript with zero server uploads.
- **SSRF & URL Injection Protection:** Strict external URL validation blocks private/loopback/link-local IPs, IPv6-mapped IPv4 addresses (`::ffff:127.0.0.1`), cloud metadata endpoints (`169.254.169.254`, `metadata.google.internal`), embedded credentials, non-HTTP(S) ports, and CLI flag injection.
- **Path Traversal & Glob Isolation:** File downloads reject `..`, glob wildcards (`*`, `?`, `[`, `]`), null bytes, and dotfiles, enforcing canonical directory containment.
- **Upload DoS & Decompression Bomb Limits:** Server Studio AI uploads enforce a 20-file batch cap, 25 MB per-file streaming limit (`413`), 40-megapixel image ceiling, and strict image decoding that rejects disguised HTML/script payloads (`400`).
- **Rate Limiting, TLS & Security Headers:** Per-IP sliding-window rate limits (`429`), strict TLS certificate verification in `yt-dlp`, sanitized `500` error responses, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, and `Cross-Origin-Resource-Policy: same-site`.

---

## Docker Deployment (Recommended)

Unified Tools builds as a single multi-stage Docker container serving the compiled React SPA (`serve` on port `3000`) and FastAPI backend (`uvicorn` on port `8000`).

### Using Docker Compose

```yaml
version: '3.8'

services:
  app:
    build:
      context: https://github.com/mikey2707/uta.git#main
      dockerfile: Dockerfile
    ports:
      - "8010:8000"  # Backend API (yt-dlp + Server Studio AI)
      - "3010:3000"  # Frontend Web App (551 Local Tools)
    dns:
      - 8.8.8.8
      - 1.1.1.1
    volumes:
      - /var/lib/docker/volumes/unified-tool/_data/uploads:/app/backend/uploads
      - /var/lib/docker/volumes/unified-tool/_data/outputs:/app/backend/outputs
      - /var/lib/docker/volumes/unified-tool/_data/downloads:/app/backend/downloads
    environment:
      - PYTHONUNBUFFERED=1
      - NODE_ENV=production
    restart: unless-stopped
    healthcheck:
      test: ["CMD-SHELL", "curl -f http://localhost:8000/ || exit 1"]
      interval: 30s
      timeout: 10s
      retries: 3
```

> **Note on DNS**: `dns: [8.8.8.8, 1.1.1.1]` prevents `[Errno -3] Temporary failure in name resolution` when `yt-dlp` fetches remote video manifests inside container bridge networks.

```bash
docker compose up -d --build
```

Access the frontend at `http://<your-server-ip>:3010` and backend API at `http://<your-server-ip>:8010`.

### Deploying via Portainer
1. In Portainer, go to **Stacks** → **Add stack**.
2. Choose **Git Repository**:
   - Repository URL: `https://github.com/mikey2707/uta.git`
   - Reference: `refs/heads/main`
   - Compose path: `docker-compose.yml`
3. Click **Deploy the stack**.

---

## Local Development Setup

### Prerequisites
- **Node.js** 22+
- **Python** 3.11+ (or 3.12 with `uv`)
- **FFmpeg** on system PATH (used by `yt-dlp` for merging video/audio streams)

### 1. Backend
```bash
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r backend/requirements.txt
PYTHONPATH=backend .venv/bin/uvicorn backend.main:app --reload --port 8000
```

### 2. Frontend
```bash
cd frontend
npm install --legacy-peer-deps
npm run dev
```

Frontend runs at `http://localhost:3000` (with `/api/*` proxied to `http://localhost:8000`).

---

## Running Tests

### Frontend (Vitest — All 551 Tools + Universal File Dropper)
```bash
cd frontend
npm test
npm run typecheck
npm run build
```

### Backend (Pytest — API & Security Suite)
```bash
PYTHONPATH=backend .venv/bin/pytest backend/tests/test_security.py -v
PYTHONPATH=backend .venv/bin/pytest backend/tests/test_main.py -v
```

---

## Project Structure

```text
unified-tools-app/
├── backend/
│   ├── main.py                        # FastAPI API (Server Studio rembg + yt-dlp)
│   ├── requirements.txt               # Python dependencies
│   └── tests/
│       ├── test_main.py               # Pytest API & background removal tests
│       ├── test_security.py           # 37-test security & TikTok regression suite
│       └── bateman_test.png           # Test image fixture
├── frontend/
│   ├── public/                        # Purple favicon & touch icons (pdfjs/ staged at build)
│   ├── scripts/
│   │   └── stage-pdfjs-assets.mjs     # Copies pdf.js worker/cmaps/fonts locally
│   ├── src/
│   │   ├── __tests__/                 # Automated tests for all 551 tools, engines & dropper
│   │   ├── components/                # Liquid Glass layout, TopBar, Sidebar, modals, pages
│   │   ├── engines/                   # 28 client-side processing engines
│   │   ├── features/
│   │   │   ├── background-remover/    # AI Background Remover + Erase/Restore Brush Studio
│   │   │   ├── video-downloader/      # yt-dlp multi-quality video/audio downloader
│   │   │   ├── audio-converter/       # FFmpeg WebAssembly audio converter
│   │   │   └── shared/                # Shared UI primitives, config, utilities
│   │   ├── i18n/                      # Localization bundles & tool metadata
│   │   ├── state/                     # Theme, favorites/recents, universal file handoff
│   │   ├── styles/tokens.css          # Purple Liquid Glass design tokens
│   │   ├── tools/                     # 551 registered tools across 12 categories
│   │   ├── utils/                     # Router, OS shortcut detection, asset helpers
│   │   └── App.tsx
│   ├── package.json
│   ├── vite.config.ts
│   └── vitest.config.ts
├── Dockerfile                         # Multi-stage Node 22 + Python 3.11 container
├── docker-compose.yml                 # Production Compose stack
├── start.sh                           # Container entrypoint
├── THIRD_PARTY_LICENSES.md            # MIT license attributions
└── README.md
```

---

## Contact & License

- **Email:** michaelchavezm@gmail.com
- **Repository:** https://github.com/mikey2707/uta
- **License:** MIT License (see [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md) for third-party MIT attributions).
