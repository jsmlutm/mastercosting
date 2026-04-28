const { getDb } = require('./database');

const getAll = (mode = 'latest') => {
  // mode='latest': one row per design (is_latest only), with version_count badge
  // mode='multi':  only designs with 2+ versions, all versions included
  const db = getDb();
  const whereClause = mode === 'multi'
    ? `WHERE fc.design_code IN (SELECT design_code FROM fabric_costings GROUP BY design_code HAVING COUNT(*) > 1)`
    : `WHERE COALESCE(fc.is_latest, 1) = 1`;
  const orderClause = mode === 'multi'
    ? `ORDER BY fc.design_code ASC, COALESCE(fc.version, 1) ASC`
    : `ORDER BY fc.created_at DESC`;

  const rows = db.prepare(`
    SELECT
      fc.id,
      fc.design_code,
      fc.composition,
      fc.width_cms,
      fc.customer_name,
      fc.created_at,
      COALESCE(fc.direct_conversion_cost, 0)          AS direct_conversion_cost,
      COALESCE(fc.slow_production_surcharge_cost, 0)  AS slow_production_surcharge_cost,
      COALESCE(fc.express_direct_conversion_cost, 0)  AS express_direct_conversion_cost,
      COALESCE(fc.express_slow_production_surcharge_cost, 0) AS express_slow_production_surcharge_cost,
      COALESCE(fc.interest_on_loan, 0)                AS interest_on_loan,
      COALESCE(fc.depreciation, 0)                    AS depreciation,
      COALESCE(fc.express_depreciation, 0)            AS express_depreciation,
      COALESCE((
        SELECT SUM(fyl.weight_to_issue_for_dyeing * COALESCE(fyl.price_per_kg_snapshot, y.cost_per_kg) / 1000.0
                 + fyl.weight_to_issue_for_dyeing / 1000.0 * COALESCE(fyl.dyeing_cost_snapshot, y.dyeing_cost))
        FROM fabric_yarn_lines fyl
        JOIN yarns y ON y.id = fyl.yarn_id
        WHERE fyl.fabric_costing_id = fc.id
      ), 0) AS yarn_dyeing_cost,
      COALESCE((
        SELECT SUM(COALESCE(ffl.cost_snapshot, COALESCE(ffl.cost_override, fp.cost)))
        FROM fabric_finishing_lines ffl
        JOIN finishing_processes fp ON fp.id = ffl.finishing_process_id
        WHERE ffl.fabric_costing_id = fc.id
      ), 0) AS finishing_cost,
      COALESCE(fc.version, 1) AS version,
      fc.parent_costing_id,
      COALESCE(fc.is_latest, 1) AS is_latest,
      (SELECT COUNT(*) FROM fabric_costings fc2 WHERE fc2.design_code = fc.design_code) AS version_count,
      (SELECT COUNT(*) FROM design_images di
       JOIN fabric_structures fs ON fs.id = di.entity_id AND di.entity_type = 'fabric_structure'
       WHERE fs.fabric_costing_id = fc.id) AS image_count
    FROM fabric_costings fc
    ${whereClause}
    ${orderClause}
  `).all();

  return rows.map(row => {
    const rejection = row.yarn_dyeing_cost * 0.03;
    const base = row.yarn_dyeing_cost + row.finishing_cost + row.interest_on_loan + rejection;
    const fob_regular = Math.round(base + row.direct_conversion_cost + row.slow_production_surcharge_cost + row.depreciation);
    const fob_express = Math.round(base + row.express_direct_conversion_cost + row.express_slow_production_surcharge_cost + row.express_depreciation);
    return { id: row.id, design_code: row.design_code, composition: row.composition, width_cms: row.width_cms, customer_name: row.customer_name, created_at: row.created_at, fob_regular, fob_express, version: row.version, parent_costing_id: row.parent_costing_id, is_latest: row.is_latest, version_count: row.version_count, image_count: row.image_count || 0 };
  });
};

