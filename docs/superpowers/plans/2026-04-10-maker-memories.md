# HPI Maker Memories Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Dockerized Express service that lets HPI maker space employees upload project photos via a password-protected web UI, and exposes them via a public JSON API.

**Architecture:** Single Express app with two concerns — authenticated upload (multer + sharp for JPEG conversion) and public read API. Metadata stored in a `gallery.json` sidecar file on a Docker volume. CI pushes to ghcr.io, Watchtower auto-updates on the Proxmox cluster.

**Tech Stack:** Node.js 22, Express, sharp, multer, express-session, Docker, GitHub Actions, Watchtower

---

## File Structure

```
hpi-maker-memories/
  server.js              — Express app: routes, middleware, static serving
  gallery.js             — Read/write gallery.json with mutex
  auth.js                — Session setup + auth middleware
  upload.js              — Multer config + sharp JPEG conversion
  package.json
  public/
    index.html           — Login form + upload form (single page)
    style.css            — Minimal styling
  Dockerfile
  docker-compose.yml
  .github/
    workflows/
      deploy.yml         — Build and push to ghcr.io
  .env.example
  .gitignore
  tests/
    gallery.test.js      — gallery.json read/write tests
    upload.test.js       — Image conversion tests
    api.test.js          — Integration tests for API endpoints
```

---

### Task 1: Project Scaffolding

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `.env.example`

- [ ] **Step 1: Initialize package.json**

```bash
cd /Users/vadim/hpi-maker-memories
npm init -y
```

Then edit `package.json` to set the name and add dependencies:

```json
{
  "name": "hpi-maker-memories",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "start": "node server.js",
    "test": "node --test tests/*.test.js"
  },
  "dependencies": {
    "express": "^4.21.0",
    "express-session": "^1.18.0",
    "multer": "^1.4.5-lts.1",
    "sharp": "^0.33.0"
  }
}
```

- [ ] **Step 2: Install dependencies**

```bash
npm install
```

Expected: `node_modules/` created, `package-lock.json` generated.

- [ ] **Step 3: Create .gitignore**

```
node_modules/
data/
.env
```

- [ ] **Step 4: Create .env.example**

```
UPLOAD_PASSWORD=changeme
SESSION_SECRET=changeme
PORT=3000
```

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json .gitignore .env.example
git commit -m "feat: initialize project with dependencies"
```

---

### Task 2: Gallery Module (read/write gallery.json)

**Files:**
- Create: `gallery.js`
- Create: `tests/gallery.test.js`

- [ ] **Step 1: Write failing tests**

Create `tests/gallery.test.js`:

```js
const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let gallery;
let testDir;

beforeEach(() => {
  testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-'));
  process.env.DATA_DIR = testDir;
  // Re-require to pick up new DATA_DIR
  delete require.cache[require.resolve('../gallery')];
  gallery = require('../gallery');
});

afterEach(() => {
  fs.rmSync(testDir, { recursive: true });
});

