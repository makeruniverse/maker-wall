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
