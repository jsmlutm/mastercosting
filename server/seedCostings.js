/**
 * seedCostings.js
 * Reads JSML COSTING Feb 2025_Copy.xlsx (or JSML_COSTING_Feb_2025.xlsx)
 * from the project root and imports fabric costings into the database.
 *
 * Usage:  node server/seedCostings.js
 */

const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');
const { initPromise, getDb } = require('./db/database');
const costingsDb = require('./db/costings');

const ROOT = path.join(__dirname, '..');
const CANDIDATE_FILES = [
  'JSML_COSTING_Feb_2025.xlsx',
  'JSML COSTING Feb 2025_Copy.xlsx',
];

// ─── helpers ────────────────────────────────────────────────────────────────

function findFile() {
  for (const name of CANDIDATE_FILES) {
    const p = path.join(ROOT, name);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function s(v) { return String(v ?? '').trim(); }
function n(v) { const x = parseFloat(v); return isNaN(x) ? 0 : x; }

function parseWidth(v) {
  // "138 CMS", "139CMS", 138  →  138
  const x = parseFloat(String(v));
  return isNaN(x) ? null : x;
}

// ─── block parser ────────────────────────────────────────────────────────────

/**
 * Scans the JSML sheet rows and returns an array of parsed costing blocks.
 * Each block start is detected by:
 *   col J = "Finishing", col K = "Cost", col O contains "EXPRESS COSTING"
 *
 * Two layout variants exist in the sheet:
 *   Normal  – 4-row header (block start → design_name → fabric_info → SAP header)
 *   Compact – 3-row header (block start already has costing_weight in col C)
 */
function parseBlocks(rows) {
  const blocks = [];

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];

    // ── detect block start ─────────────────────────────────────────────────
    if (s(row[9]) !== 'Finishing') continue;
    if (s(row[10]) !== 'Cost') continue;
    if (!s(row[14]).toLowerCase().includes('express')) continue;

    // ── layout variant ─────────────────────────────────────────────────────
    const isCompact = s(row[1]).toLowerCase().includes('costing weight');

    let design_code, design_name, costing_weight, fabric_weight, width_cms, yarnHeaderIdx;

    if (isCompact) {
      //  r0: design_name(A), costing_weight(C), design_code(L)
      //  r1: design_code(A), fabric_weight(C), width(E)
      //  r2: SAP Yarn Code header
      design_code    = s(row[11]);
      design_name    = s(row[0]);
      costing_weight = n(row[2]);
      fabric_weight  = n(rows[r + 1]?.[2]);
      width_cms      = parseWidth(rows[r + 1]?.[4]);
      yarnHeaderIdx  = r + 2;
    } else {
      //  r0: design_code(L)
      //  r1: design_name(A, may be empty), costing_weight(C)
      //  r2: fabric_weight(C), width(E)
      //  r3: SAP Yarn Code header
      design_code    = s(row[11]);
      design_name    = s(rows[r + 1]?.[0]);
      costing_weight = n(rows[r + 1]?.[2]);
      fabric_weight  = n(rows[r + 2]?.[2]);
      width_cms      = parseWidth(rows[r + 2]?.[4]);
      yarnHeaderIdx  = r + 3;
    }

    if (!design_code) continue;
    if (!design_name) design_name = design_code;

    // ── find end of this block ─────────────────────────────────────────────
    let blockEnd = rows.length;
    for (let e = r + 1; e < rows.length; e++) {
      const er = rows[e];
      // Next block starts here
      if (s(er[9]) === 'Finishing' && s(er[10]) === 'Cost' &&
          s(er[14]).toLowerCase().includes('express')) {
        blockEnd = e;
        break;
      }
      // "Total Cost FOB" marks the last summary row
      if (s(er[11]).toLowerCase().includes('total cost fob')) {
        blockEnd = e + 1;
        break;
      }
    }

    // ── yarn lines  (from yarnHeaderIdx+1 until col B = "Total") ──────────
    const yarnLines = [];
    let final_ppc = 0;

    for (let i = yarnHeaderIdx + 1; i < blockEnd; i++) {
      const yr = rows[i];
      if (s(yr[1]) === 'Total') break;        // end-of-yarn sentinel
      const sap = s(yr[0]);
      if (!sap) continue;                      // skip blank / label rows
      const ppc = n(yr[8]);
      if (ppc > 0) final_ppc = ppc;
      yarnLines.push({
        sap_code:                   sap,
        yarn_name:                  s(yr[1]),
        gms_per_meter:              n(yr[3]),
        weight_to_issue_for_dyeing: n(yr[4]),
        warp_or_weft:               s(yr[7]) || 'Warp',
      });
    }

    // ── finishing processes (col J/K across the whole block) ───────────────
    const finishingProcesses = [];
    for (let i = r + 1; i < blockEnd; i++) {
      const fr = rows[i];
      const jv = s(fr[9]);
      const kv = n(fr[10]);
      if (jv && jv !== 'Finishing' && jv !== 'Cost' && jv !== 'Total' && kv > 0) {
        finishingProcesses.push({ name: jv, cost: kv });
      }
    }

    // ── cost fields (col L/M/N = regular, col O/P/Q = express) ─────────────
    const costs = {
      surcharge_per_extra_pic:               1.5,
      express_surcharge_per_extra_pic:        1.0,
      direct_conversion_cost:                250,
      express_direct_conversion_cost:         190,
      slow_production_surcharge_pics:          0,
      slow_production_surcharge_cost:          0,
      express_slow_production_surcharge_cost:  0,
      freight:                               156.6,
      express_freight:                       156.6,
      depreciation:                           65,
      express_depreciation:                    0,
      interest_on_loan:                        0,
      rejection_pct:                          0.03,
      twisting_surcharge_pct:                  0,
      designing_cost:                          0,
    };

    for (let i = r + 1; i < blockEnd; i++) {
      const cr = rows[i];
      const label = s(cr[11]).toLowerCase().replace(/\s+/g, ' ');
      const M = n(cr[12]);   // col M – sometimes a % or pic count
      const N = n(cr[13]);   // col N – regular value
      const P = n(cr[15]);   // col P – express % or pic count
      const Q = n(cr[16]);   // col Q – express value

      if (label.includes('surcharge per extra pic')) {
        costs.surcharge_per_extra_pic        = N;
        costs.express_surcharge_per_extra_pic = Q;
      } else if (label.includes('direct conversion')) {
        costs.direct_conversion_cost        = N;
        costs.express_direct_conversion_cost = Q;
      } else if (label.includes('slow production surcharge')) {
        costs.slow_production_surcharge_pics           = M;
        costs.slow_production_surcharge_cost           = N;
        costs.express_slow_production_surcharge_cost   = Q;
      } else if (label === 'freight') {
        costs.freight         = N;
        costs.express_freight = Q;
      } else if (label === 'depreciation') {
        costs.depreciation         = N;
        costs.express_depreciation = Q;
      } else if (label.includes('interest') && label.includes('loan')) {
        costs.interest_on_loan = N;
      } else if (label.includes("rejection")) {
        costs.rejection_pct = M;
      } else if (label.includes('twisting surcharge')) {
        costs.twisting_surcharge_pct = M;
      } else if (label === 'designing') {
        costs.designing_cost = N;
      }
    }

    blocks.push({
      design_code,
      design_name,
      costing_weight_per_meter: costing_weight,
      fabric_weight_per_meter:  fabric_weight,
      width_cms,
      final_ppc,
      ...costs,
      _yarnLines:          yarnLines,
      _finishingProcesses: finishingProcesses,
    });
  }

  return blocks;
}

