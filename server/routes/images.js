const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const imagesDb = require('../db/images');

const imagesDir = path.join(__dirname, '../../data/images');
if (!fs.existsSync(imagesDir)) fs.mkdirSync(imagesDir, { recursive: true });

// Use memory storage so we can decide destination dynamically
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\//.test(file.mimetype)) cb(null, true);
    else cb(new Error('Only image files are allowed'));
  },
});

// ── GET endpoints ─────────────────────────────────────────────────────────────

router.get('/fabric-structure/:id', (req, res) => {
  try { res.json(imagesDb.getForFabricStructure(req.params.id)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/velvet-structure/:id', (req, res) => {
  try { res.json(imagesDb.getForVelvetStructure(req.params.id)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/fabric-costing/:id', (req, res) => {
  try { res.json(imagesDb.getForFabricCosting(req.params.id)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/velvet-costing/:id', (req, res) => {
  try { res.json(imagesDb.getForVelvetCosting(req.params.id)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/temp/:tempKey', (req, res) => {
  try { res.json(imagesDb.getByTempKey(req.params.tempKey)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Upload ────────────────────────────────────────────────────────────────────

router.post('/upload', upload.single('image'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const { temp_key, entity_type, entity_id } = req.body;
    const safe = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const timestampedName = `${Date.now()}_${safe}`;

    let destDir, relativeFilename;

    if (temp_key) {
      // Pre-save upload: store in temp/[tempKey]/
      destDir = path.join(imagesDir, 'temp', temp_key);
      relativeFilename = `temp/${temp_key}/${timestampedName}`;
    } else if (entity_type && entity_id) {
      if (entity_type === 'fabric_structure') {
        destDir = path.join(imagesDir, String(entity_id));
        relativeFilename = `${entity_id}/${timestampedName}`;
      } else {
        // velvet_costing, velvet_structure, etc. — flat directory
        destDir = imagesDir;
        relativeFilename = timestampedName;
      }
    } else {
      return res.status(400).json({ error: 'Provide temp_key OR entity_type+entity_id' });
    }

    fs.mkdirSync(destDir, { recursive: true });
    fs.writeFileSync(path.join(destDir, timestampedName), req.file.buffer);

    const imgData = {
      filename: relativeFilename,
      original_name: req.file.originalname,
      caption: '',
    };

    if (temp_key) {
      imgData.temp_key = temp_key;
    } else {
      imgData.entity_type = entity_type;
      imgData.entity_id = parseInt(entity_id);
      if (entity_type === 'fabric_structure') imgData.fabric_structure_id = parseInt(entity_id);
      if (entity_type === 'velvet_structure') imgData.velvet_structure_id = parseInt(entity_id);
    }

    const img = imagesDb.create(imgData);
    res.status(201).json(img);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ── Link temp images to a saved structure ─────────────────────────────────────

router.post('/link-temp', (req, res) => {
  try {
    const { temp_key, fabric_structure_id } = req.body;
    if (!temp_key || !fabric_structure_id) {
      return res.status(400).json({ error: 'temp_key and fabric_structure_id are required' });
    }
    imagesDb.linkTemp(temp_key, parseInt(fabric_structure_id));
    res.json({ success: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ── Caption / Delete ──────────────────────────────────────────────────────────

router.patch('/:id/caption', (req, res) => {
  try {
    const img = imagesDb.updateCaption(req.params.id, req.body.caption || '');
    res.json(img);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.delete('/:id', (req, res) => {
  try { imagesDb.remove(req.params.id); res.json({ success: true }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

// ── File serving (supports sub-paths) ────────────────────────────────────────

router.get('/file/*', (req, res) => {
  const relativePath = req.params[0];
  if (!relativePath) return res.status(400).send('No filename');
  // Prevent directory traversal
  const filepath = path.resolve(path.join(imagesDir, relativePath));
  if (!filepath.startsWith(path.resolve(imagesDir))) return res.status(403).send('Forbidden');
  if (!fs.existsSync(filepath)) return res.status(404).send('Not found');
  res.sendFile(filepath);
});

module.exports = router;
