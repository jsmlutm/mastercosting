const express = require('express');
const router = express.Router();
const multer = require('multer');
const XLSX = require('xlsx');
const yarnsDb = require('../db/yarns');
const finishingsDb = require('../db/finishings');
const costingsDb = require('../db/costings');
const { getDb } = require('../db/database');

const upload = multer({ storage: multer.memoryStorage() });

// ─── Existing POST / (unchanged, with costings stub) ──────────────────────────

router.post('/', upload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const importYarns = req.body.importYarns !== 'false';
    const importFinishings = req.body.importFinishings !== 'false';

    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });

    let yarnCount = 0;
    let finishingCount = 0;

    // Import Yarns from YarnList sheet
    if (importYarns) {
      const sheetName = workbook.SheetNames.find(n => n.toLowerCase().includes('yarn'));
      if (sheetName) {
        const sheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

        let headerRowIdx = 0;
        for (let r = 0; r < Math.min(5, rows.length); r++) {
          if (rows[r].join(' ').toLowerCase().includes('sap')) {
            headerRowIdx = r;
            break;
          }
        }

        const headers = rows[headerRowIdx].map(h => String(h || '').trim().toLowerCase());

        const findCol = (substring) =>
          headers.findIndex(h => h.includes(substring.toLowerCase()));

        const cols = {
          sapCode:          findCol('sap'),
          finishingProcess: findCol('finishing process'),
          finishingCost:    findCol('price in inr for finishing'),
          dyeingCost:       findCol('dyeing cost'),
          variationBuffer:  findCol('variation buffer'),
          costPerKg:        findCol('jsml costing'),
          oldRef:           findCol('old reference'),
          remarks:          findCol('remarks'),
        };

        const getStr = (row, idx) => idx >= 0 ? String(row[idx] || '').trim() : '';
        const getNum = (row, idx) => idx >= 0 ? parseFloat(row[idx]) : NaN;

        for (let i = headerRowIdx + 1; i < rows.length; i++) {
          const row = rows[i];
          const sapCode = getStr(row, cols.sapCode);
          if (!sapCode || sapCode === '') continue;

          const costPerKgVal = getNum(row, cols.costPerKg);
          const bufferRaw = getNum(row, cols.variationBuffer);
          const oldRef = getStr(row, cols.oldRef);
          const remarksVal = getStr(row, cols.remarks);
          const remarks = [oldRef, remarksVal].filter(Boolean).join(' | ');

          yarnsDb.upsertBySapCode({
            sap_code: sapCode,
            yarn_name: sapCode,
            finishing_process: getStr(row, cols.finishingProcess) || null,
            finishing_cost: getNum(row, cols.finishingCost) || 0,
            cost_per_kg: !isNaN(costPerKgVal) ? costPerKgVal : 0,
            dyeing_cost: getNum(row, cols.dyeingCost) || 0,
            variation_buffer_pct: !isNaN(bufferRaw) ? bufferRaw : 0.15,
            remarks: remarks || null,
          });
          yarnCount++;
        }
      }
    }

    // Import Finishing Processes from FinishingList sheet
    if (importFinishings) {
      const sheetName = workbook.SheetNames.find(n => n.toLowerCase().includes('finish'));
      if (sheetName) {
        const sheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
        const toInsert = [];

        for (let i = 1; i < rows.length; i++) {
          const row = rows[i];
          const processName = String(row[0] || '').trim();
          if (!processName || processName.startsWith('Data /')) continue;

          const cost = parseFloat(row[1]);
          if (isNaN(cost)) continue;

          const remarks = String(row[3] || '').trim() || null;
          toInsert.push({ process_name: processName, cost, remarks });
        }

        if (toInsert.length > 0) {
          finishingsDb.insertMany(toInsert);
          finishingCount = toInsert.length;
        }
      }
    }

    res.json({
      success: true,
      yarnCount,
      finishingCount,
      costingCount: 0,
      message: `Imported ${yarnCount} yarns and ${finishingCount} finishing processes.`,
    });
  } catch (e) {
    console.error('Import error:', e);
    res.status(500).json({ error: e.message });
  }
});