// ─── main ────────────────────────────────────────────────────────────────────

async function main() {
  const filePath = findFile();
  if (!filePath) {
    console.error('\nERROR: Excel file not found. Looked for:');
    CANDIDATE_FILES.forEach(f => console.error('  ' + path.join(ROOT, f)));
    process.exit(1);
  }
  console.log('Reading:', path.relative(ROOT, filePath));

  const wb   = XLSX.readFile(filePath);
  const name = wb.SheetNames.find(n => n === 'JSML') || wb.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' });

  console.log(`Sheet "${name}" — ${rows.length} rows\n`);

  const blocks = parseBlocks(rows);
  console.log(`Found ${blocks.length} costing block(s)\n`);
  if (!blocks.length) { console.log('Nothing to import.'); process.exit(0); }

  await initPromise;
  const db = getDb();

  // Pre-load yarn and finishing lookup tables
  const allYarns      = db.prepare('SELECT id, sap_code FROM yarns').all();
  const allFinishings = db.prepare('SELECT id, process_name, cost FROM finishing_processes').all();

  const yarnBySap = {};
  for (const y of allYarns) yarnBySap[y.sap_code.trim()] = y.id;

  function findFinishing(name, cost) {
    const norm = name.trim().toLowerCase();
    // 1. exact name + cost
    let m = allFinishings.find(f =>
      f.process_name.trim().toLowerCase() === norm && f.cost === cost
    );
    if (m) return m.id;
    // 2. name only (cost may differ slightly)
    m = allFinishings.find(f => f.process_name.trim().toLowerCase() === norm);
    if (m) return m.id;
    return null;
  }

  // ── import each block ─────────────────────────────────────────────────────
  let totalCostings  = 0;
  let totalYarnLines = 0;
  const missingSap      = new Set();
  const missingFinishing = [];

  for (const block of blocks) {
    console.log(`─── ${block.design_code}  (${block.design_name})`);

    // Resolve yarn lines → yarn_id
    const resolvedYarns = [];
    for (const yl of block._yarnLines) {
      const yarn_id = yarnBySap[yl.sap_code];
      if (!yarn_id) {
        missingSap.add(yl.sap_code);
        console.log(`    ⚠  Yarn not found: ${yl.sap_code}`);
        continue;
      }
      resolvedYarns.push({
        yarn_id,
        gms_per_meter:              yl.gms_per_meter,
        weight_to_issue_for_dyeing: yl.weight_to_issue_for_dyeing,
        warp_or_weft:               yl.warp_or_weft,
      });
    }

    // Resolve finishing processes → finishing_process_id
    const resolvedFinishing = [];
    for (const fp of block._finishingProcesses) {
      const fp_id = findFinishing(fp.name, fp.cost);
      if (!fp_id) {
        missingFinishing.push({ name: fp.name, cost: fp.cost, design: block.design_code });
        console.log(`    ⚠  Finishing not found: "${fp.name}" (cost ${fp.cost})`);
        continue;
      }
      resolvedFinishing.push({ finishing_process_id: fp_id, cost_override: null });
    }

    const payload = {
      design_code:                           block.design_code,
      design_name:                           block.design_name,
      costing_weight_per_meter:              block.costing_weight_per_meter,
      fabric_weight_per_meter:               block.fabric_weight_per_meter,
      width_cms:                             block.width_cms,
      final_ppc:                             block.final_ppc,
      direct_conversion_cost:                block.direct_conversion_cost,
      express_direct_conversion_cost:        block.express_direct_conversion_cost,
      slow_production_surcharge_pics:        block.slow_production_surcharge_pics,
      slow_production_surcharge_cost:        block.slow_production_surcharge_cost,
      express_slow_production_surcharge_cost:block.express_slow_production_surcharge_cost,
      freight:                               block.freight,
      express_freight:                       block.express_freight,
      depreciation:                          block.depreciation,
      express_depreciation:                  block.express_depreciation,
      interest_on_loan:                      block.interest_on_loan,
      rejection_pct:                         block.rejection_pct,
      twisting_surcharge_pct:                block.twisting_surcharge_pct,
      designing_cost:                        block.designing_cost,
      surcharge_per_extra_pic:               block.surcharge_per_extra_pic,
      express_surcharge_per_extra_pic:       block.express_surcharge_per_extra_pic,
      notes:                                 null,
      source:                                'import',
      yarn_lines:                            resolvedYarns,
      finishing_lines:                       resolvedFinishing,
    };

    const existing = db.prepare('SELECT id FROM fabric_costings WHERE design_code = ?').get(block.design_code);
    if (existing) {
      costingsDb.update(existing.id, payload);
      console.log(`    ✓ Updated  (id ${existing.id}) — ${resolvedYarns.length} yarn(s), ${resolvedFinishing.length} finishing(s)`);
    } else {
      const created = costingsDb.create(payload);
      console.log(`    ✓ Created  (id ${created.id}) — ${resolvedYarns.length} yarn(s), ${resolvedFinishing.length} finishing(s)`);
    }

    totalCostings++;
    totalYarnLines += resolvedYarns.length;
  }

  // ── summary ───────────────────────────────────────────────────────────────
  console.log('\n' + '━'.repeat(50));
  console.log(`  Costings imported  : ${totalCostings}`);
  console.log(`  Yarn lines imported: ${totalYarnLines}`);

  if (missingSap.size > 0) {
    console.log(`\n  ⚠  SAP codes not in yarns table (${missingSap.size}):`);
    for (const c of missingSap) console.log(`       ${c}`);
  }
  if (missingFinishing.length > 0) {
    console.log(`\n  ⚠  Finishing processes not found (${missingFinishing.length}):`);
    for (const f of missingFinishing)
      console.log(`       "${f.name}" (cost ${f.cost}) — in ${f.design}`);
  }

  console.log('━'.repeat(50) + '\nDone.\n');
}

main().catch(e => { console.error('\nFATAL:', e.message); process.exit(1); });
