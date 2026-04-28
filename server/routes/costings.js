const express = require('express');
const router = express.Router();
const costings = require('../db/costings');

router.get('/', (req, res) => {
  try {
    const mode = req.query.versions === 'all' ? 'multi' : 'latest';
    res.json(costings.getAll(mode));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/stale-prices', (req, res) => {
  try { res.json(costings.getStalePriceCostings()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/:id', (req, res) => {
  const item = costings.getById(req.params.id);
  if (!item) return res.status(404).json({ error: 'Not found' });
  res.json(item);
});

router.post('/', (req, res) => {
  try {
    const { design_code, design_name } = req.body;
    if (design_code) {
      const existing = costings.findByDesignCode(design_code.trim());
      if (existing) {
        return res.status(409).json({
          error: `A costing with design code "${design_code}" already exists`,
          existingId: existing.id,
          design_code,
        });
      }
    }
    if (design_name?.trim()) {
      const existing = costings.findByDesignName(design_name.trim());
      if (existing) return res.status(400).json({ error: `A costing with design name "${design_name.trim()}" already exists` });
    }
    const item = costings.create({ ...req.body, source: 'manual' });
    res.status(201).json(item);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.put('/:id', (req, res) => {
  try {
    const { design_name } = req.body;
    if (design_name?.trim()) {
      const existing = costings.findByDesignName(design_name.trim(), req.params.id);
      if (existing) return res.status(400).json({ error: `A costing with design name "${design_name.trim()}" already exists` });
    }
    const item = costings.update(req.params.id, { ...req.body, source: 'manual' });
    res.json(item);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.delete('/:id', (req, res) => {
  try {
    costings.remove(req.params.id);
    res.json({ success: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.get('/:id/versions', (req, res) => {
  try {
    res.json(costings.getVersionHistory(req.params.id));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/:id/update-prices', (req, res) => {
  try {
    const item = costings.updatePrices(req.params.id);
    if (!item) return res.status(404).json({ error: 'Not found' });
    res.status(201).json(item);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.post('/:id/duplicate', (req, res) => {
  try {
    const original = costings.getById(req.params.id);
    if (!original) return res.status(404).json({ error: 'Not found' });
    const newCode = (original.design_code || '') + ' (Copy)';
    const item = costings.duplicate(req.params.id, newCode);
    res.status(201).json(item);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

module.exports = router;
