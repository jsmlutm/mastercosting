const { getDb } = require('./database');

const getAll = (mode = 'latest') => {
  // mode='latest': one row per design (is_latest only), with version_count badge
  // mode='multi':  only designs with 2+ versions, all versions included
  const db = getDb();
  const whereClause = mode === 'multi'
    ? `WHERE vc.jvel_code IN (SELECT jvel_code FROM velvet_costings GROUP BY jvel_code HAVING COUNT(*) > 1)`
    : `WHERE COALESCE(vc.is_latest, 1) = 1`;
  const orderClause = mode === 'multi'
    ? `ORDER BY vc.jvel_code ASC, COALESCE(vc.version, 1) ASC`
    : `ORDER BY vc.created_at DESC`;
  return db.prepare(`
    SELECT id, jvel_code, jsml_ref, width_cms, date, notes,
           weight_kora_kg, weight_incl_dye_kg, picks_per_cm,
           raw_material_cost, freight_calculated, total_cost_cif, total_cost_fob,
           velvet_structure_id, source, created_at,
           COALESCE(version, 1) AS version, parent_costing_id, COALESCE(is_latest, 1) AS is_latest,
           (SELECT COUNT(*) FROM velvet_costings vc2 WHERE vc2.jvel_code = vc.jvel_code) AS version_count
    FROM velvet_costings vc
    ${whereClause}
    ${orderClause}
  `).all();
};

const getById = (id) => {
  const db = getDb();
  const costing = db.prepare(`SELECT * FROM velvet_costings WHERE id = ?`).get(id);
  if (!costing) return null;
  const yarnLines = db.prepare(`
    SELECT vcyl.*, y.yarn_name AS master_yarn_name, y.sap_code AS yarn_sap_code,
           y.cost_per_kg AS master_price_per_kg,
           COALESCE(vcyl.price_per_kg_snapshot, y.cost_per_kg) AS price_per_kg,
           COALESCE(vcyl.dyeing_cost_snapshot, COALESCE(y.dyeing_cost, 0)) AS dyeing_cost
    FROM velvet_costing_yarn_lines vcyl
    LEFT JOIN yarns y ON y.id = vcyl.yarn_id
    WHERE vcyl.velvet_costing_id = ?
    ORDER BY vcyl.sort_order
  `).all(id);
  const finishingLines = db.prepare(`
    SELECT vcfl.*, fp.process_name, fp.cost AS base_cost,
           COALESCE(vcfl.cost_snapshot, COALESCE(vcfl.cost_override, fp.cost)) AS effective_cost
    FROM velvet_costing_finishing_lines vcfl
    JOIN finishing_processes fp ON fp.id = vcfl.finishing_process_id
    WHERE vcfl.velvet_costing_id = ?
    ORDER BY vcfl.sort_order
  `).all(id);
  return { ...costing, yarn_lines: yarnLines, finishing_lines: finishingLines };
};

