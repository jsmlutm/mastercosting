const express = require('express');
const router = express.Router();
const finishings = require('../db/finishings');
const { getDb } = require('../db/database');

router.get('/', (req, res) => {
  try {
    res.json(finishings.getAll(req.query.search || ''));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/:id', (req, res) => {
  const item = finishings.getById(req.params.id);
  if (!item) return res.status(404).json({ error: 'Not found' });
  res.json(item);
});

router.post('/', (req, res) => {
  try {
    const item = finishings.create(req.body);
    res.status(201).json(item);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.put('/:id', (req, res) => {
  try {
    const item = finishings.update(req.params.id, req.body);
    res.json(item);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

function finishingUsageCount(id) {
  const db = getDb();
  const row = db.prepare(`SELECT COUNT(DISTINCT fabric_costing_id) AS cnt FROM fabric_finishing_lines WHERE finishing_process_id = ?`).get(id);
  return row ? row.cnt : 0;
}

router.post('/bulk-delete', (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'No ids provided' });
    for (const id of ids) {
      const count = finishingUsageCount(id);
      if (count > 0) {
        const item = finishings.getById(id);
        return res.status(400).json({ error: `Cannot delete "${item?.process_name || id}" — it is used in ${count} costing(s).` });
      }
      finishings.remove(id);
    }
    res.json({ success: true, deleted: ids.length });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.delete('/:id', (req, res) => {
  try {
    const count = finishingUsageCount(req.params.id);
    if (count > 0) {
      const item = finishings.getById(req.params.id);
      return res.status(400).json({ error: `Cannot delete "${item?.process_name}" — it is used in ${count} costing(s).` });
    }
    finishings.remove(req.params.id);
    res.json({ success: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

module.exports = router;
