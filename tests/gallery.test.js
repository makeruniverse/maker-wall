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
