const { getDb } = require('./database');

const getAll = () => {
  const db = getDb();
  return db.prepare(`
    SELECT fs.id, fs.jsml_code, fs.design_name, fs.reference, fs.done_by, fs.date,
           fs.fabric_wt_per_mtr, fs.costing_wt_per_mtr, fs.composition_json,
           CASE WHEN fc.id IS NOT NULL THEN fs.fabric_costing_id ELSE NULL END AS fabric_costing_id,
           (CASE WHEN fs.fabric_type = 'velvet' THEN (
             SELECT vc.id FROM velvet_costings vc
             WHERE (vc.fabric_structure_id = fs.id OR vc.jvel_code = fs.jsml_code)
             AND COALESCE(vc.is_latest, 1) = 1
             ORDER BY vc.created_at DESC LIMIT 1
           ) ELSE NULL END) AS velvet_costing_id,
           fs.fabric_type, fs.created_at,
           ft.name AS fabric_type_name
    FROM fabric_structures fs
    LEFT JOIN fabric_types ft ON ft.id = fs.fabric_type_id
    LEFT JOIN fabric_costings fc ON fc.id = fs.fabric_costing_id
    ORDER BY fs.created_at DESC
  `).all();
};

const getById = (id) => {
  const db = getDb();
  const structure = db.prepare(`SELECT * FROM fabric_structures WHERE id = ?`).get(id);
  if (!structure) return null;
  const warpYarns = db.prepare(`
    SELECT fswy.*, y.yarn_name, y.sap_code, y.cost_per_kg FROM fabric_structure_warp_yarns fswy
    LEFT JOIN yarns y ON y.id = fswy.yarn_id
    WHERE fswy.fabric_structure_id = ? ORDER BY fswy.sort_order
  `).all(id);
  const weftYarns = db.prepare(`
    SELECT fswy.*, CAST(COALESCE(fswy.cramming, 0) AS INTEGER) AS cramming, y.yarn_name, y.sap_code, y.cost_per_kg
    FROM fabric_structure_weft_yarns fswy
    LEFT JOIN yarns y ON y.id = fswy.yarn_id
    WHERE fswy.fabric_structure_id = ? ORDER BY fswy.sort_order
  `).all(id);
  const finishingLines = db.prepare(`
    SELECT ffl.*, fp.process_name, fp.cost AS base_cost FROM fabric_structure_finishing_lines ffl
    JOIN finishing_processes fp ON fp.id = ffl.finishing_process_id
    WHERE ffl.fabric_structure_id = ? ORDER BY ffl.sort_order
  `).all(id);
  console.log('[BE GETBYID]', id, 'weft cramming returning:', weftYarns.map(y => ({ quality: y.quality, cramming: y.cramming })));
  return { ...structure, warp_yarns: warpYarns, weft_yarns: weftYarns, finishing_lines: finishingLines };
};

