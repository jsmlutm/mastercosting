const express = require('express');
const router = express.Router();
const velvetCostings = require('../db/velvetCostings');
const structures = require('../db/structures');

router.get('/', (req, res) => {
  try {
    const mode = req.query.versions === 'all' ? 'multi' : 'latest';
    res.json(velvetCostings.getAll(mode));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/stale-prices', (req, res) => {
  try { res.json(velvetCostings.getStalePriceCostings()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/by-structure/:fabricStructureId', (req, res) => {
  try {
    const result = velvetCostings.getLatestByFabricStructureId(req.params.fabricStructureId);
    res.json(result || null);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/:id', (req, res) => {
  try {
    const c = velvetCostings.getById(req.params.id);
    if (!c) return res.status(404).json({ error: 'Not found' });
    res.json(c);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/', (req, res) => {
  try {
    const { jvel_code, velvet_structure_id } = req.body;
    if (jvel_code?.trim()) {
      const existing = velvetCostings.findByJvelCode(jvel_code.trim());
      if (existing) return res.status(400).json({ error: `A velvet costing with code "${jvel_code.trim()}" already exists` });
    }
    const c = velvetCostings.create(req.body);
    if (velvet_structure_id) {
      structures.linkVelvetCosting(velvet_structure_id, c.id);
    }
    res.status(201).json(c);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.put('/:id', (req, res) => {
  try {
    const { jvel_code } = req.body;
    if (jvel_code?.trim()) {
      const existing = velvetCostings.findByJvelCode(jvel_code.trim(), req.params.id);
      if (existing) return res.status(400).json({ error: `A velvet costing with code "${jvel_code.trim()}" already exists` });
    }
    const c = velvetCostings.update(req.params.id, req.body);
    res.json(c);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.delete('/:id', (req, res) => {
  try { velvetCostings.remove(req.params.id); res.json({ success: true }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

router.get('/:id/versions', (req, res) => {
  try { res.json(velvetCostings.getVersionHistory(req.params.id)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/:id/update-prices', (req, res) => {
  try {
    const c = velvetCostings.updatePrices(req.params.id);
    if (!c) return res.status(404).json({ error: 'Not found' });
    res.status(201).json(c);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.post('/:id/duplicate', (req, res) => {
  try {
    const original = velvetCostings.getById(req.params.id);
    if (!original) return res.status(404).json({ error: 'Not found' });
    const newCode = (original.jvel_code || '') + ' (Copy)';
    const c = velvetCostings.duplicate(req.params.id, newCode);
    res.status(201).json(c);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

module.exports = router;
