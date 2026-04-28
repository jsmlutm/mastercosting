const express = require('express');
const router = express.Router();
const personnel = require('../db/personnel');

router.get('/', (req, res) => {
  try { res.json(personnel.getAll()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/', (req, res) => {
  try {
    if (!req.body.name?.trim()) return res.status(400).json({ error: 'Name is required' });
    if (!['artist', 'designer', 'weave_technician', 'colourway'].includes(req.body.role))
      return res.status(400).json({ error: 'Invalid role' });
    res.status(201).json(personnel.create(req.body));
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.put('/:id', (req, res) => {
  try { res.json(personnel.update(req.params.id, req.body)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

router.delete('/:id', (req, res) => {
  try { personnel.remove(req.params.id); res.json({ success: true }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

module.exports = router;
