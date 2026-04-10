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