// ─── Template Downloads (GET) ─────────────────────────────────────────────────

router.get('/templates/yarns', (req, res) => {
  const headers = [
    'SAP Code', 'Yarn Name', 'Finishing Process', 'Finishing Cost', 'Cost Per KG', 'Dyeing Cost', 'Variation Buffer %', 'Remarks',
    'Fibre 1 Type', 'Fibre 1 %', 'Fibre 2 Type', 'Fibre 2 %', 'Fibre 3 Type', 'Fibre 3 %', 'Fibre 4 Type', 'Fibre 4 %',
  ];
  const note = ['Enter fibre types and percentages. Total must = 100%. Allowed types: Polyester, Viscose, Cotton, Silk, Linen, Wool, Nylon, Acrylic, Bamboo, Modal, Cupro/Bemberg, Zari/Metallic, Other'];
  const example = ['PLR.C.TC.100D.1P', '100/1 Poly Dyed', 'REELING', 35, 333.5, 200, 0.15, '', 'Polyester', 60, 'Viscose', 40, '', '', '', ''];

  const ws = XLSX.utils.aoa_to_sheet([headers, example, [], note]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'YarnList');

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.set('Content-Disposition', 'attachment; filename="Yarn_Upload_Template.xlsx"');
  res.send(buf);
});

router.get('/templates/finishings', (req, res) => {
  const headers = ['Process Name', 'Cost in Rs', 'Vendor Name', 'Vendor Code', 'Remarks'];
  const example = ['Softening/PPCL', 40, 'Arvind Finishers', 'AF-001', 'Revised Nov 2021'];

  const ws = XLSX.utils.aoa_to_sheet([headers, example]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'FinishingList');

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.set('Content-Disposition', 'attachment; filename="Finishing_Upload_Template.xlsx"');
  res.send(buf);
});

router.get('/templates/costings', (req, res) => {
  const headerHeaders = [
    'Design Code', 'Design Name', 'Costing Weight Per Meter (gms)', 'Fabric Weight Per Meter (gms)',
    'Width CMS', 'Final PPC', 'Direct Conversion Cost Regular', 'Direct Conversion Cost Express',
    'Slow Production Surcharge Pics', 'Surcharge Per Extra Pic Regular', 'Surcharge Per Extra Pic Express',
    'Freight', 'Depreciation Regular', 'Depreciation Express', 'Interest on Loan',
    'Rejection %', 'Twisting Surcharge %', 'Designing Cost', 'Notes',
  ];
  const headerExample = [
    'JJRD 7384', 'MD 278 BIG', 383, 348, 138, 88, 250, 190, 32, 1.5, 1.0, 156.60, 65, 0, 0, 0.03, 0, 0, 'Standard article',
  ];

  const yarnHeaders = ['Design Code', 'SAP Code', 'Gms Per Meter', 'Weight to Issue for Dyeing', 'Warp or Weft'];
  const yarnExample = ['JJRD 7384', 'PLR.C.TC.100D.1P', 111, 111, 'Warp'];

  const finHeaders = ['Design Code', 'Process Name', 'Cost Override (leave blank for default)'];
  const finExample = ['JJRD 7384', 'Softening/PPCL', ''];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headerHeaders, headerExample]), 'CostingHeader');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([yarnHeaders, yarnExample]), 'YarnLines');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([finHeaders, finExample]), 'FinishingLines');

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.set('Content-Disposition', 'attachment; filename="Costing_Upload_Template.xlsx"');
  res.send(buf);
});

// ─── POST /yarns ──────────────────────────────────────────────────────────────

