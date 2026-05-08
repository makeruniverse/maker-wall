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
    console.error('Upload failed:', err);
    res.status(500).json({ error: 'Upload failed', detail: err.message });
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