const getById = (id) => {
  const db = getDb();
  const costing = db.prepare(`
    SELECT fc.*,
      pa.name AS artist_name,
      pd.name AS designer_name,
      pw.name AS weave_technician_name,
      pc.name AS colourway_name
    FROM fabric_costings fc
    LEFT JOIN personnel pa ON pa.id = fc.artist_id
    LEFT JOIN personnel pd ON pd.id = fc.designer_id
    LEFT JOIN personnel pw ON pw.id = fc.weave_technician_id
    LEFT JOIN personnel pc ON pc.id = fc.colourway_id
    WHERE fc.id = ?
  `).get(id);
  if (!costing) return null;

  const yarnLines = db.prepare(`
    SELECT fyl.*, y.sap_code, y.yarn_name, y.cost_per_kg AS master_price_per_kg, y.dyeing_cost AS master_dyeing_cost,
           COALESCE(fyl.price_per_kg_snapshot, y.cost_per_kg) AS cost_per_kg,
           COALESCE(fyl.dyeing_cost_snapshot, y.dyeing_cost) AS dyeing_cost
    FROM fabric_yarn_lines fyl
    JOIN yarns y ON y.id = fyl.yarn_id
    WHERE fyl.fabric_costing_id = ?
    ORDER BY fyl.sort_order
  `).all(id);

  // Attach composition to each yarn line
  const yarnIds = [...new Set(yarnLines.map(l => l.yarn_id).filter(Boolean))];
  const compsByYarnId = {};
  yarnIds.forEach(yid => {
    compsByYarnId[yid] = db.prepare(`SELECT fibre_type, percentage FROM yarn_compositions WHERE yarn_id = ? ORDER BY sort_order`).all(yid);
  });
  yarnLines.forEach(line => { line.composition = compsByYarnId[line.yarn_id] || []; });

  const finishingLines = db.prepare(`
    SELECT ffl.*, fp.process_name, fp.cost as base_cost
    FROM fabric_finishing_lines ffl
    JOIN finishing_processes fp ON fp.id = ffl.finishing_process_id
    WHERE ffl.fabric_costing_id = ?
    ORDER BY ffl.sort_order
  `).all(id);

  return { ...costing, yarn_lines: yarnLines, finishing_lines: finishingLines };
};

