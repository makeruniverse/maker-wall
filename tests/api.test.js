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