describe('gallery', () => {
  it('returns empty array when gallery.json does not exist', () => {
    const images = gallery.getImages();
    assert.deepStrictEqual(images, []);
  });

  it('adds an image and returns it', () => {
    gallery.addImage('Test Title', '/images/test.jpg');
    const images = gallery.getImages();
    assert.deepStrictEqual(images, [
      { title: 'Test Title', path: '/images/test.jpg' }
    ]);
  });

  it('appends multiple images in order', () => {
    gallery.addImage('First', '/images/1.jpg');
    gallery.addImage('Second', '/images/2.jpg');
    const images = gallery.getImages();
    assert.strictEqual(images.length, 2);
    assert.strictEqual(images[0].title, 'First');
    assert.strictEqual(images[1].title, 'Second');
  });

  it('persists data to gallery.json on disk', () => {
    gallery.addImage('Persisted', '/images/p.jpg');
    const raw = fs.readFileSync(path.join(testDir, 'gallery.json'), 'utf8');
    const parsed = JSON.parse(raw);
    assert.deepStrictEqual(parsed, [
      { title: 'Persisted', path: '/images/p.jpg' }
    ]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm test
```

Expected: FAIL — `Cannot find module '../gallery'`

- [ ] **Step 3: Implement gallery.js**

Create `gallery.js`:

```js
const fs = require('node:fs');
const path = require('node:path');

let writeLock = false;

function galleryPath() {
  const dataDir = process.env.DATA_DIR || '/data';
  return path.join(dataDir, 'gallery.json');
}

function getImages() {
  const filePath = galleryPath();
  if (!fs.existsSync(filePath)) {
    return [];
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

function addImage(title, imagePath) {
  if (writeLock) {
    throw new Error('Concurrent write attempted');
  }
  writeLock = true;
  try {
    const images = getImages();
    images.push({ title, path: imagePath });
    const filePath = galleryPath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(images, null, 2));
  } finally {
    writeLock = false;
  }
}

module.exports = { getImages, addImage };
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test
```

Expected: All 4 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add gallery.js tests/gallery.test.js
git commit -m "feat: add gallery module for reading/writing gallery.json"
```

---

### Task 3: Upload Module (multer + sharp JPEG conversion)

**Files:**
- Create: `upload.js`
- Create: `tests/upload.test.js`

- [ ] **Step 1: Write failing tests**

Create `tests/upload.test.js`:

```js
const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { processImage } = require('../upload');

let testDir;

beforeEach(() => {
  testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'upload-'));
  process.env.DATA_DIR = testDir;
  fs.mkdirSync(path.join(testDir, 'images'), { recursive: true });
});

afterEach(() => {
  fs.rmSync(testDir, { recursive: true });
});

describe('processImage', () => {
  it('converts a PNG buffer to JPEG and saves to images dir', async () => {
    // Create a minimal valid PNG using sharp
    const sharp = require('sharp');
    const pngBuffer = await sharp({
      create: { width: 10, height: 10, channels: 3, background: { r: 255, g: 0, b: 0 } }
    }).png().toBuffer();

    const result = await processImage(pngBuffer);

    assert.ok(result.filename.endsWith('.jpg'));
    assert.ok(result.path.startsWith('/images/'));
    const savedPath = path.join(testDir, 'images', result.filename);
    assert.ok(fs.existsSync(savedPath), 'File should exist on disk');

    // Verify it's a JPEG by checking magic bytes
    const savedBuffer = fs.readFileSync(savedPath);
    assert.strictEqual(savedBuffer[0], 0xFF);
    assert.strictEqual(savedBuffer[1], 0xD8);
  });

  it('generates unique filenames for each upload', async () => {
    const sharp = require('sharp');
    const buf = await sharp({
      create: { width: 10, height: 10, channels: 3, background: { r: 0, g: 0, b: 255 } }
    }).png().toBuffer();

    const r1 = await processImage(buf);
    const r2 = await processImage(buf);
    assert.notStrictEqual(r1.filename, r2.filename);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm test
```

Expected: FAIL — `Cannot find module '../upload'`

- [ ] **Step 3: Implement upload.js**

Create `upload.js`:

```js
const multer = require('multer');
const sharp = require('sharp');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function imagesDir() {
  const dataDir = process.env.DATA_DIR || '/data';
  return path.join(dataDir, 'images');
}

const storage = multer.memoryStorage();
const upload = multer({ storage, limits: { fileSize: 50 * 1024 * 1024 } });

async function processImage(buffer) {
  const timestamp = Date.now();
  const uuid = crypto.randomUUID().slice(0, 8);
  const filename = `${timestamp}_${uuid}.jpg`;
  const dir = imagesDir();

  fs.mkdirSync(dir, { recursive: true });

  await sharp(buffer).jpeg({ quality: 85 }).toFile(path.join(dir, filename));

  return { filename, path: `/images/${filename}` };
}

module.exports = { upload, processImage };
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test
```

Expected: All tests PASS (gallery + upload).

- [ ] **Step 5: Commit**

```bash
git add upload.js tests/upload.test.js
git commit -m "feat: add upload module with JPEG conversion via sharp"
```

---

### Task 4: Auth Module (session + password middleware)

**Files:**
- Create: `auth.js`

- [ ] **Step 1: Implement auth.js**

Create `auth.js`:

```js
const session = require('express-session');

function setupAuth(app) {
  app.use(session({
    secret: process.env.SESSION_SECRET || 'dev-secret',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 24 * 60 * 60 * 1000 } // 24 hours
  }));
}

function requireAuth(req, res, next) {
  if (req.session && req.session.authenticated) {
    return next();
  }
  res.status(401).json({ error: 'Unauthorized' });
}

module.exports = { setupAuth, requireAuth };
```

- [ ] **Step 2: Commit**

```bash
git add auth.js
git commit -m "feat: add auth module with session middleware"
```

---

### Task 5: Express Server (routes + static serving)

**Files:**
- Create: `server.js`
- Create: `tests/api.test.js`

- [ ] **Step 1: Write failing integration tests**

Create `tests/api.test.js`:

```js
const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let testDir;
let server;
let baseUrl;

function request(method, urlPath, { body, headers = {}, cookie } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, baseUrl);
    const opts = { method, hostname: url.hostname, port: url.port, path: url.pathname, headers };
    if (cookie) opts.headers.cookie = cookie;

    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        resolve({ status: res.statusCode, headers: res.headers, body: data });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function multipartUpload(urlPath, title, imageBuffer, cookie) {
  return new Promise((resolve, reject) => {
    const boundary = '----TestBoundary' + Date.now();
    const url = new URL(urlPath, baseUrl);

    let body = '';
    body += `--${boundary}\r\n`;
    body += `Content-Disposition: form-data; name="title"\r\n\r\n`;
    body += `${title}\r\n`;
    body += `--${boundary}\r\n`;
    body += `Content-Disposition: form-data; name="image"; filename="test.png"\r\n`;
    body += `Content-Type: image/png\r\n\r\n`;

    const endBoundary = `\r\n--${boundary}--\r\n`;

    const headers = {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': Buffer.byteLength(body) + imageBuffer.length + Buffer.byteLength(endBoundary),
    };
    if (cookie) headers.cookie = cookie;

    const req = http.request({
      method: 'POST', hostname: url.hostname, port: url.port, path: url.pathname, headers
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        resolve({ status: res.statusCode, headers: res.headers, body: data });
      });
    });
    req.on('error', reject);
    req.write(body);
    req.write(imageBuffer);
    req.write(endBoundary);
    req.end();
  });
}

beforeEach(async () => {
  testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'api-'));
  process.env.DATA_DIR = testDir;
  process.env.UPLOAD_PASSWORD = 'testpass';
  process.env.SESSION_SECRET = 'testsecret';

  // Clear module cache so server picks up new env
  Object.keys(require.cache).forEach(key => delete require.cache[key]);

  const app = require('../server');
  server = app.listen(0);
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterEach((_, done) => {
  server.close(() => {
    fs.rmSync(testDir, { recursive: true });
    done();
  });
});

describe('GET /api/images', () => {
  it('returns empty array when no images uploaded', async () => {
    const res = await request('GET', '/api/images');
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(JSON.parse(res.body), []);
  });
});

describe('POST /api/login', () => {
  it('returns 401 for wrong password', async () => {
    const res = await request('POST', '/api/login', {
      body: JSON.stringify({ password: 'wrong' }),
      headers: { 'Content-Type': 'application/json' }
    });
    assert.strictEqual(res.status, 401);
  });

  it('returns 200 and sets cookie for correct password', async () => {
    const res = await request('POST', '/api/login', {
      body: JSON.stringify({ password: 'testpass' }),
      headers: { 'Content-Type': 'application/json' }
    });
    assert.strictEqual(res.status, 200);
    assert.ok(res.headers['set-cookie']);
  });
});

describe('POST /api/upload', () => {
  it('returns 401 when not authenticated', async () => {
    const sharp = require('sharp');
    const buf = await sharp({
      create: { width: 10, height: 10, channels: 3, background: { r: 255, g: 0, b: 0 } }
    }).png().toBuffer();

    const res = await multipartUpload('/api/upload', 'Test', buf);
    assert.strictEqual(res.status, 401);
  });

  it('uploads image when authenticated and returns in gallery', async () => {
    // Login first
    const loginRes = await request('POST', '/api/login', {
      body: JSON.stringify({ password: 'testpass' }),
      headers: { 'Content-Type': 'application/json' }
    });
    const cookie = loginRes.headers['set-cookie'][0].split(';')[0];

    // Upload
    const sharp = require('sharp');
    const buf = await sharp({
      create: { width: 10, height: 10, channels: 3, background: { r: 0, g: 255, b: 0 } }
    }).png().toBuffer();

    const uploadRes = await multipartUpload('/api/upload', 'My Project', buf, cookie);
    assert.strictEqual(uploadRes.status, 200);

    // Verify it appears in the gallery
    const galleryRes = await request('GET', '/api/images');
    const images = JSON.parse(galleryRes.body);
    assert.strictEqual(images.length, 1);
    assert.strictEqual(images[0].title, 'My Project');
    assert.ok(images[0].path.startsWith('/images/'));
    assert.ok(images[0].path.endsWith('.jpg'));
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm test
```

Expected: FAIL — `Cannot find module '../server'`

- [ ] **Step 3: Implement server.js**

Create `server.js`:

```js
const express = require('express');
const path = require('node:path');
const { setupAuth, requireAuth } = require('./auth');
const { upload, processImage } = require('./upload');
const gallery = require('./gallery');

const app = express();

app.use(express.json());
setupAuth(app);

// Serve uploaded images statically
const dataDir = process.env.DATA_DIR || '/data';
app.use('/images', express.static(path.join(dataDir, 'images')));

// Serve the upload UI
app.use(express.static(path.join(__dirname, 'public')));

// Login
app.post('/api/login', (req, res) => {
  const { password } = req.body;
  if (password === process.env.UPLOAD_PASSWORD) {
    req.session.authenticated = true;
    return res.json({ ok: true });
  }
  res.status(401).json({ error: 'Wrong password' });
});

// Public API — list all images
app.get('/api/images', (req, res) => {
  res.json(gallery.getImages());
});

// Protected — upload image
app.post('/api/upload', requireAuth, upload.single('image'), async (req, res) => {
  try {
    const { title } = req.body;
    if (!title || !req.file) {
      return res.status(400).json({ error: 'Title and image are required' });
    }
    const result = await processImage(req.file.buffer);
    gallery.addImage(title, result.path);
    res.json({ ok: true, path: result.path });
  } catch (err) {
    res.status(500).json({ error: 'Upload failed' });
  }
});

// Start server only when run directly
if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`Maker Memories running on port ${port}`);
  });
}

module.exports = app;
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test
```

Expected: All tests PASS (gallery + upload + api).

- [ ] **Step 5: Commit**

```bash
git add server.js tests/api.test.js
git commit -m "feat: add Express server with login, upload, and gallery API"
```

---

### Task 6: Upload UI (HTML + CSS)

**Files:**
- Create: `public/index.html`
- Create: `public/style.css`

- [ ] **Step 1: Create public/index.html**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>HPI Maker Memories</title>
  <link rel="stylesheet" href="/style.css">
</head>
<body>
  <div class="container">
    <h1>HPI Maker Memories</h1>

    <div id="login-section">
      <h2>Login</h2>
      <form id="login-form">
        <input type="password" id="password" placeholder="Password" required>
        <button type="submit">Login</button>
      </form>
      <p id="login-error" class="error" hidden>Wrong password</p>
    </div>

    <div id="upload-section" hidden>
      <h2>Upload a Photo</h2>
      <form id="upload-form">
        <input type="text" id="title" placeholder="Project title" required>
        <input type="file" id="image" accept="image/*" required>
        <button type="submit">Upload</button>
      </form>
      <p id="upload-status" hidden></p>
    </div>
  </div>

  <script>
    const loginForm = document.getElementById('login-form');
    const uploadForm = document.getElementById('upload-form');
    const loginSection = document.getElementById('login-section');
    const uploadSection = document.getElementById('upload-section');
    const loginError = document.getElementById('login-error');
    const uploadStatus = document.getElementById('upload-status');

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      loginError.hidden = true;
      const password = document.getElementById('password').value;
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });
      if (res.ok) {
        loginSection.hidden = true;
        uploadSection.hidden = false;
      } else {
        loginError.hidden = false;
      }
    });

    uploadForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      uploadStatus.hidden = true;
      const title = document.getElementById('title').value;
      const image = document.getElementById('image').files[0];
      const formData = new FormData();
      formData.append('title', title);
      formData.append('image', image);
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      uploadStatus.hidden = false;
      if (res.ok) {
        uploadStatus.textContent = 'Uploaded successfully!';
        uploadStatus.className = 'success';
        uploadForm.reset();
      } else {
        uploadStatus.textContent = 'Upload failed.';
        uploadStatus.className = 'error';
      }
    });
  </script>
