const express = require('express');
const router = express.Router();
const fabricTypes = require('../db/fabricTypes');

router.get('/', (req, res) => {
  try { res.json(fabricTypes.getAll()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/', (req, res) => {
  try { res.status(201).json(fabricTypes.create(req.body)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

router.put('/:id', (req, res) => {
  try { res.json(fabricTypes.update(req.params.id, req.body)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

router.delete('/:id', (req, res) => {
  try { fabricTypes.remove(req.params.id); res.json({ success: true }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

module.exports = router;