const _insertYarnLines = (db, costingId, yarn_lines) => {
  const lineStmt = db.prepare(`
    INSERT INTO velvet_costing_yarn_lines
      (velvet_costing_id, sort_order, yarn_type, yarn_name, yarn_id, weight_kora, wastage, weight_incl_dye, price_per_kg, cost_per_mtr, price_per_kg_snapshot, dyeing_cost_snapshot)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  yarn_lines.forEach((l, i) => {
    const masterYarn = l.yarn_id ? db.prepare(`SELECT cost_per_kg, dyeing_cost FROM yarns WHERE id = ?`).get(l.yarn_id) : null;
    lineStmt.run(costingId, i, l.yarn_type, l.yarn_name ?? '', l.yarn_id ?? null,
      l.weight_kora ?? 0, l.wastage ?? 0, l.weight_incl_dye ?? 0, l.price_per_kg ?? 0, l.cost_per_mtr ?? 0,
      masterYarn?.cost_per_kg ?? l.price_per_kg ?? null,
      masterYarn?.dyeing_cost ?? l.dyeing_cost ?? 0);
  });
};

const _insertFinishingLines = (db, costingId, finishing_lines) => {
  const finStmt = db.prepare(`INSERT INTO velvet_costing_finishing_lines (velvet_costing_id, finishing_process_id, cost_override, sort_order, cost_snapshot) VALUES (?, ?, ?, ?, ?)`);
  finishing_lines.forEach((f, i) => {
    const masterFin = f.finishing_process_id ? db.prepare(`SELECT cost FROM finishing_processes WHERE id = ?`).get(f.finishing_process_id) : null;
    finStmt.run(costingId, f.finishing_process_id, f.cost_override ?? null, i, masterFin?.cost ?? null);
  });
};

const _VELVET_COLS = `jvel_code, jsml_ref, width_cms, date, notes,
  composition, customer_name, fabric_type_id,
  artist_id, designer_id, weave_technician_id, colourway_id,
  horizontal_repeat, vertical_repeat,
  weight_kora_kg, weight_incl_dye_kg, picks_per_cm,
  dyeing_rate, direct_conversion_cost, freight_rate_per_kg,
  interest_on_loan, depreciation,
  twisting_charges, rejection_flat, designing, slow_production, ppc_threshold,
  raw_material_cost, freight_calculated, total_cost_cif, total_cost_fob,
  velvet_structure_id, fabric_structure_id, source`;

const _VELVET_VALS = `@jvel_code, @jsml_ref, @width_cms, @date, @notes,
  @composition, @customer_name, @fabric_type_id,
  @artist_id, @designer_id, @weave_technician_id, @colourway_id,
  @horizontal_repeat, @vertical_repeat,
  @weight_kora_kg, @weight_incl_dye_kg, @picks_per_cm,
  @dyeing_rate, @direct_conversion_cost, @freight_rate_per_kg,
  @interest_on_loan, @depreciation,
  @twisting_charges, @rejection_flat, @designing, @slow_production, @ppc_threshold,
  @raw_material_cost, @freight_calculated, @total_cost_cif, @total_cost_fob,
  @velvet_structure_id, @fabric_structure_id, @source`;

const create = (data) => {
  const db = getDb();
  const { yarn_lines = [], finishing_lines = [], ...c } = data;
  const insertAll = db.transaction(() => {
    const result = db.prepare(`INSERT INTO velvet_costings (${_VELVET_COLS}) VALUES (${_VELVET_VALS})`).run(c);
    const cid = result.lastInsertRowid;
    _insertYarnLines(db, cid, yarn_lines);
    _insertFinishingLines(db, cid, finishing_lines);
    return cid;
  });
  return getById(insertAll());
};

const update = (id, data) => {
  const db = getDb();
  const { yarn_lines = [], finishing_lines = [], ...c } = data;
  const updateAll = db.transaction(() => {
    db.prepare(`
      UPDATE velvet_costings SET
        jvel_code=@jvel_code, jsml_ref=@jsml_ref, width_cms=@width_cms, date=@date, notes=@notes,
        composition=@composition, customer_name=@customer_name, fabric_type_id=@fabric_type_id,
        artist_id=@artist_id, designer_id=@designer_id, weave_technician_id=@weave_technician_id,
        colourway_id=@colourway_id, horizontal_repeat=@horizontal_repeat, vertical_repeat=@vertical_repeat,
        weight_kora_kg=@weight_kora_kg, weight_incl_dye_kg=@weight_incl_dye_kg, picks_per_cm=@picks_per_cm,
        dyeing_rate=@dyeing_rate, direct_conversion_cost=@direct_conversion_cost,
        freight_rate_per_kg=@freight_rate_per_kg, interest_on_loan=@interest_on_loan,
        depreciation=@depreciation,
        twisting_charges=@twisting_charges, rejection_flat=@rejection_flat,
        designing=@designing, slow_production=@slow_production, ppc_threshold=@ppc_threshold,
        raw_material_cost=@raw_material_cost, freight_calculated=@freight_calculated,
        total_cost_cif=@total_cost_cif, total_cost_fob=@total_cost_fob,
        fabric_structure_id=@fabric_structure_id,
        updated_at=datetime('now')
      WHERE id=@id
    `).run({ ...c, id });
    db.prepare(`DELETE FROM velvet_costing_yarn_lines WHERE velvet_costing_id = ?`).run(id);
    _insertYarnLines(db, id, yarn_lines);
    db.prepare(`DELETE FROM velvet_costing_finishing_lines WHERE velvet_costing_id = ?`).run(id);
    _insertFinishingLines(db, id, finishing_lines);
  });
  updateAll();
  return getById(id);
};

const getVersionHistory = (id) => {
  const db = getDb();
  const costing = db.prepare(`SELECT id, version, parent_costing_id FROM velvet_costings WHERE id = ?`).get(id);
  if (!costing) return [];
  const rootId = costing.parent_costing_id ?? costing.id;
  return db.prepare(`
    SELECT id, jvel_code, COALESCE(version, 1) AS version, created_at, updated_at,
           COALESCE(is_latest, 1) AS is_latest,
           total_cost_cif, total_cost_fob
    FROM velvet_costings
    WHERE id = ? OR parent_costing_id = ?
    ORDER BY COALESCE(version, 1) ASC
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
    db.prepare(`UPDATE velvet_costings SET is_latest = 0 WHERE id = ? OR parent_costing_id = ?`).run(rootId, rootId);
    const result = db.prepare(`
      INSERT INTO velvet_costings (${_VELVET_COLS}, version, parent_costing_id, is_latest)
      VALUES (${_VELVET_VALS}, @version, @parent_costing_id, 1)
    `).run({ ...rest, version: newVersion, parent_costing_id: rootId });
    const newId = result.lastInsertRowid;
    _insertYarnLines(db, newId, yarn_lines || []);
    _insertFinishingLines(db, newId, finishing_lines || []);
    return newId;
  });

  return getById(doUpdate());
};

