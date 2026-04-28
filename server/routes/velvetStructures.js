const express = require('express');
const router = express.Router();
const velvetStructures = require('../db/velvetStructures');
const costings = require('../db/costings');
const settings = require('../db/settings');

router.get('/', (req, res) => {
  try { res.json(velvetStructures.getAll()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/:id', (req, res) => {
  try {
    const s = velvetStructures.getById(req.params.id);
    if (!s) return res.status(404).json({ error: 'Not found' });
    res.json(s);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/', (req, res) => {
  try { res.status(201).json(velvetStructures.create(req.body)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

router.put('/:id', (req, res) => {
  try {
    const s = velvetStructures.update(req.params.id, req.body);
    res.json(s);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.delete('/:id', (req, res) => {
  try { velvetStructures.remove(req.params.id); res.json({ success: true }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

// Convert velvet structure → costing (minimal — no yarn master links)
router.post('/:id/create-costing', (req, res) => {
  try {
    const s = velvetStructures.getById(req.params.id);
    if (!s) return res.status(404).json({ error: 'Not found' });

    let composition = '';
    try {
      const comp = JSON.parse(s.composition_json || '[]');
      composition = comp.map(c => `${c.pct}% ${c.fibre}`).join(', ');
    } catch (_) {}

    const ms = settings.get() || {};

    const payload = {
      design_code: s.jsml_code || '',
      design_name: s.design_name || '',
      costing_weight_per_meter: s.costing_wt_per_mtr ? Math.ceil(s.costing_wt_per_mtr) : 0,
      fabric_weight_per_meter: s.fabric_wt_per_mtr ? Math.ceil(s.fabric_wt_per_mtr) : 0,
      width_cms: s.finished_width_cms ? Math.round(s.finished_width_cms) : 0,
      final_ppc: s.final_ppc ? Math.round(s.final_ppc * 100) / 100 : 0,
      composition,
      notes: `Generated from velvet structure: ${s.jsml_code || s.id}`,
      source: 'structure',
      direct_conversion_cost: 250,
      express_direct_conversion_cost: 190,
      slow_production_surcharge_pics: ms.slow_production_surcharge_pics ?? 0,
      slow_production_surcharge_cost: 0,
      express_slow_production_surcharge_cost: 0,
      freight: 156.60,
      express_freight: 156.60,
      depreciation: ms.depreciation ?? 65,
      express_depreciation: ms.express_depreciation ?? 0,
      interest_on_loan: ms.interest_on_loan ?? 0,
      rejection_pct: 0.03,
      twisting_surcharge_pct: 0,
      designing_cost: 0,
      surcharge_per_extra_pic: ms.surcharge_per_extra_pic ?? 1.5,
      express_surcharge_per_extra_pic: ms.express_surcharge_per_extra_pic ?? 1.0,
      yarn_lines: [],
      finishing_lines: [],
    };

    const costing = costings.create(payload);
    velvetStructures.linkCosting(s.id, costing.id);

    res.status(201).json({ costing, warnings: ['Velvet structures have no yarn master links — yarn lines were not added to the costing.'] });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

module.exports = router;