</body>
</html>
```

- [ ] **Step 2: Create public/style.css**

```css
* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: #f5f5f5;
  color: #333;
  display: flex;
  justify-content: center;
  padding: 2rem;
}

.container {
  background: #fff;
  border-radius: 8px;
  padding: 2rem;
  max-width: 480px;
  width: 100%;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

h1 { margin-bottom: 1.5rem; }
h2 { margin-bottom: 1rem; font-size: 1.2rem; }

form {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

input[type="text"],
input[type="password"] {
  padding: 0.5rem;
  border: 1px solid #ccc;
  border-radius: 4px;
  font-size: 1rem;
}

button {
  padding: 0.5rem 1rem;
  background: #2563eb;
  color: #fff;
  border: none;
  border-radius: 4px;
  font-size: 1rem;
  cursor: pointer;
}

button:hover { background: #1d4ed8; }

.error { color: #dc2626; margin-top: 0.5rem; }
.success { color: #16a34a; margin-top: 0.5rem; }
```

- [ ] **Step 3: Manually test the UI**

```bash
UPLOAD_PASSWORD=test SESSION_SECRET=secret node server.js
```

Open `http://localhost:3000` in a browser. Verify:
- Login form appears
- Wrong password shows error
- Correct password shows upload form
- File upload works and shows success message

Stop the server with Ctrl+C.

- [ ] **Step 4: Commit**

```bash
git add public/
git commit -m "feat: add upload web UI with login and upload forms"
```

---

### Task 7: Dockerfile

**Files:**
- Create: `Dockerfile`

- [ ] **Step 1: Create Dockerfile**

```dockerfile
FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

RUN mkdir -p /data/images

EXPOSE 3000

CMD ["node", "server.js"]
```

- [ ] **Step 2: Build and test locally**

```bash
cd /Users/vadim/hpi-maker-memories
docker build -t hpi-maker-memories .
docker run --rm -p 3000:3000 \
  -e UPLOAD_PASSWORD=test \
  -e SESSION_SECRET=secret \
  -v maker-memories-test:/data \
  hpi-maker-memories
```

Verify `http://localhost:3000` works. Stop with Ctrl+C.

```bash
docker volume rm maker-memories-test
```

- [ ] **Step 3: Commit**

```bash
git add Dockerfile
git commit -m "feat: add Dockerfile for Node.js Alpine container"
```

---

### Task 8: docker-compose.yml with Watchtower

**Files:**
- Create: `docker-compose.yml`

- [ ] **Step 1: Create docker-compose.yml**

```yaml
services:
  app:
    image: ghcr.io/OWNER/hpi-maker-memories:latest
    build: .
    ports:
      - "${PORT:-3000}:3000"
    environment:
      - UPLOAD_PASSWORD=${UPLOAD_PASSWORD}
      - SESSION_SECRET=${SESSION_SECRET}
    volumes:
      - maker-memories-data:/data
    restart: unless-stopped

  watchtower:
    image: containrrr/watchtower
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
    environment:
      - WATCHTOWER_CLEANUP=true
      - WATCHTOWER_POLL_INTERVAL=300
    restart: unless-stopped

volumes:
  maker-memories-data:
```

Note: Replace `OWNER` with the actual GitHub username or organization when deploying.

- [ ] **Step 2: Commit**

```bash
git add docker-compose.yml
git commit -m "feat: add docker-compose with app and watchtower services"
```

---

### Task 9: GitHub Actions CI Pipeline

**Files:**
- Create: `.github/workflows/deploy.yml`

- [ ] **Step 1: Create the workflow file**

```bash
mkdir -p /Users/vadim/hpi-maker-memories/.github/workflows
```

Create `.github/workflows/deploy.yml`:

```yaml
name: Build and Push Docker Image

on:
  push:
    branches: [main]

env:
  REGISTRY: ghcr.io
  IMAGE_NAME: ${{ github.repository }}

jobs:
  build-and-push:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write

    steps:
      - uses: actions/checkout@v4

      - name: Log in to Container Registry
        uses: docker/login-action@v3
        with:
          registry: ${{ env.REGISTRY }}
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - name: Build and push Docker image
        uses: docker/build-push-action@v6
        with:
          context: .
          push: true
          tags: |
            ${{ env.REGISTRY }}/${{ env.IMAGE_NAME }}:latest
            ${{ env.REGISTRY }}/${{ env.IMAGE_NAME }}:${{ github.sha }}
```

- [ ] **Step 2: Commit**

```bash
git add .github/
git commit -m "feat: add GitHub Actions workflow for ghcr.io deployment"
```

---

### Task 10: Final Integration Test

- [ ] **Step 1: Run the full test suite**

```bash
cd /Users/vadim/hpi-maker-memories
npm test
```

Expected: All tests pass (gallery, upload, api).

- [ ] **Step 2: Run Docker build**

```bash
docker build -t hpi-maker-memories .
```

Expected: Build succeeds.

- [ ] **Step 3: Run Docker Compose locally**

```bash
UPLOAD_PASSWORD=test SESSION_SECRET=secret docker compose up --build -d
```

Verify `http://localhost:3000` works end-to-end: login, upload an image, check `GET /api/images` returns it, verify the image URL is accessible.

```bash
docker compose down
```

- [ ] **Step 4: Final commit (if any cleanup needed)**

```bash
git log --oneline
```

Verify commit history looks clean.
