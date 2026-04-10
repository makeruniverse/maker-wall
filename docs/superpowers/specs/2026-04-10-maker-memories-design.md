# HPI Maker Memories — Design Spec

## Overview

A Dockerized image gallery service for the HPI maker space. Employees upload photos of hardware projects through a password-protected web UI. A public JSON API exposes the image list so a separate consumer service can fetch and display them in a grid.

## Architecture

A single Express.js application serving two roles:

1. **Upload UI** — password-protected web page for image uploads
2. **Public API** — unauthenticated JSON endpoint for image listing

The app runs in a Docker container on a Proxmox cluster. Images and metadata are stored on a Docker volume. Watchtower handles automatic container updates from GitHub Container Registry.

```
Employee Browser ──▶ [Upload UI (auth)] ──▶ Express App ──▶ /data/images/ (volume)
                                                │
                                                ▼
                                          /data/gallery.json
                                                │
Consumer Service ──▶ [GET /api/images] ─────────┘
```

## Upload UI

- Simple web page with a login form (shared password)
- After login, a session cookie keeps the user authenticated
- Upload form: title field (text) + file picker + submit button
- On submit, `POST /api/upload` with `multipart/form-data`

## Upload Flow

1. Server receives the file via `multer`
2. Converts the image to JPEG using `sharp` (any input format accepted)
3. Saves to `/data/images/{timestamp}_{uuid}.jpg`
4. Appends `{title, path}` to `/data/gallery.json`
5. An in-memory mutex prevents concurrent write corruption to `gallery.json`
6. Returns success response to the UI

Filenames use `{timestamp}_{uuid}` to avoid collisions and encoding issues. The human-readable title lives only in `gallery.json`.

## Public API

`GET /api/images` — no authentication required.

Response:

```json
[
  {"title": "LED Matrix Build", "path": "/images/1712764800_a1b2c3.jpg"},
  {"title": "3D Printer Mod", "path": "/images/1712764900_d4e5f6.jpg"}
]
```

The `path` is relative to the server root. Images are also served statically via `express.static` on `/images`, so they are directly fetchable by any service on the network.

## Authentication

- Single shared password for all employees
- Password stored as `UPLOAD_PASSWORD` environment variable
- Session-based auth using `express-session` with a cookie
- `SESSION_SECRET` environment variable for signing the cookie
- No individual accounts, no registration

## Data Storage

- **Images:** JPEG files in `/data/images/` on a named Docker volume
- **Metadata:** `/data/gallery.json` — a JSON array of `{title, path}` objects
- No database — the JSON file is the single source of truth
- Volume persists across container restarts
- Easy to back up (copy the volume) or hand-edit (`gallery.json` is human-readable)

## Docker Setup

### docker-compose.yml

Two services:

1. **app** — the Express application
   - Built from local Dockerfile
   - Image pulled from `ghcr.io` in production
   - Named volume `maker-memories-data` mounted at `/data`
   - Port mapping: configurable via `PORT` env var (default `3000`)
   - Environment: `UPLOAD_PASSWORD`, `SESSION_SECRET`, `PORT`

2. **watchtower** — automatic container updates
   - Watches the app container
   - Polls `ghcr.io` for new images
   - Auto-pulls and restarts the app when a new image is available

### Dockerfile

- Base: `node:22-alpine`
- Install dependencies with `npm ci --production`
- Copy application code
- Expose port
- Run with `node server.js`

## CI/CD

GitHub Actions workflow triggered on push to `main`:

1. Build the Docker image
2. Push to GitHub Container Registry (`ghcr.io`)
3. Watchtower on the Proxmox cluster detects the new image and updates the running container

## Environment Variables

| Variable | Purpose | Required |
|----------|---------|----------|
| `UPLOAD_PASSWORD` | Shared password for upload UI | Yes |
| `SESSION_SECRET` | Secret for signing session cookies | Yes |
| `PORT` | Server port (default: `3000`) | No |

## Tech Stack

- **Runtime:** Node.js 22
- **Framework:** Express.js
- **Image processing:** sharp
- **File upload:** multer
- **Session management:** express-session
- **Container:** Docker + Docker Compose
- **CI:** GitHub Actions
- **Registry:** GitHub Container Registry (ghcr.io)
- **Auto-update:** Watchtower

## Project Structure

```
hpi-maker-memories/
  server.js              — Express app entry point
  package.json
  public/
    index.html           — Upload UI (login + upload form)
    style.css            — Minimal styling
  Dockerfile
  docker-compose.yml
  .github/
    workflows/
      deploy.yml         — Build and push to ghcr.io
  .env.example           — Template for environment variables
  .gitignore
```

## Out of Scope

- Individual user accounts
- Image deletion/editing from the UI
- Thumbnails or image resizing beyond JPEG conversion
- TLS/reverse proxy (handled at the Proxmox/cluster level)
- Image validation beyond format conversion (no content moderation)
