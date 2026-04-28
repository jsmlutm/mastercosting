const express = require('express');
const router = express.Router();
const yarns = require('../db/yarns');
const { getDb } = require('../db/database');

router.get('/', (req, res) => {
  try {
    res.json(yarns.getAll(req.query.search || ''));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/:id', (req, res) => {
  const yarn = yarns.getById(req.params.id);
  if (!yarn) return res.status(404).json({ error: 'Not found' });
  res.json(yarn);
});

router.post('/', (req, res) => {
  try {
    const yarn = yarns.create(req.body);
    res.status(201).json(yarn);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.put('/:id', (req, res) => {
  try {
    const yarn = yarns.update(req.params.id, req.body);
    res.json(yarn);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

function yarnUsageCount(id) {
  const db = getDb();
  const row = db.prepare(`SELECT COUNT(DISTINCT fabric_costing_id) AS cnt FROM fabric_yarn_lines WHERE yarn_id = ?`).get(id);
  return row ? row.cnt : 0;
}

router.post('/bulk-delete', (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'No ids provided' });
    for (const id of ids) {
      const count = yarnUsageCount(id);
      if (count > 0) {
        const yarn = yarns.getById(id);
        return res.status(400).json({ error: `Cannot delete "${yarn?.yarn_name || id}" — it is used in ${count} costing(s).` });
      }
      yarns.remove(id);
    }
    res.json({ success: true, deleted: ids.length });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.delete('/:id', (req, res) => {
  try {
    const count = yarnUsageCount(req.params.id);
    if (count > 0) {
      const yarn = yarns.getById(req.params.id);
      return res.status(400).json({ error: `Cannot delete "${yarn?.yarn_name}" — it is used in ${count} costing(s).` });
    }
    yarns.remove(req.params.id);
    res.json({ success: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

module.exports = router;
