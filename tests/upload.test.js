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