router.post('/yarns', upload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames.find(n => n === 'YarnList') || workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

    const db = getDb();
    let created = 0;
    let updated = 0;
    let fieldsChanged = 0;
    const skipped = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const sapCode = String(row[0] || '').trim();

      // Skip empty rows silently
      if (!sapCode) continue;

      // Skip header row
      if (sapCode.toUpperCase().includes('SAP')) continue;

      const existing = db.prepare('SELECT * FROM yarns WHERE sap_code = ?').get(sapCode);

      // Read composition columns (cols I–P = indices 8–15, pairs of fibre type + percentage)
      const composition = [];
      for (let c = 0; c < 4; c++) {
        const fibreType = String(row[8 + c * 2] || '').trim();
        const pct = parseFloat(row[9 + c * 2]);
        if (fibreType && !isNaN(pct) && pct > 0) {
          composition.push({ fibre_type: fibreType, percentage: pct });
        }
      }

      const newData = {
        yarn_name:            String(row[1] || '').trim() || sapCode,
        finishing_process:    String(row[2] || '').trim() || null,
        finishing_cost:       parseFloat(row[3]) || 0,
        cost_per_kg:          parseFloat(row[4]) || 0,
        dyeing_cost:          parseFloat(row[5]) || 0,
        variation_buffer_pct: parseFloat(row[6]) || 0,
        remarks:              String(row[7] || '').trim() || null,
      };

      if (existing) {
        // Count fields that the CASE-guarded UPDATE will actually change
        const strFields = ['yarn_name', 'finishing_process', 'vendor_name', 'remarks'];
        const numFields = ['finishing_cost', 'cost_per_kg', 'dyeing_cost', 'variation_buffer_pct'];
        for (const f of strFields) {
          if (newData[f] && newData[f] !== '' && String(newData[f]) !== String(existing[f] || '')) fieldsChanged++;
        }
        for (const f of numFields) {
          if (newData[f] != null && newData[f] !== 0 && newData[f] !== existing[f]) fieldsChanged++;
        }
        updated++;
      } else {
        created++;
      }

      yarnsDb.upsertBySapCode({ sap_code: sapCode, ...newData, composition });
    }

    res.json({ created, updated, fieldsChanged, skipped });
  } catch (e) {
    console.error('Yarn import error:', e);
    res.status(500).json({ error: e.message });
  }
});

// ─── POST /finishings ─────────────────────────────────────────────────────────

router.post('/finishings', upload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames.find(n => n === 'FinishingList') || workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

    let created = 0;
    let updated = 0;
    let fieldsChanged = 0;
    const skipped = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const processName = String(row[0] || '').trim();

      // Skip empty rows silently
      if (!processName) continue;

      // Skip header row
      if (processName.toLowerCase().includes('process name')) continue;

      const cost = parseFloat(row[1]);
      if (isNaN(cost)) {
        skipped.push({ row: i + 1, value: processName, reason: 'Cost is not a number' });
        continue;
      }

      const vendor_name = String(row[2] || '').trim() || null;
      const vendor_code = String(row[3] || '').trim() || null;
      const remarks = String(row[4] || '').trim() || null;

      const result = finishingsDb.upsertByName({ process_name: processName, cost, vendor_name, vendor_code, remarks });
      if (result.action === 'created') {
        created++;
      } else {
        updated++;
        fieldsChanged += result.fieldsChanged;
      }
    }

    res.json({ created, updated, fieldsChanged, skipped });
  } catch (e) {
    console.error('Finishing import error:', e);
    res.status(500).json({ error: e.message });
  }
});

// ─── POST /costings ───────────────────────────────────────────────────────────

