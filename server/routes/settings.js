const express = require('express');
const router = express.Router();
const settings = require('../db/settings');

router.get('/', (req, res) => {
  try {
    res.json(settings.get());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.put('/', (req, res) => {
  try {
    res.json(settings.update(req.body));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

module.exports = router;
