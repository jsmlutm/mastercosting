const express = require('express');
const router = express.Router();
const structures = require('../db/structures');
const costings = require('../db/costings');
const settings = require('../db/settings');
const fabricTypes = require('../db/fabricTypes');
const { getDb } = require('../db/database');

// ─── Shared helpers for HTML card generation ───────────────────────────────

function esc(v) {
  if (v == null) return '';
  return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fmtDate(dateStr) {
  if (!dateStr) return '';
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : esc(dateStr);
}

function fmtN(v, dp = 1) {
  const n = parseFloat(v);
  return isNaN(n) ? null : n.toFixed(dp);
}

function fmtINR(n) {
  if (!n) return '—';
  return '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

function serverFibreType(quality) {
  const q = (quality || '').toUpperCase();
  if (q.includes('TRAM')) return 'Silk';
  if (q.includes('PTRAM')) return 'Silk';
  if (q.includes('20/22')) return 'Silk';
  if (q.includes('40/44')) return 'Silk';
  if (q.includes('THROWN')) return 'Silk';
  if (q.includes('ORGANZINE')) return 'Silk';
  if (q.includes('SILK')) return 'Silk';
  if (q.includes('MULBERRY')) return 'Silk';
  if (q.includes('VISCOSE')) return 'Viscose';
  if (q.includes('RAYON')) return 'Viscose';
  if (q.includes('BEMBERG')) return 'Viscose';
  if (q.includes('CUPRO')) return 'Viscose';
  if (q.includes('ECOVERA')) return 'Viscose';
  if (q.includes('COTTON')) return 'Cotton';
  if (q.includes('CTN')) return 'Cotton';
  if (q.includes('LINEN')) return 'Linen';
  if (q.includes(' LIN')) return 'Linen';
  if (q.includes('WOOL')) return 'Wool';
  if (q.includes('NYLON')) return 'Nylon';
  if (q.includes('BAMBOO')) return 'Bamboo';
  if (q.includes('CHENILLE')) return 'Chenille';
  if (q.includes('FRASER')) return 'Fraser';
  if (q.includes('ZARI')) return 'Zari/Metallic';
  if (q.includes('LUREX')) return 'Zari/Metallic';
  if (q.includes('METALLIC')) return 'Zari/Metallic';
  if (q.includes('POLY')) return 'Polyester';
  if (q.includes('PBT')) return 'Polyester';
  if (q.includes('PTT')) return 'Polyester';
  if (q.includes('RECYCLED')) return 'Polyester';
  return 'Other';
}

function computeCompositionFromYarns(yarns) {
  const map = {};
  let total = 0;
  yarns.forEach(yarn => {
    const weight = parseFloat(yarn.fabric_weight_gms) || 0;
    if (weight === 0) return;
    const fibre = serverFibreType(yarn.quality);
    map[fibre] = (map[fibre] || 0) + weight;
    total += weight;
  });
  if (total === 0) return [];
  return Object.entries(map)
    .map(([fibre, weight]) => ({ fibre, weight, pct: Math.round((weight / total) * 100) }))
    .sort((a, b) => b.pct - a.pct);
}

// Compute CIF/FOB from a linked costing ID. Returns null if no costing.
function computeCosting(db, fabricCostingId) {
  if (!fabricCostingId) return null;
  const fc = db.prepare('SELECT * FROM fabric_costings WHERE id = ?').get(fabricCostingId);
  if (!fc) return null;

  const yarnLines = db.prepare(`
    SELECT fyl.weight_to_issue_for_dyeing,
           COALESCE(fyl.price_per_kg_snapshot, y.cost_per_kg) AS cost_per_kg,
           COALESCE(fyl.dyeing_cost_snapshot, y.dyeing_cost)   AS dyeing_cost
    FROM fabric_yarn_lines fyl
    JOIN yarns y ON y.id = fyl.yarn_id
    WHERE fyl.fabric_costing_id = ?
  `).all(fabricCostingId);

  const finLines = db.prepare(`
    SELECT COALESCE(ffl.cost_snapshot, COALESCE(ffl.cost_override, fp.cost)) AS cost
    FROM fabric_finishing_lines ffl
    JOIN finishing_processes fp ON fp.id = ffl.finishing_process_id
    WHERE ffl.fabric_costing_id = ?
  `).all(fabricCostingId);

  let totalYarnCost = 0, totalDyeingCost = 0;
  yarnLines.forEach(l => {
    totalYarnCost   += (l.weight_to_issue_for_dyeing * l.cost_per_kg) / 1000;
    totalDyeingCost += (l.weight_to_issue_for_dyeing / 1000) * l.dyeing_cost;
  });
  const totalFinishing = finLines.reduce((s, l) => s + (l.cost || 0), 0);
  const freight   = (fc.fabric_weight_per_meter || 0) * 450 / 1000;
  const rejection = (totalYarnCost + totalDyeingCost) * 0.03;

  const regBase = totalYarnCost + totalDyeingCost +
    (fc.direct_conversion_cost || 0) + (fc.slow_production_surcharge_cost || 0) + totalFinishing;
  const regular_cif = Math.round(regBase + freight + (fc.depreciation || 0) + (fc.interest_on_loan || 0) + rejection);
  const regular_fob = Math.round(regular_cif - freight);

  const expBase = totalYarnCost + totalDyeingCost +
    (fc.express_direct_conversion_cost || 0) + (fc.express_slow_production_surcharge_cost || 0) + totalFinishing;
  const express_cif = Math.round(expBase + freight + (fc.express_depreciation || 0) + (fc.interest_on_loan || 0) + rejection);
  const express_fob = Math.round(express_cif - freight);

  return { regular_cif, regular_fob, express_cif, express_fob };
}

// Build a single card's inner HTML (used by both single and batch endpoints)
function buildCardHtml(s, warpYarns, weftYarns, composition, costing, image, isLast, isVelvet = false, groundYarns = [], pileYarns = [], groundComposition = [], pileComposition = [], finishingLines = []) {

  // Show quality as primary name, SAP code smaller below
  const yarnRows = (yarns) => yarns.map(y => {
    const name = esc(y.quality || y.yarn_name || y.sap_code || '—');
    const sub  = y.sap_code ? `<div style="color:#888;font-size:7.5px;margin-top:1px">${esc(y.sap_code)}</div>` : '';
    return `<tr>
      <td style="padding:2px 3px 2px 0;border-bottom:0.3px solid #eee;line-height:1.3">
        <strong>${name}</strong>${sub}
      </td>
      <td style="padding:2px 3px;text-align:right;border-bottom:0.3px solid #eee;font-family:monospace">
        ${y.fabric_weight_gms  != null ? Number(y.fabric_weight_gms).toFixed(2)  : '—'}
      </td>
      <td style="padding:2px 0 2px 3px;text-align:right;border-bottom:0.3px solid #eee;font-family:monospace">
        ${(y.costing_weight_override ?? y.costing_weight_gms) != null ? Number(y.costing_weight_override ?? y.costing_weight_gms).toFixed(2) : '—'}
      </td>
    </tr>`;
  }).join('');

  // Page break between cards in batch print
  const pageBreak = isLast ? '' : '<div style="break-after:page;page-break-after:always"></div>';

  // Avg PPC: read directly from avg_ppc field; fall back to final_ppc — never divide by yarn count
  const avgPpcValue =
    (s.avg_ppc && Number(s.avg_ppc) > 0)
      ? Number(s.avg_ppc).toFixed(1)
      : (s.final_ppc && Number(s.final_ppc) > 0)
        ? Number(s.final_ppc).toFixed(1)
        : '—';

  // Single-line personnel — covers all cases:
  //   fabric_structures velvet: artist_name/designer_name/weave_tech_name (resolved from IDs)
  //   velvet_structures:        artist/concept/technical (plain text)
  //   fabric_structures jacquard: same as fabric velvet
  const personnelParts = [
    (s.artist_name || s.artist)
      ? `Artist: ${esc(s.artist_name || s.artist)}`                            : null,
    (s.designer_name || s.concept)
      ? `Concept: ${esc(s.designer_name || s.concept)}`                        : null,
    (s.weave_tech_name || s.done_by || s.technical)
      ? `Weave Tech: ${esc(s.weave_tech_name || s.done_by || s.technical)}`    : null,
  ].filter(Boolean);

  return `
<div style="width:3.5in;min-height:8.5in;font-family:Arial,Helvetica,sans-serif;
            font-size:10px;padding:0.15in;box-sizing:border-box;
            display:flex;flex-direction:column;background:#fff;color:#000">

  <!-- Change 1 — JSML code as header -->
  <div style="text-align:center;border-bottom:1.5px solid #000;padding-bottom:8px;margin-bottom:8px">
    <div style="font-size:18px;font-weight:900;letter-spacing:2px;color:#000">${esc(s.jsml_code || '')}</div>
  </div>

  <!-- Identity -->
  ${fmtDate(s.date) ? `<div style="display:flex;gap:3px;margin-bottom:3px"><span style="color:#777;font-size:9px;white-space:nowrap">Date:</span><span style="font-size:9px;font-weight:600">${fmtDate(s.date)}</span></div>` : ''}
  ${s.design_name ? `<div style="display:flex;gap:3px;margin-bottom:3px"><span style="color:#777;font-size:9px;white-space:nowrap">Design Name:</span><span style="font-size:9px;font-weight:600">${esc(s.design_name)}</span></div>` : ''}
  ${s.reference   ? `<div style="display:flex;gap:3px;margin-bottom:3px"><span style="color:#777;font-size:9px;white-space:nowrap">Reference:</span><span style="font-size:9px;font-weight:600">${esc(s.reference)}</span></div>` : ''}

  <!-- Change 2 — personnel as one compact line -->
  ${personnelParts.length > 0 ? `
  <div style="font-size:9px;line-height:1.4;margin-bottom:3px;color:#333">
    ${personnelParts.join('&nbsp;&nbsp;·&nbsp;&nbsp;')}
  </div>` : ''}

  <div style="border-top:0.5px solid #bbb;margin:6px 0 5px"></div>

  <!-- Fabric details — velvet shows PHY WT, jacquard shows Wt/Mtr -->
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:3px 6px;margin-bottom:2px">
    ${isVelvet
      ? (fmtN(s.phy_wt, 1) ? `<div><span style="color:#777;font-size:9px">PHY WT: </span><span style="font-size:9px;font-weight:600">${fmtN(s.phy_wt, 1)} g/m</span></div>` : '')
      : (fmtN(s.fabric_wt_per_mtr, 0) ? `<div><span style="color:#777;font-size:9px">Wt/Mtr: </span><span style="font-size:9px;font-weight:600">${fmtN(s.fabric_wt_per_mtr, 0)} g/m</span></div>` : '')}
    ${fmtN(s.finished_width_cms)    ? `<div><span style="color:#777;font-size:9px">Width: </span><span style="font-size:9px;font-weight:600">${fmtN(s.finished_width_cms)} cm</span></div>` : ''}
    ${fmtN(s.horizontal_repeat_cms) ? `<div><span style="color:#777;font-size:9px">H. Repeat: </span><span style="font-size:9px;font-weight:600">${fmtN(s.horizontal_repeat_cms)} cm</span></div>` : ''}
    ${fmtN(s.actual_height_cms)     ? `<div><span style="color:#777;font-size:9px">V. Repeat: </span><span style="font-size:9px;font-weight:600">${fmtN(s.actual_height_cms)} cm</span></div>` : ''}
  </div>

  <!-- Change 3 — composition as comma-separated paragraph (three-level for velvet) -->
  ${composition.length > 0 ? `
  <div style="border-top:0.5px solid #bbb;margin:6px 0 5px"></div>
  <div style="font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#555;margin-bottom:3px">Composition</div>
  <div style="font-size:9px;color:#111;line-height:1.5;margin-bottom:${isVelvet && (groundComposition.length || pileComposition.length) ? '4px' : '0'}">
    ${composition.map(c => `${esc(c.pct)}% ${esc(c.fibre)}`).join(', ')}
  </div>
  ${isVelvet && groundComposition.length > 0 ? `
  <div style="font-size:8.5px;color:#555;margin-bottom:2px">
    <span style="font-weight:600;color:#1e40af">Ground:</span> ${groundComposition.map(c => `${esc(c.pct)}% ${esc(c.fibre)}`).join(', ')}
  </div>` : ''}
  ${isVelvet && pileComposition.length > 0 ? `
  <div style="font-size:8.5px;color:#555">
    <span style="font-weight:600;color:#b45309">Pile:</span> ${pileComposition.map(c => `${esc(c.pct)}% ${esc(c.fibre)}`).join(', ')}
  </div>` : ''}
  ` : ''}

  ${(finishingLines.length > 0 || s.finish_given) ? `
  <div style="border-top:0.5px solid #bbb;margin:6px 0 5px"></div>
  <div style="font-size:8.5px;font-weight:bold;text-transform:uppercase;letter-spacing:0.5px;color:#333;margin-bottom:2px">Finish Given</div>
  <div style="font-size:9px;font-weight:600;margin-bottom:4px">${finishingLines.length > 0 ? finishingLines.map(f => esc(f.process_name)).join(', ') : esc(s.finish_given)}</div>` : ''}

  <div style="border-top:0.5px solid #bbb;margin:6px 0 5px"></div>

  <!-- Warp section — Jacquard: single table; Velvet: Ground + Pile sub-tables -->
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
    <span style="font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#555">Warp Yarn Details</span>
    <span style="font-size:9px;font-weight:600">${s.epi != null ? `EPI: ${esc(s.epi)}` : ''}</span>
  </div>
  ${isVelvet ? `
  <div style="display:flex;gap:16px;margin-bottom:4px">
    <span style="font-size:9px">Reed: <strong>${s.reed != null ? esc(s.reed) : '___'}</strong></span>
    <span style="font-size:9px">Ends per Dent: <strong>${s.ends_per_dent != null ? esc(s.ends_per_dent) : '___'}</strong></span>
  </div>
  <div style="font-size:8.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#555;margin:4px 0 2px">Ground</div>
  <table style="width:100%;border-collapse:collapse;font-size:8.5px;margin-bottom:6px">
    <thead><tr>
      <th style="text-align:left;padding:2px 3px 2px 0;color:#666;font-weight:600;border-bottom:0.5px solid #999;width:58%">Yarn</th>
      <th style="text-align:right;padding:2px 3px;color:#666;font-weight:600;border-bottom:0.5px solid #999;width:21%">Yarn Wt</th>
      <th style="text-align:right;padding:2px 0 2px 3px;color:#666;font-weight:600;border-bottom:0.5px solid #999;width:21%">Costing Wt</th>
    </tr></thead>
    <tbody style="font-size:9px">${yarnRows(groundYarns)}</tbody>
  </table>
  <div style="font-size:8.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#555;margin-bottom:2px">Pile</div>
  <table style="width:100%;border-collapse:collapse;font-size:8.5px">
    <thead><tr>
      <th style="text-align:left;padding:2px 3px 2px 0;color:#666;font-weight:600;border-bottom:0.5px solid #999;width:58%">Yarn</th>
      <th style="text-align:right;padding:2px 3px;color:#666;font-weight:600;border-bottom:0.5px solid #999;width:21%">Yarn Wt</th>
      <th style="text-align:right;padding:2px 0 2px 3px;color:#666;font-weight:600;border-bottom:0.5px solid #999;width:21%">Costing Wt</th>
    </tr></thead>
    <tbody style="font-size:9px">${yarnRows(pileYarns)}</tbody>
  </table>
  ` : `
  <div style="display:flex;gap:16px;margin-bottom:4px">
    <span style="font-size:9px">Reed: <strong>${s.reed != null ? esc(s.reed) : '___'}</strong></span>
    <span style="font-size:9px">Ends per Dent: <strong>${s.ends_per_dent != null ? esc(s.ends_per_dent) : '___'}</strong></span>
  </div>
  <table style="width:100%;border-collapse:collapse;font-size:8.5px">
    <thead><tr>
      <th style="text-align:left;padding:2px 3px 2px 0;color:#666;font-weight:600;border-bottom:0.5px solid #999;width:58%">Yarn</th>
      <th style="text-align:right;padding:2px 3px;color:#666;font-weight:600;border-bottom:0.5px solid #999;width:21%">Yarn Wt</th>
      <th style="text-align:right;padding:2px 0 2px 3px;color:#666;font-weight:600;border-bottom:0.5px solid #999;width:21%">Costing Wt</th>
    </tr></thead>
    <tbody style="font-size:9px">${yarnRows(warpYarns)}</tbody>
  </table>
  `}

  <div style="border-top:0.5px solid #bbb;margin:6px 0 5px"></div>

  <!-- Weft: PPC + Avg PPC inline with header -->
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
    <span style="font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#555">Weft Yarn Details</span>
    <span style="font-size:9px;font-weight:600">
      ${s.woven_ppc != null ? `PPC: ${esc(fmtN(s.woven_ppc, 1) || s.woven_ppc)}&nbsp;&nbsp;` : ''}Avg: ${avgPpcValue}
    </span>
  </div>
  <!-- Change 6 — "Yarn Wt" header -->
  <table style="width:100%;border-collapse:collapse;font-size:8.5px">
    <thead><tr>
      <th style="text-align:left;padding:2px 3px 2px 0;color:#666;font-weight:600;border-bottom:0.5px solid #999;width:58%">Yarn</th>
      <th style="text-align:right;padding:2px 3px;color:#666;font-weight:600;border-bottom:0.5px solid #999;width:21%">Yarn Wt</th>
      <th style="text-align:right;padding:2px 0 2px 3px;color:#666;font-weight:600;border-bottom:0.5px solid #999;width:21%">Costing Wt</th>
    </tr></thead>
    <tbody style="font-size:9px">${yarnRows(weftYarns)}</tbody>
  </table>

  <!-- Change 7 — empty boxes for handwritten CIF/FOB -->
  <div style="border-top:0.5px solid #bbb;margin:6px 0 5px"></div>
  <table style="width:100%;border-collapse:collapse">
    <thead><tr>
      <th style="font-size:9px;padding:3px;text-align:left"></th>
      <th style="font-size:9px;padding:3px;text-align:center;color:#555;font-weight:600">Regular</th>
      <th style="font-size:9px;padding:3px;text-align:center;color:#555;font-weight:600">Special</th>
    </tr></thead>
    <tbody>
      <tr>
        <td style="font-size:9px;padding:3px;font-weight:600">CIF</td>
        <td style="border:1px solid #999;height:22px;width:38%;padding:2px"></td>
        <td style="border:1px solid #999;height:22px;width:38%;padding:2px"></td>
      </tr>
      <tr>
        <td style="font-size:9px;padding:3px;font-weight:600">FOB</td>
        <td style="border:1px solid #999;height:22px;width:38%;padding:2px"></td>
        <td style="border:1px solid #999;height:22px;width:38%;padding:2px"></td>
      </tr>
    </tbody>
  </table>

  <!-- Photo fills remaining space -->
  <div style="border-top:0.5px solid #bbb;margin:6px 0 0;flex:1;display:flex;flex-direction:column;justify-content:flex-end">
    ${image
      ? `<img src="/api/images/file/${esc(image.filename)}" alt="Design"
             style="width:100%;max-height:160px;object-fit:cover;display:block;margin-top:6px">`
      : `<div style="height:80px;border:1px dashed #ccc;display:flex;align-items:center;
                     justify-content:center;color:#bbb;font-size:8px;margin-top:6px">No photo uploaded</div>`
    }
  </div>

</div>
${pageBreak}`;
}

// Build a complete standalone HTML page wrapping one or more cards
function buildPrintPage(cardsHtml, title) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${esc(title)}</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  html, body { background:#e5e7eb; }
  body { padding:0; }
  .toolbar {
    background:#f1f5f9; border-bottom:1px solid #e2e8f0;
    padding:12px 20px; display:flex; align-items:center; gap:8px;
    font-family:system-ui,sans-serif; font-size:13px;
  }
  .toolbar button {
    padding:7px 16px; border:none; border-radius:6px; cursor:pointer; font-size:13px; font-weight:600;
  }
  .btn-print { background:#0d9488; color:white; }
  .btn-close { background:#64748b; color:white; }
  .toolbar span { color:#6b7280; font-size:12px; margin-left:4px; }
  .cards-wrapper { padding:24px; display:flex; flex-direction:column; gap:24px; align-items:flex-start; }
  @media print {
    * { -webkit-print-color-adjust:exact !important; print-color-adjust:exact !important; color-adjust:exact !important; }
    html, body { margin:0 !important; padding:0 !important; background:white !important; }
    .toolbar { display:none !important; }
    .cards-wrapper { padding:0; gap:0; }
    @page { size:3.5in 8.5in portrait; margin:0; }
  }
</style>
</head>
<body>
<div class="toolbar">
  <button class="btn-print" onclick="window.print()">Print</button>
  <button class="btn-close" onclick="window.close()">Close</button>
  <span id="card-count"></span>
</div>
<div class="cards-wrapper">
${cardsHtml}
</div>
<script>
  // Count cards for toolbar label
  var count = document.querySelectorAll('.cards-wrapper > div[style]').length;
  document.getElementById('card-count').textContent =
    count + ' card' + (count !== 1 ? 's' : '') + ' \u00b7 3.5\u00d78.5 in';
  // Auto-print after images load
  window.addEventListener('load', function() {
    setTimeout(function() { window.print(); }, 400);
  });
</script>
</body>
</html>`;
}

// Fetch all data needed for one Jacquard/Dobby structure card
function fetchCardData(db, id) {
  const s = structures.getById(id);
  if (!s) return null;

  let composition = [];
  try { composition = JSON.parse(s.composition_json || '[]'); } catch (_) {}
  composition.sort((a, b) => (b.pct || 0) - (a.pct || 0));

  const costing = computeCosting(db, s.fabric_costing_id);

  const image = db.prepare(`
    SELECT filename FROM design_images
    WHERE fabric_structure_id = ?
    ORDER BY sort_order, id LIMIT 1
  `).get(s.id);

  const finishingLines = db.prepare(`
    SELECT fp.process_name, COALESCE(fsfl.cost_override, fp.cost) AS cost
    FROM fabric_structure_finishing_lines fsfl
    JOIN finishing_processes fp ON fp.id = fsfl.finishing_process_id
    WHERE fsfl.fabric_structure_id = ?
    ORDER BY fsfl.sort_order
  `).all(s.id);

  const lookupName = (pid) => {
    if (!pid) return null;
    const p = db.prepare('SELECT name FROM personnel WHERE id = ?').get(pid);
    return p ? p.name : null;
  };
  const enrichedS = {
    ...s,
    artist_name:     lookupName(s.artist_id),
    designer_name:   lookupName(s.designer_id),
    weave_tech_name: lookupName(s.weave_technician_id),
  };

  const isVelvet = s.fabric_type === 'velvet';
  const allWarpYarns = enrichedS.warp_yarns || [];
  const allWeftYarns = enrichedS.weft_yarns || [];

  let groundComposition = [], pileComposition = [];
  if (isVelvet) {
    const groundWarpYarns = allWarpYarns.filter(y => y.yarn_type !== 'pile');
    const pileWarpYarns   = allWarpYarns.filter(y => y.yarn_type === 'pile');
    groundComposition = computeCompositionFromYarns([...groundWarpYarns, ...allWeftYarns]);
    pileComposition   = computeCompositionFromYarns(pileWarpYarns);
  }

  return {
    s: enrichedS,
    warpYarns: allWarpYarns,
    weftYarns: allWeftYarns,
    composition,
    costing,
    image,
    isVelvet,
    groundYarns: isVelvet ? allWarpYarns.filter(y => y.yarn_type === 'ground') : [],
    pileYarns:   isVelvet ? allWarpYarns.filter(y => y.yarn_type === 'pile')   : [],
    groundComposition,
    pileComposition,
    finishingLines,
  };
}

// Fetch all data needed for one Velvet structure card
function fetchVelvetCardData(db, id) {
  const s = db.prepare('SELECT * FROM velvet_structures WHERE id = ?').get(id);
  if (!s) return null;

  let composition = [];
  try { composition = JSON.parse(s.composition_json || '[]'); } catch (_) {}
  composition.sort((a, b) => (b.pct || 0) - (a.pct || 0));

  const allWarpYarns = db.prepare(`
    SELECT * FROM velvet_structure_warp_yarns
    WHERE velvet_structure_id = ? ORDER BY sort_order
  `).all(id);
  const groundYarns = allWarpYarns.filter(y => y.yarn_type === 'ground');
  const pileYarns   = allWarpYarns.filter(y => y.yarn_type === 'pile');

  const weftYarns = db.prepare(`
    SELECT * FROM velvet_structure_weft_yarns
    WHERE velvet_structure_id = ? ORDER BY sort_order
  `).all(id);

  const image = db.prepare(`
    SELECT filename FROM design_images
    WHERE velvet_structure_id = ?
    ORDER BY sort_order, id LIMIT 1
  `).get(id);

  let groundComposition = [], pileComposition = [];
  try { groundComposition = JSON.parse(s.ground_composition_json || '[]'); } catch (_) {}
  try { pileComposition   = JSON.parse(s.pile_composition_json   || '[]'); } catch (_) {}
  groundComposition.sort((a, b) => (b.pct || 0) - (a.pct || 0));
  pileComposition.sort((a, b) => (b.pct || 0) - (a.pct || 0));

  // Fall back to yarn-based computation for older records with NULL JSON columns
  if (groundComposition.length === 0) {
    groundComposition = computeCompositionFromYarns([...groundYarns, ...weftYarns]);
  }
  if (pileComposition.length === 0) {
    pileComposition = computeCompositionFromYarns(pileYarns);
  }

  return { s, warpYarns: allWarpYarns, weftYarns, composition, costing: null, image, isVelvet: true, groundYarns, pileYarns, groundComposition, pileComposition };
}

// Auto-detect structure type and fetch card data.
// Velvet fabrics can live in either fabric_structures (fabric_type='velvet')
// or velvet_structures — always try both tables regardless of type hint.
function fetchAnyCardData(db, id, typeHint) {
  if (typeHint === 'jacquard') return fetchCardData(db, id);
  // Try fabric_structures first (covers both jacquard AND velvet stored there)
  const d = fetchCardData(db, id);
  if (d) return d;
  // Fall back to velvet_structures table
  return fetchVelvetCardData(db, id);
}

// ─── Single card: GET /api/structures/:id/print-card ───────────────────────
// Registered before /:id so Express doesn't confuse "print-card" as the param
// (this route is placed after /print-cards for the same reason — see below)

// ─── Batch print: GET /api/structures/print-cards?ids=1,2,3 ───────────────
// MUST be before /:id so Express doesn't match "print-cards" as an id param.
router.get('/print-cards', (req, res) => {
  try {
    const db = getDb();
    const ids = (req.query.ids || '').split(',').map(s => parseInt(s.trim())).filter(Boolean);
    if (!ids.length) return res.status(400).send('No IDs provided');
    const typeHint = req.query.type || null;

    const cardsHtml = ids.map((id, i) => {
      const d = fetchAnyCardData(db, id, typeHint);
      if (!d) return `<div style="padding:8px;color:red;font-family:sans-serif">Structure ${id} not found</div>`;
      return buildCardHtml(d.s, d.warpYarns, d.weftYarns, d.composition, d.costing, d.image, i === ids.length - 1, d.isVelvet, d.groundYarns || [], d.pileYarns || [], d.groundComposition || [], d.pileComposition || [], d.finishingLines || []);
    }).join('\n');

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(buildPrintPage(cardsHtml, `Cards: ${ids.join(', ')}`));
  } catch (e) { res.status(500).send(`Error: ${e.message}`); }
});

// ─── Single card: GET /api/structures/:id/print-card ───────────────────────
router.get('/:id/print-card', (req, res) => {
  res.setHeader('X-Debug', 'v2-' + Date.now());
  console.log('PRINT CARD ROUTE HIT - v2', new Date().toISOString(), 'id:', req.params.id);
  try {
    const db = getDb();
    const typeHint = req.query.type || null;
    const d = fetchAnyCardData(db, req.params.id, typeHint);
    if (!d) return res.status(404).send('<p>Structure not found</p>');
    const cardHtml = buildCardHtml(d.s, d.warpYarns, d.weftYarns, d.composition, d.costing, d.image, true, d.isVelvet, d.groundYarns || [], d.pileYarns || [], d.groundComposition || [], d.pileComposition || [], d.finishingLines || []);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(buildPrintPage(cardHtml, `Card - ${d.s.jsml_code || d.s.id}`));
  } catch (e) { res.status(500).send(`Error: ${e.message}`); }
});

// ─── List ──────────────────────────────────────────────────────────────────
router.get('/', (req, res) => {
  try { res.json(structures.getAll()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/:id', (req, res) => {
  try {
    const s = structures.getById(req.params.id);
    if (!s) return res.status(404).json({ error: 'Not found' });
    res.json(s);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/', (req, res) => {
  try {
    const { design_name } = req.body;
    if (design_name?.trim()) {
      const existing = structures.findByDesignName(design_name.trim());
      if (existing) return res.status(400).json({ error: `A structure with design name "${design_name.trim()}" already exists` });
    }
    res.status(201).json(structures.create(req.body));
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.put('/:id', (req, res) => {
  try {
    const { design_name } = req.body;
    if (design_name?.trim()) {
      const existing = structures.findByDesignName(design_name.trim(), req.params.id);
      if (existing) return res.status(400).json({ error: `A structure with design name "${design_name.trim()}" already exists` });
    }
    const s = structures.update(req.params.id, req.body);
    let syncWarnings = [];
    if (s.fabric_costing_id) {
      syncWarnings = costings.syncFromStructure(s.fabric_costing_id, s);
    }
    res.json({ ...s, syncWarnings });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.delete('/:id', (req, res) => {
  try { structures.remove(req.params.id); res.json({ success: true }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

// Card data for print card feature
router.get('/:id/card-data', (req, res) => {
  try {
    const s = structures.getById(req.params.id);
    if (!s) return res.status(404).json({ error: 'Not found' });
    const db = getDb();

    // Parse & sort composition (desc by pct)
    let composition = [];
    try { composition = JSON.parse(s.composition_json || '[]'); } catch (_) {}
    composition.sort((a, b) => (b.pct || 0) - (a.pct || 0));

    // Compute CIF/FOB from linked costing if it exists
    let costing = null;
    if (s.fabric_costing_id) {
      const fc = db.prepare(`SELECT * FROM fabric_costings WHERE id = ?`).get(s.fabric_costing_id);
      if (fc) {
        const yarnLines = db.prepare(`
          SELECT fyl.weight_to_issue_for_dyeing,
                 COALESCE(fyl.price_per_kg_snapshot, y.cost_per_kg) AS cost_per_kg,
                 COALESCE(fyl.dyeing_cost_snapshot, y.dyeing_cost)   AS dyeing_cost
          FROM fabric_yarn_lines fyl
          JOIN yarns y ON y.id = fyl.yarn_id
          WHERE fyl.fabric_costing_id = ?
        `).all(s.fabric_costing_id);

        const finLines = db.prepare(`
          SELECT COALESCE(ffl.cost_snapshot, COALESCE(ffl.cost_override, fp.cost)) AS cost
          FROM fabric_finishing_lines ffl
          JOIN finishing_processes fp ON fp.id = ffl.finishing_process_id
          WHERE ffl.fabric_costing_id = ?
        `).all(s.fabric_costing_id);

        let totalYarnCost = 0, totalDyeingCost = 0;
        yarnLines.forEach(l => {
          totalYarnCost   += (l.weight_to_issue_for_dyeing * l.cost_per_kg) / 1000;
          totalDyeingCost += (l.weight_to_issue_for_dyeing / 1000) * l.dyeing_cost;
        });
        const totalFinishing = finLines.reduce((sum, l) => sum + (l.cost || 0), 0);
        const freight  = (fc.fabric_weight_per_meter || 0) * 450 / 1000;
        const rejection = (totalYarnCost + totalDyeingCost) * 0.03;

        const regularBase = totalYarnCost + totalDyeingCost +
          (fc.direct_conversion_cost || 0) + (fc.slow_production_surcharge_cost || 0) + totalFinishing;
        const regular_cif = Math.round(regularBase + freight + (fc.depreciation || 0) + (fc.interest_on_loan || 0) + rejection);
        const regular_fob = Math.round(regular_cif - freight);

        const expressBase = totalYarnCost + totalDyeingCost +
          (fc.express_direct_conversion_cost || 0) + (fc.express_slow_production_surcharge_cost || 0) + totalFinishing;
        const express_cif = Math.round(expressBase + freight + (fc.express_depreciation || 0) + (fc.interest_on_loan || 0) + rejection);
        const express_fob = Math.round(express_cif - freight);

        costing = { regular_cif, regular_fob, express_cif, express_fob };
      }
    }

    // First uploaded image
    const image = db.prepare(`
      SELECT filename FROM design_images
      WHERE fabric_structure_id = ?
      ORDER BY sort_order, id LIMIT 1
    `).get(s.id);

    res.json({
      structure: {
        jsml_code: s.jsml_code,
        design_name: s.design_name,
        date: s.date,
        reference: s.reference,
        done_by: s.done_by,
        finish_given: s.finish_given,
        fabric_wt_per_mtr: s.fabric_wt_per_mtr,
        finished_width_cms: s.finished_width_cms,
        horizontal_repeat_cms: s.horizontal_repeat_cms,
        actual_height_cms: s.actual_height_cms,
        epi: s.epi,
        woven_ppc: s.woven_ppc,
        final_ppc: s.final_ppc,
        avg_ppc: s.avg_ppc ?? null,
      },
      warpYarns: s.warp_yarns || [],
      weftYarns: s.weft_yarns || [],
      composition,
      costing,
      image: image || null,
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Convert structure → costing
router.post('/:id/create-costing', (req, res) => {
  try {
    const s = structures.getById(req.params.id);
    if (!s) return res.status(404).json({ error: 'Not found' });

    if (s.design_name?.trim()) {
      const existingCosting = costings.findByDesignName(s.design_name.trim());
      if (existingCosting) return res.status(400).json({ error: `A costing with design name "${s.design_name.trim()}" already exists` });
    }

    const isVelvet = s.fabric_type === 'velvet';
    const warnings = [];
    const yarnLines = [];

    (s.warp_yarns || []).forEach(y => {
      if (!y.yarn_id) warnings.push(`Warp yarn "${y.quality || '(unnamed)'}" has no yarn master link — row skipped`);
      else yarnLines.push({
        yarn_id: y.yarn_id,
        gms_per_meter: Math.round(y.costing_weight_gms),
        weight_to_issue_for_dyeing: Math.round(y.costing_weight_gms),
        warp_or_weft: 'Warp',
      });
    });

    (s.weft_yarns || []).forEach(y => {
      if (!y.yarn_id) warnings.push(`Weft yarn "${y.quality || '(unnamed)'}" has no yarn master link — row skipped`);
      else yarnLines.push({
        yarn_id: y.yarn_id,
        gms_per_meter: Math.round(y.costing_weight_gms),
        weight_to_issue_for_dyeing: Math.round(y.costing_weight_gms),
        warp_or_weft: 'Weft',
      });
    });

    const finishingLines = (s.finishing_lines || []).map(f => ({
      finishing_process_id: f.finishing_process_id,
      cost_override: f.cost_override ?? null,
    }));

    let composition = '';
    try {
      const comp = JSON.parse(s.composition_json || '[]');
      composition = comp.map(c => `${c.pct}% ${c.fibre}`).join(', ');
    } catch (_) {}

    const ms = settings.get() || {};

    // Resolve express_direct_conversion_cost from fabric type
    let expressDcc = 190;
    if (s.fabric_type_id) {
      const ft = fabricTypes.getById(s.fabric_type_id);
      if (ft) expressDcc = ft.express_direct_conversion_cost;
    }

    const payload = {
      design_code: s.jsml_code || '',
      design_name: s.design_name || '',
      costing_weight_per_meter: 0,
      fabric_weight_per_meter: isVelvet
        ? (s.phy_wt ? Math.ceil(s.phy_wt) : 0)
        : (s.fabric_wt_per_mtr ? Math.ceil(s.fabric_wt_per_mtr) : 0),
      width_cms: s.finished_width_cms ? Math.round(s.finished_width_cms) : 0,
      final_ppc: s.final_ppc ? Math.round(s.final_ppc * 100) / 100 : 0,
      horizontal_repeat: s.horizontal_repeat_cms || null,
      vertical_repeat: s.vertical_repeat_cms || null,
      composition,
      notes: `Generated from structure: ${s.jsml_code || s.id}`,
      source: 'structure',
      // D. Other Costs — mirror CostingForm DEFAULTS + live master settings
      direct_conversion_cost: 250,
      express_direct_conversion_cost: expressDcc,
      fabric_type_id: s.fabric_type_id || null,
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
      yarn_lines: yarnLines,
      finishing_lines: finishingLines,
      artist_id: s.artist_id || null,
      designer_id: s.designer_id || null,
      weave_technician_id: s.weave_technician_id || null,
      colourway_id: s.colourway_id || null,
      customer_name: s.customer_name || null,
    };

    const costing = costings.create(payload);
    structures.linkCosting(s.id, costing.id);

    res.status(201).json({ costing, warnings });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

module.exports = router;