const create = (data) => {
  const db = getDb();
  const { warp_yarns = [], weft_yarns = [], finishing_lines = [], ...s } = data;
  console.log('[BE CREATE] weft_yarns cramming received:', weft_yarns.map(y => ({ quality: y.quality, cramming: y.cramming })));
  const insertAll = db.transaction(() => {
    const result = db.prepare(`
      INSERT INTO fabric_structures (
        jsml_code, design_name, reference, done_by, date, remarks, finish_given,
        fabric_width_cms, finished_width_cms, horizontal_repeat_cms, vertical_repeat_cms,
        epi, warp_wastage_pct, woven_ppc, final_ppc, weft_wastage_cms,
        size_width, size_height, calculated_height_cms, actual_height_cms, crimp_pct,
        fabric_wt_per_mtr, costing_wt_per_mtr, composition_json,
        fabric_type, picks, phy_wt, pile_yarn_wastage_gms, customer_name
      ) VALUES (
        @jsml_code, @design_name, @reference, @done_by, @date, @remarks, @finish_given,
        @fabric_width_cms, @finished_width_cms, @horizontal_repeat_cms, @vertical_repeat_cms,
        @epi, @warp_wastage_pct, @woven_ppc, @final_ppc, @weft_wastage_cms,
        @size_width, @size_height, @calculated_height_cms, @actual_height_cms, @crimp_pct,
        @fabric_wt_per_mtr, @costing_wt_per_mtr, @composition_json,
        @fabric_type, @picks, @phy_wt, @pile_yarn_wastage_gms, @customer_name
      )
    `).run(s);
    const sid = result.lastInsertRowid;
    // Personnel fields added via ALTER TABLE — written separately with positional params
    // to avoid sql.js named-param binding issues with migrated columns.
    db.prepare(`UPDATE fabric_structures SET artist_id = ?, designer_id = ?, weave_technician_id = ?, colourway_id = ?, fabric_type_id = ?, reed = ?, ends_per_dent = ?, avg_ppc = ? WHERE id = ?`)
      .run(s.artist_id ?? null, s.designer_id ?? null, s.weave_technician_id ?? null, s.colourway_id ?? null, s.fabric_type_id ?? null, s.reed ?? null, s.ends_per_dent ?? null, s.avg_ppc ?? null, sid);
    const warpStmt = db.prepare(`INSERT INTO fabric_structure_warp_yarns (fabric_structure_id, sort_order, yarn_id, quality, denier, total_ends, fabric_weight_gms, costing_weight_gms, yarn_type, costing_weight_override) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    warp_yarns.forEach((y, i) => warpStmt.run(sid, i, y.yarn_id ?? null, y.quality, y.denier, y.total_ends, y.fabric_weight_gms, y.costing_weight_gms, y.yarn_type ?? 'ground', y.costing_weight_override ?? null));
    const weftStmt = db.prepare(`INSERT INTO fabric_structure_weft_yarns (fabric_structure_id, sort_order, yarn_id, quality, denier, ppc_per_col, total_picks, fabric_weight_gms, costing_weight_gms, cramming) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    weft_yarns.forEach((y, i) => weftStmt.run(sid, i, y.yarn_id ?? null, y.quality, y.denier, y.ppc_per_col, y.total_picks, y.fabric_weight_gms, y.costing_weight_gms, y.cramming ? 1 : 0));
    const finStmt = db.prepare(`INSERT INTO fabric_structure_finishing_lines (fabric_structure_id, finishing_process_id, cost_override, sort_order) VALUES (?, ?, ?, ?)`);
    finishing_lines.forEach((f, i) => finStmt.run(sid, f.finishing_process_id, f.cost_override ?? null, i));
    return sid;
  });
  return getById(insertAll());
};

const update = (id, data) => {
  const db = getDb();
  const { warp_yarns = [], weft_yarns = [], finishing_lines = [], ...s } = data;
  console.log('[BE UPDATE] weft_yarns cramming received:', weft_yarns.map(y => ({ quality: y.quality, cramming: y.cramming })));
  const updateAll = db.transaction(() => {
    db.prepare(`
      UPDATE fabric_structures SET
        jsml_code=@jsml_code, design_name=@design_name, reference=@reference,
        done_by=@done_by, date=@date, remarks=@remarks, finish_given=@finish_given,
        fabric_width_cms=@fabric_width_cms, finished_width_cms=@finished_width_cms,
        horizontal_repeat_cms=@horizontal_repeat_cms, vertical_repeat_cms=@vertical_repeat_cms,
        epi=@epi, warp_wastage_pct=@warp_wastage_pct, woven_ppc=@woven_ppc,
        final_ppc=@final_ppc, weft_wastage_cms=@weft_wastage_cms,
        size_width=@size_width, size_height=@size_height,
        calculated_height_cms=@calculated_height_cms, actual_height_cms=@actual_height_cms,
        crimp_pct=@crimp_pct, fabric_wt_per_mtr=@fabric_wt_per_mtr,
        costing_wt_per_mtr=@costing_wt_per_mtr, composition_json=@composition_json,
        fabric_type=@fabric_type, picks=@picks, phy_wt=@phy_wt, pile_yarn_wastage_gms=@pile_yarn_wastage_gms,
        customer_name=@customer_name,
        updated_at=datetime('now')
      WHERE id=@id
    `).run({ ...s, id });
    // Personnel fields written separately with positional params (reliable for ALTER TABLE columns in sql.js)
    db.prepare(`UPDATE fabric_structures SET artist_id = ?, designer_id = ?, weave_technician_id = ?, colourway_id = ?, fabric_type_id = ?, reed = ?, ends_per_dent = ?, avg_ppc = ? WHERE id = ?`)
      .run(s.artist_id ?? null, s.designer_id ?? null, s.weave_technician_id ?? null, s.colourway_id ?? null, s.fabric_type_id ?? null, s.reed ?? null, s.ends_per_dent ?? null, s.avg_ppc ?? null, parseInt(id));
    db.prepare(`DELETE FROM fabric_structure_warp_yarns WHERE fabric_structure_id = ?`).run(id);
    db.prepare(`DELETE FROM fabric_structure_weft_yarns WHERE fabric_structure_id = ?`).run(id);
    db.prepare(`DELETE FROM fabric_structure_finishing_lines WHERE fabric_structure_id = ?`).run(id);
    const warpStmt = db.prepare(`INSERT INTO fabric_structure_warp_yarns (fabric_structure_id, sort_order, yarn_id, quality, denier, total_ends, fabric_weight_gms, costing_weight_gms, yarn_type, costing_weight_override) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    warp_yarns.forEach((y, i) => warpStmt.run(id, i, y.yarn_id ?? null, y.quality, y.denier, y.total_ends, y.fabric_weight_gms, y.costing_weight_gms, y.yarn_type ?? 'ground', y.costing_weight_override ?? null));
    const weftStmt = db.prepare(`INSERT INTO fabric_structure_weft_yarns (fabric_structure_id, sort_order, yarn_id, quality, denier, ppc_per_col, total_picks, fabric_weight_gms, costing_weight_gms, cramming) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    weft_yarns.forEach((y, i) => weftStmt.run(id, i, y.yarn_id ?? null, y.quality, y.denier, y.ppc_per_col, y.total_picks, y.fabric_weight_gms, y.costing_weight_gms, y.cramming ? 1 : 0));
    const finStmt = db.prepare(`INSERT INTO fabric_structure_finishing_lines (fabric_structure_id, finishing_process_id, cost_override, sort_order) VALUES (?, ?, ?, ?)`);
    finishing_lines.forEach((f, i) => finStmt.run(id, f.finishing_process_id, f.cost_override ?? null, i));
  });
  updateAll();
  return getById(id);
};

const remove = (id) => {
  const db = getDb();
  db.prepare(`DELETE FROM fabric_structures WHERE id = ?`).run(id);
};

const linkCosting = (id, costingId) => {
  const db = getDb();
  db.prepare(`UPDATE fabric_structures SET fabric_costing_id = ? WHERE id = ?`).run(costingId, id);
};

const linkVelvetCosting = (id, velvetCostingId) => {
  const db = getDb();
  db.prepare(`UPDATE fabric_structures SET velvet_costing_id = ? WHERE id = ?`).run(velvetCostingId, id);
};

const findByDesignName = (name, excludeId = null) => {
  const db = getDb();
  if (excludeId) {
    return db.prepare(`SELECT id FROM fabric_structures WHERE LOWER(design_name) = LOWER(?) AND id != ?`).get(name, excludeId);
  }
  return db.prepare(`SELECT id FROM fabric_structures WHERE LOWER(design_name) = LOWER(?)`).get(name);
};

module.exports = { getAll, getById, create, update, remove, linkCosting, linkVelvetCosting, findByDesignName };