const remove = (id) => {
  const db = getDb();
  db.prepare(`UPDATE fabric_structures SET velvet_costing_id = NULL WHERE velvet_costing_id = ?`).run(id);
  db.prepare(`DELETE FROM velvet_costings WHERE id = ?`).run(id);
};

const duplicate = (id, newCode) => {
  const original = getById(id);
  if (!original) return null;
  const { id: _id, created_at, updated_at, yarn_lines, finishing_lines, version: _v, parent_costing_id: _p, is_latest: _l, ...rest } = original;
  return create({ ...rest, jvel_code: newCode, velvet_structure_id: null, source: 'manual',
    yarn_lines: (yarn_lines || []).map(({ id, velvet_costing_id, master_yarn_name, yarn_sap_code, master_price_per_kg, price_per_kg_snapshot, dyeing_cost_snapshot, ...l }) => l),
    finishing_lines: (finishing_lines || []).map(({ id, velvet_costing_id, process_name, base_cost, effective_cost, cost_snapshot, ...f }) => f),
  });
};

const getStalePriceCostings = () => {
  const db = getDb();
  return db.prepare(`
    SELECT DISTINCT vc.id, vc.jvel_code AS design_code
    FROM velvet_costings vc
    JOIN velvet_costing_yarn_lines vcyl ON vcyl.velvet_costing_id = vc.id
    JOIN yarns y ON y.id = vcyl.yarn_id
    WHERE COALESCE(vc.is_latest, 1) = 1
      AND vcyl.price_per_kg_snapshot IS NOT NULL
      AND ABS(vcyl.price_per_kg_snapshot - y.cost_per_kg) > 0.01
    ORDER BY vc.jvel_code
  `).all();
};

const findByJvelCode = (code, excludeId = null) => {
  const db = getDb();
  // Only match V1 costings — versions > 1 share the same jvel_code
  if (excludeId) {
    return db.prepare(`SELECT id FROM velvet_costings WHERE LOWER(jvel_code) = LOWER(?) AND COALESCE(version, 1) = 1 AND id != ?`).get(code, excludeId);
  }
  return db.prepare(`SELECT id FROM velvet_costings WHERE LOWER(jvel_code) = LOWER(?) AND COALESCE(version, 1) = 1`).get(code);
};

const getLatestByFabricStructureId = (fabricStructureId) => {
  const db = getDb();
  return db.prepare(`
    SELECT id FROM velvet_costings
    WHERE fabric_structure_id = ? AND COALESCE(is_latest, 1) = 1
    ORDER BY created_at DESC LIMIT 1
  `).get(fabricStructureId) || null;
};

module.exports = { getAll, getById, create, update, remove, duplicate, findByJvelCode, updatePrices, getVersionHistory, getStalePriceCostings, getLatestByFabricStructureId };