const create = (data) => {
  const db = getDb();
  const { yarn_lines = [], finishing_lines = [], ...costing } = data;

  const insertCosting = db.transaction(() => {
    const stmt = db.prepare(`
      INSERT INTO fabric_costings (
        design_code, design_name, costing_weight_per_meter, fabric_weight_per_meter,
        width_cms, final_ppc, horizontal_repeat, vertical_repeat,
        direct_conversion_cost, slow_production_surcharge_pics, slow_production_surcharge_cost,
        freight, depreciation, interest_on_loan, rejection_pct, twisting_surcharge_pct,
        designing_cost, surcharge_per_extra_pic,
        express_direct_conversion_cost, express_slow_production_surcharge_cost,
        express_freight, express_depreciation, express_surcharge_per_extra_pic,
        composition, notes, source, customer_name,
        artist_id, designer_id, weave_technician_id, colourway_id,
        fabric_type_id
      ) VALUES (
        @design_code, @design_name, @costing_weight_per_meter, @fabric_weight_per_meter,
        @width_cms, @final_ppc, @horizontal_repeat, @vertical_repeat,
        @direct_conversion_cost, @slow_production_surcharge_pics, @slow_production_surcharge_cost,
        @freight, @depreciation, @interest_on_loan, @rejection_pct, @twisting_surcharge_pct,
        @designing_cost, @surcharge_per_extra_pic,
        @express_direct_conversion_cost, @express_slow_production_surcharge_cost,
        @express_freight, @express_depreciation, @express_surcharge_per_extra_pic,
        @composition, @notes, @source, @customer_name,
        @artist_id, @designer_id, @weave_technician_id, @colourway_id,
        @fabric_type_id
      )
    `);
    const result = stmt.run(costing);
    const costingId = result.lastInsertRowid;

    const yarnStmt = db.prepare(`
      INSERT INTO fabric_yarn_lines (fabric_costing_id, yarn_id, gms_per_meter, weight_to_issue_for_dyeing, warp_or_weft, sort_order, price_per_kg_snapshot, dyeing_cost_snapshot)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    yarn_lines.forEach((line, i) => {
      const masterYarn = line.yarn_id ? db.prepare(`SELECT cost_per_kg, dyeing_cost FROM yarns WHERE id = ?`).get(line.yarn_id) : null;
      yarnStmt.run(costingId, line.yarn_id, line.gms_per_meter || 0, line.weight_to_issue_for_dyeing || 0, line.warp_or_weft, i,
        masterYarn?.cost_per_kg ?? null, masterYarn?.dyeing_cost ?? null);
    });

    const finStmt = db.prepare(`
      INSERT INTO fabric_finishing_lines (fabric_costing_id, finishing_process_id, cost_override, sort_order, cost_snapshot)
      VALUES (?, ?, ?, ?, ?)
    `);
    finishing_lines.forEach((line, i) => {
      const masterFin = line.finishing_process_id ? db.prepare(`SELECT cost FROM finishing_processes WHERE id = ?`).get(line.finishing_process_id) : null;
      finStmt.run(costingId, line.finishing_process_id, line.cost_override ?? null, i, masterFin?.cost ?? null);
    });

    return costingId;
  });

  const id = insertCosting();
  return getById(id);
};

const update = (id, data) => {
  const db = getDb();
  const { yarn_lines = [], finishing_lines = [], ...costing } = data;

  const updateCosting = db.transaction(() => {
    db.prepare(`
      UPDATE fabric_costings SET
        design_code = @design_code,
        design_name = @design_name,
        costing_weight_per_meter = @costing_weight_per_meter,
        fabric_weight_per_meter = @fabric_weight_per_meter,
        width_cms = @width_cms,
        final_ppc = @final_ppc,
        horizontal_repeat = @horizontal_repeat,
        vertical_repeat = @vertical_repeat,
        direct_conversion_cost = @direct_conversion_cost,
        slow_production_surcharge_pics = @slow_production_surcharge_pics,
        slow_production_surcharge_cost = @slow_production_surcharge_cost,
        freight = @freight,
        depreciation = @depreciation,
        interest_on_loan = @interest_on_loan,
        rejection_pct = @rejection_pct,
        twisting_surcharge_pct = @twisting_surcharge_pct,
        designing_cost = @designing_cost,
        surcharge_per_extra_pic = @surcharge_per_extra_pic,
        express_direct_conversion_cost = @express_direct_conversion_cost,
        express_slow_production_surcharge_cost = @express_slow_production_surcharge_cost,
        express_freight = @express_freight,
        express_depreciation = @express_depreciation,
        express_surcharge_per_extra_pic = @express_surcharge_per_extra_pic,
        composition = @composition,
        notes = @notes,
        source = @source,
        customer_name = @customer_name,
        artist_id = @artist_id,
        designer_id = @designer_id,
        weave_technician_id = @weave_technician_id,
        colourway_id = @colourway_id,
        updated_at = datetime('now')
      WHERE id = @id
    `).run({ ...costing, id });
    db.prepare(`UPDATE fabric_costings SET fabric_type_id = ? WHERE id = ?`).run(costing.fabric_type_id ?? null, id);

    db.prepare(`DELETE FROM fabric_yarn_lines WHERE fabric_costing_id = ?`).run(id);
    db.prepare(`DELETE FROM fabric_finishing_lines WHERE fabric_costing_id = ?`).run(id);

    const yarnStmt = db.prepare(`
      INSERT INTO fabric_yarn_lines (fabric_costing_id, yarn_id, gms_per_meter, weight_to_issue_for_dyeing, warp_or_weft, sort_order, price_per_kg_snapshot, dyeing_cost_snapshot)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    yarn_lines.forEach((line, i) => {
      const masterYarn = line.yarn_id ? db.prepare(`SELECT cost_per_kg, dyeing_cost FROM yarns WHERE id = ?`).get(line.yarn_id) : null;
      yarnStmt.run(id, line.yarn_id, line.gms_per_meter || 0, line.weight_to_issue_for_dyeing || 0, line.warp_or_weft, i,
        masterYarn?.cost_per_kg ?? null, masterYarn?.dyeing_cost ?? null);
    });

    const finStmt = db.prepare(`
      INSERT INTO fabric_finishing_lines (fabric_costing_id, finishing_process_id, cost_override, sort_order, cost_snapshot)
      VALUES (?, ?, ?, ?, ?)
    `);
    finishing_lines.forEach((line, i) => {
      const masterFin = line.finishing_process_id ? db.prepare(`SELECT cost FROM finishing_processes WHERE id = ?`).get(line.finishing_process_id) : null;
      finStmt.run(id, line.finishing_process_id, line.cost_override ?? null, i, masterFin?.cost ?? null);
    });
  });

  updateCosting();
  return getById(id);
};

// Sync structure-derived fields into a linked costing.
// Preserves all user-editable Other Costs fields (direct_conversion_cost, depreciation, etc.)
const syncFromStructure = (costingId, s) => {
  const db = getDb();

  const warnings = [];
  const yarnLines = [];

  (s.warp_yarns || []).forEach(y => {
    if (!y.yarn_id) warnings.push(`Warp yarn "${y.quality || '(unnamed)'}" has no yarn master link — skipped`);
    else yarnLines.push({ yarn_id: y.yarn_id, gms_per_meter: Math.round(y.costing_weight_gms), weight_to_issue_for_dyeing: Math.round(y.costing_weight_gms), warp_or_weft: 'Warp' });
  });
  (s.weft_yarns || []).forEach(y => {
    if (!y.yarn_id) warnings.push(`Weft yarn "${y.quality || '(unnamed)'}" has no yarn master link — skipped`);
    else yarnLines.push({ yarn_id: y.yarn_id, gms_per_meter: Math.round(y.costing_weight_gms), weight_to_issue_for_dyeing: Math.round(y.costing_weight_gms), warp_or_weft: 'Weft' });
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

  const doSync = db.transaction(() => {
    db.prepare(`
      UPDATE fabric_costings SET
        design_name               = ?,
        fabric_weight_per_meter   = ?,
        width_cms                 = ?,
        final_ppc                 = ?,
        horizontal_repeat         = ?,
        vertical_repeat           = ?,
        composition               = ?,
        updated_at                = datetime('now')
      WHERE id = ?
    `).run(
      s.design_name || '',
      s.fabric_wt_per_mtr ? Math.ceil(s.fabric_wt_per_mtr) : 0,
      s.finished_width_cms  ? Math.round(s.finished_width_cms)   : 0,
      s.final_ppc           ? Math.round(s.final_ppc * 100) / 100 : 0,
      s.horizontal_repeat_cms || null,
      s.vertical_repeat_cms  || null,
      composition,
      costingId,
    );
    // Resolve express_direct_conversion_cost from fabric type
    let expressDcc = null;
    if (s.fabric_type_id) {
      const ft = db.prepare(`SELECT express_direct_conversion_cost FROM fabric_types WHERE id = ?`).get(s.fabric_type_id);
      if (ft) expressDcc = ft.express_direct_conversion_cost;
    }
    db.prepare(`UPDATE fabric_costings SET artist_id = ?, designer_id = ?, weave_technician_id = ?, colourway_id = ?, fabric_type_id = ?${expressDcc !== null ? ', express_direct_conversion_cost = ?' : ''} WHERE id = ?`)
      .run(...[s.artist_id || null, s.designer_id || null, s.weave_technician_id || null, s.colourway_id || null, s.fabric_type_id || null, ...(expressDcc !== null ? [expressDcc] : []), costingId]);

    db.prepare(`DELETE FROM fabric_yarn_lines     WHERE fabric_costing_id = ?`).run(costingId);
    db.prepare(`DELETE FROM fabric_finishing_lines WHERE fabric_costing_id = ?`).run(costingId);

    const yarnStmt = db.prepare(`INSERT INTO fabric_yarn_lines (fabric_costing_id, yarn_id, gms_per_meter, weight_to_issue_for_dyeing, warp_or_weft, sort_order) VALUES (?, ?, ?, ?, ?, ?)`);
    yarnLines.forEach((line, i) => {
      yarnStmt.run(costingId, line.yarn_id, line.gms_per_meter, line.weight_to_issue_for_dyeing, line.warp_or_weft, i);
    });

    const finStmt = db.prepare(`INSERT INTO fabric_finishing_lines (fabric_costing_id, finishing_process_id, cost_override, sort_order) VALUES (?, ?, ?, ?)`);
    finishingLines.forEach((line, i) => finStmt.run(costingId, line.finishing_process_id, line.cost_override ?? null, i));
  });

  doSync();
  return warnings;
};

const remove = (id) => {
  const db = getDb();
  db.prepare(`UPDATE fabric_structures SET fabric_costing_id = NULL WHERE fabric_costing_id = ?`).run(id);
  return db.prepare(`DELETE FROM fabric_costings WHERE id = ?`).run(id);
};

const duplicate = (id, newDesignCode) => {
  const original = getById(id);
  if (!original) return null;
  const { id: _id, created_at, updated_at, yarn_lines, finishing_lines, ...rest } = original;
  return create({
    ...rest,
    design_code: newDesignCode,
    yarn_lines: yarn_lines.map(({ id, fabric_costing_id, sap_code, yarn_name, cost_per_kg, dyeing_cost, ...line }) => line),
    finishing_lines: finishing_lines.map(({ id, fabric_costing_id, process_name, base_cost, ...line }) => line),
  });
};

const getVersionHistory = (id) => {
  const db = getDb();
  const costing = db.prepare(`SELECT id, version, parent_costing_id FROM fabric_costings WHERE id = ?`).get(id);
  if (!costing) return [];
  const rootId = costing.parent_costing_id ?? costing.id;
  return db.prepare(`
    SELECT id, design_code, version, created_at, updated_at, is_latest,
           COALESCE((
             SELECT SUM(fyl.weight_to_issue_for_dyeing * COALESCE(fyl.price_per_kg_snapshot, y.cost_per_kg) / 1000.0
                      + fyl.weight_to_issue_for_dyeing / 1000.0 * COALESCE(fyl.dyeing_cost_snapshot, y.dyeing_cost))
             FROM fabric_yarn_lines fyl JOIN yarns y ON y.id = fyl.yarn_id WHERE fyl.fabric_costing_id = fc.id
           ), 0) +
           COALESCE((SELECT SUM(COALESCE(ffl.cost_snapshot, COALESCE(ffl.cost_override, fp.cost)))
             FROM fabric_finishing_lines ffl JOIN finishing_processes fp ON fp.id = ffl.finishing_process_id WHERE ffl.fabric_costing_id = fc.id
           ), 0) AS total_yarn_finishing_cost,
           COALESCE(fc.direct_conversion_cost, 0) AS direct_conversion_cost,
           COALESCE(fc.depreciation, 0) AS depreciation,
           COALESCE(fc.interest_on_loan, 0) AS interest_on_loan
    FROM fabric_costings fc
    WHERE fc.id = ? OR fc.parent_costing_id = ?
    ORDER BY COALESCE(fc.version, 1) ASC
  `).all(rootId, rootId);
};

const updatePrices = (id) => {
  const db = getDb();
  const original = getById(id);
  if (!original) return null;

  const rootId = original.parent_costing_id ?? original.id;
  const newVersion = (original.version || 1) + 1;

  const { id: _id, created_at, updated_at, yarn_lines, finishing_lines, version: _v, parent_costing_id: _p, is_latest: _l, ...rest } = original;

  const doUpdate = db.transaction(() => {
    // Mark all versions of this costing as not latest
    db.prepare(`UPDATE fabric_costings SET is_latest = 0 WHERE id = ? OR parent_costing_id = ?`).run(rootId, rootId);

    // Create new version record
    const stmt = db.prepare(`
      INSERT INTO fabric_costings (
        design_code, design_name, costing_weight_per_meter, fabric_weight_per_meter,
        width_cms, final_ppc, horizontal_repeat, vertical_repeat,
        direct_conversion_cost, slow_production_surcharge_pics, slow_production_surcharge_cost,
        freight, depreciation, interest_on_loan, rejection_pct, twisting_surcharge_pct,
        designing_cost, surcharge_per_extra_pic,
        express_direct_conversion_cost, express_slow_production_surcharge_cost,
        express_freight, express_depreciation, express_surcharge_per_extra_pic,
        composition, notes, source, customer_name,
        artist_id, designer_id, weave_technician_id, colourway_id, fabric_type_id,
        version, parent_costing_id, is_latest
      ) VALUES (
        @design_code, @design_name, @costing_weight_per_meter, @fabric_weight_per_meter,
        @width_cms, @final_ppc, @horizontal_repeat, @vertical_repeat,
        @direct_conversion_cost, @slow_production_surcharge_pics, @slow_production_surcharge_cost,
        @freight, @depreciation, @interest_on_loan, @rejection_pct, @twisting_surcharge_pct,
        @designing_cost, @surcharge_per_extra_pic,
        @express_direct_conversion_cost, @express_slow_production_surcharge_cost,
        @express_freight, @express_depreciation, @express_surcharge_per_extra_pic,
        @composition, @notes, @source, @customer_name,
        @artist_id, @designer_id, @weave_technician_id, @colourway_id, @fabric_type_id,
        @version, @parent_costing_id, 1
      )
    `);
    const result = stmt.run({ ...rest, version: newVersion, parent_costing_id: rootId });
    const newId = result.lastInsertRowid;

    // Insert yarn lines with FRESH snapshots from current master
    const yarnStmt = db.prepare(`
      INSERT INTO fabric_yarn_lines (fabric_costing_id, yarn_id, gms_per_meter, weight_to_issue_for_dyeing, warp_or_weft, sort_order, price_per_kg_snapshot, dyeing_cost_snapshot)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    (yarn_lines || []).forEach((line, i) => {
      const masterYarn = line.yarn_id ? db.prepare(`SELECT cost_per_kg, dyeing_cost FROM yarns WHERE id = ?`).get(line.yarn_id) : null;
      yarnStmt.run(newId, line.yarn_id, line.gms_per_meter || 0, line.weight_to_issue_for_dyeing || 0, line.warp_or_weft, i,
        masterYarn?.cost_per_kg ?? null, masterYarn?.dyeing_cost ?? null);
    });

    // Insert finishing lines with FRESH snapshots
    const finStmt = db.prepare(`
      INSERT INTO fabric_finishing_lines (fabric_costing_id, finishing_process_id, cost_override, sort_order, cost_snapshot)
      VALUES (?, ?, ?, ?, ?)
    `);
    (finishing_lines || []).forEach((line, i) => {
      const masterFin = line.finishing_process_id ? db.prepare(`SELECT cost FROM finishing_processes WHERE id = ?`).get(line.finishing_process_id) : null;
      finStmt.run(newId, line.finishing_process_id, line.cost_override ?? null, i, masterFin?.cost ?? null);
    });

    return newId;
  });

  return getById(doUpdate());
};

const getStalePriceCostings = () => {
  const db = getDb();
  // Returns latest-version costings where any yarn line snapshot differs from current master price
  return db.prepare(`
    SELECT DISTINCT fc.id, fc.design_code
    FROM fabric_costings fc
    JOIN fabric_yarn_lines fyl ON fyl.fabric_costing_id = fc.id
    JOIN yarns y ON y.id = fyl.yarn_id
    WHERE COALESCE(fc.is_latest, 1) = 1
      AND fyl.price_per_kg_snapshot IS NOT NULL
      AND ABS(fyl.price_per_kg_snapshot - y.cost_per_kg) > 0.01
    ORDER BY fc.design_code
  `).all();
};

const findByDesignCode = (code) => {
  const db = getDb();
  // Only match V1 costings — versions > 1 are allowed to share the same design_code
  return db.prepare(`SELECT id, design_code FROM fabric_costings WHERE design_code = ? AND COALESCE(version, 1) = 1`).get(code);
};

const findByDesignName = (name, excludeId = null) => {
  const db = getDb();
  if (excludeId) {
    return db.prepare(`SELECT id FROM fabric_costings WHERE LOWER(design_name) = LOWER(?) AND id != ?`).get(name, excludeId);
  }
  return db.prepare(`SELECT id FROM fabric_costings WHERE LOWER(design_name) = LOWER(?)`).get(name);
};

module.exports = { getAll, getById, create, update, remove, duplicate, findByDesignCode, findByDesignName, syncFromStructure, updatePrices, getVersionHistory, getStalePriceCostings };