router.post('/costings', upload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const db = getDb();
    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });

    // Helper to get sheet rows
    const getRows = (name) => {
      const sheet = workbook.Sheets[name];
      if (!sheet) return [];
      return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    };

    const headerRows = getRows('CostingHeader');
    const yarnRows = getRows('YarnLines');
    const finRows = getRows('FinishingLines');

    // Build yarn lines map: design_code -> [lines]
    const yarnLinesByCode = {};
    for (let i = 0; i < yarnRows.length; i++) {
      const row = yarnRows[i];
      const designCode = String(row[0] || '').trim();
      if (!designCode) continue;
      // Skip header
      if (designCode.toLowerCase() === 'design code') continue;

      const sapCode = String(row[1] || '').trim();
      if (!sapCode) continue;

      const yarn = db.prepare('SELECT id FROM yarns WHERE sap_code = ?').get(sapCode);
      if (!yarn) continue;

      if (!yarnLinesByCode[designCode]) yarnLinesByCode[designCode] = [];
      yarnLinesByCode[designCode].push({
        yarn_id: yarn.id,
        gms_per_meter: parseFloat(row[2]) || 0,
        weight_to_issue_for_dyeing: parseFloat(row[3]) || 0,
        warp_or_weft: String(row[4] || '').trim() || null,
      });
    }

    // Build finishing lines map: design_code -> [lines]
    const finLinesByCode = {};
    for (let i = 0; i < finRows.length; i++) {
      const row = finRows[i];
      const designCode = String(row[0] || '').trim();
      if (!designCode) continue;
      // Skip header
      if (designCode.toLowerCase() === 'design code') continue;

      const processName = String(row[1] || '').trim();
      if (!processName) continue;

      const fp = db.prepare(
        `SELECT id FROM finishing_processes WHERE LOWER(TRIM(process_name)) = LOWER(TRIM(?))`
      ).get(processName);
      if (!fp) continue;

      const costOverrideRaw = row[2];
      const costOverride = (costOverrideRaw !== '' && costOverrideRaw !== null && costOverrideRaw !== undefined)
        ? parseFloat(costOverrideRaw)
        : null;

      if (!finLinesByCode[designCode]) finLinesByCode[designCode] = [];
      finLinesByCode[designCode].push({
        finishing_process_id: fp.id,
        cost_override: (!isNaN(costOverride) && costOverride !== null) ? costOverride : null,
      });
    }

    // Parse overwriteCodes from FormData (design codes of manual costings the user approved to overwrite)
    let overwriteCodes = [];
    try {
      const raw = req.body.overwriteCodes;
      if (raw) overwriteCodes = JSON.parse(raw);
    } catch (_) {}

    let created = 0;
    let updated = 0;
    const skipped = [];
    const conflicts = []; // manual costings that would be overwritten without approval

    for (let i = 0; i < headerRows.length; i++) {
      const row = headerRows[i];
      const designCode = String(row[0] || '').trim();

      if (!designCode) continue;

      // Skip header row
      if (designCode.toLowerCase() === 'design code') continue;

      const freight = parseFloat(row[11]) || 0;

      const costingData = {
        design_code: designCode,
        design_name: String(row[1] || '').trim() || null,
        costing_weight_per_meter: parseFloat(row[2]) || 0,
        fabric_weight_per_meter: parseFloat(row[3]) || 0,
        width_cms: parseFloat(row[4]) || 0,
        final_ppc: parseFloat(row[5]) || 0,
        direct_conversion_cost: parseFloat(row[6]) || 0,
        express_direct_conversion_cost: parseFloat(row[7]) || 0,
        slow_production_surcharge_pics: parseFloat(row[8]) || 0,
        slow_production_surcharge_cost: 0,
        surcharge_per_extra_pic: parseFloat(row[9]) || 0,
        express_surcharge_per_extra_pic: parseFloat(row[10]) || 0,
        freight: freight,
        express_freight: freight,
        depreciation: parseFloat(row[12]) || 0,
        express_depreciation: parseFloat(row[13]) || 0,
        interest_on_loan: parseFloat(row[14]) || 0,
        rejection_pct: parseFloat(row[15]) || 0,
        twisting_surcharge_pct: parseFloat(row[16]) || 0,
        designing_cost: parseFloat(row[17]) || 0,
        express_slow_production_surcharge_cost: 0,
        composition: null,
        notes: String(row[18] || '').trim() || null,
        yarn_lines: yarnLinesByCode[designCode] || [],
        finishing_lines: finLinesByCode[designCode] || [],
        source: 'import',
      };

      const existing = db.prepare('SELECT id, source FROM fabric_costings WHERE design_code = ?').get(designCode);

      if (existing) {
        // If manually entered and not in approved overwrite list, collect as conflict
        if (existing.source === 'manual' && !overwriteCodes.includes(designCode)) {
          conflicts.push({ design_code: designCode, id: existing.id });
          continue;
        }
        costingsDb.update(existing.id, costingData);
        updated++;
      } else {
        costingsDb.create(costingData);
        created++;
      }
    }

    res.json({ created, updated, skipped, conflicts });
  } catch (e) {
    console.error('Costing import error:', e);
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
