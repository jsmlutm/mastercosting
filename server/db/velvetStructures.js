const { getDb } = require('./database');

const getAll = () => {
  const db = getDb();
  return db.prepare(`
    SELECT vs.id, vs.jsml_code, vs.design_name, vs.artist, vs.colorway, vs.date,
           vs.fabric_wt_per_mtr, vs.costing_wt_per_mtr, vs.composition_json,
           vs.fabric_costing_id, vs.created_at,
           (SELECT vc.id FROM velvet_costings vc
            WHERE (vc.velvet_structure_id = vs.id OR vc.jvel_code = vs.jsml_code)
            AND COALESCE(vc.is_latest, 1) = 1
            ORDER BY vc.created_at DESC LIMIT 1) AS velvet_costing_id
    FROM velvet_structures vs
    ORDER BY vs.created_at DESC
  `).all();
};

const getById = (id) => {
  const db = getDb();
  const structure = db.prepare(`SELECT * FROM velvet_structures WHERE id = ?`).get(id);
  if (!structure) return null;
  const warpYarns = db.prepare(`
    SELECT vswy.*,
           COALESCE(y1.sap_code, y2.sap_code) AS sap_code,
           COALESCE(y1.cost_per_kg, y2.cost_per_kg) AS cost_per_kg,
           COALESCE(y1.id, y2.id) AS resolved_yarn_id
    FROM velvet_structure_warp_yarns vswy
    LEFT JOIN yarns y1 ON y1.id = vswy.yarn_id
    LEFT JOIN yarns y2 ON vswy.yarn_id IS NULL
                       AND (LOWER(TRIM(y2.yarn_name)) = LOWER(TRIM(vswy.quality))
                            OR LOWER(TRIM(y2.sap_code)) = LOWER(TRIM(vswy.quality)))
    WHERE vswy.velvet_structure_id = ? ORDER BY vswy.sort_order
  `).all(id);
  const weftYarns = db.prepare(`
    SELECT vswy.*,
           COALESCE(y1.sap_code, y2.sap_code) AS sap_code,
           COALESCE(y1.cost_per_kg, y2.cost_per_kg) AS cost_per_kg,
           COALESCE(y1.id, y2.id) AS resolved_yarn_id
    FROM velvet_structure_weft_yarns vswy
    LEFT JOIN yarns y1 ON y1.id = vswy.yarn_id
    LEFT JOIN yarns y2 ON vswy.yarn_id IS NULL
                       AND (LOWER(TRIM(y2.yarn_name)) = LOWER(TRIM(vswy.quality))
                            OR LOWER(TRIM(y2.sap_code)) = LOWER(TRIM(vswy.quality)))
    WHERE vswy.velvet_structure_id = ? ORDER BY vswy.sort_order
  `).all(id);
  return { ...structure, warp_yarns: warpYarns, weft_yarns: weftYarns };
};

const create = (data) => {
  const db = getDb();
  const { warp_yarns = [], weft_yarns = [], ...s } = data;
  const insertAll = db.transaction(() => {
    const result = db.prepare(`
      INSERT INTO velvet_structures (
        jsml_code, design_name, reference, technical, artist, concept, colorway,
        date, remarks, finish_given,
        fabric_width_cms, finished_width_cms,
        size_width_4rep, size_width_2rep, picks,
        epi, warp_wastage_pct, woven_ppc, final_ppc, avg_ppc,
        weft_wastage_cms, pile_yarn_wastage_gms, phy_wt,
        calculated_height_cms, actual_height_cms, crimp_pct,
        fabric_wt_per_mtr, costing_wt_per_mtr, composition_json,
        fabric_costing_id
      ) VALUES (
        @jsml_code, @design_name, @reference, @technical, @artist, @concept, @colorway,
        @date, @remarks, @finish_given,
        @fabric_width_cms, @finished_width_cms,
        @size_width_4rep, @size_width_2rep, @picks,
        @epi, @warp_wastage_pct, @woven_ppc, @final_ppc, @avg_ppc,
        @weft_wastage_cms, @pile_yarn_wastage_gms, @phy_wt,
        @calculated_height_cms, @actual_height_cms, @crimp_pct,
        @fabric_wt_per_mtr, @costing_wt_per_mtr, @composition_json,
        @fabric_costing_id
      )
    `).run(s);
    const sid = result.lastInsertRowid;
    db.prepare(`UPDATE velvet_structures SET ground_composition_json = ?, pile_composition_json = ? WHERE id = ?`)
      .run(s.ground_composition_json ?? null, s.pile_composition_json ?? null, sid);
    const warpStmt = db.prepare(`
      INSERT INTO velvet_structure_warp_yarns
        (velvet_structure_id, sort_order, yarn_type, quality, yarn_id, denier, total_ends, fabric_weight_gms, costing_weight_gms, costing_weight_override)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    warp_yarns.forEach((y, i) =>
      warpStmt.run(sid, i, y.yarn_type ?? 'ground', y.quality, y.yarn_id ?? null, y.denier, y.total_ends, y.fabric_weight_gms, y.costing_weight_gms, y.costing_weight_override ?? null)
    );
    const weftStmt = db.prepare(`
      INSERT INTO velvet_structure_weft_yarns
        (velvet_structure_id, sort_order, quality, yarn_id, denier, ppc_per_col, total_picks, fabric_weight_gms, costing_weight_gms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    weft_yarns.forEach((y, i) =>
      weftStmt.run(sid, i, y.quality, y.yarn_id ?? null, y.denier, y.ppc_per_col, y.total_picks, y.fabric_weight_gms, y.costing_weight_gms)
    );
    return sid;
  });
  return getById(insertAll());
};

const update = (id, data) => {
  const db = getDb();
  const { warp_yarns = [], weft_yarns = [], ...s } = data;
  const updateAll = db.transaction(() => {
    db.prepare(`
      UPDATE velvet_structures SET
        jsml_code=@jsml_code, design_name=@design_name, reference=@reference,
        technical=@technical, artist=@artist, concept=@concept, colorway=@colorway,
        date=@date, remarks=@remarks, finish_given=@finish_given,
        fabric_width_cms=@fabric_width_cms, finished_width_cms=@finished_width_cms,
        size_width_4rep=@size_width_4rep, size_width_2rep=@size_width_2rep, picks=@picks,
        epi=@epi, warp_wastage_pct=@warp_wastage_pct, woven_ppc=@woven_ppc,
        final_ppc=@final_ppc, avg_ppc=@avg_ppc,
        weft_wastage_cms=@weft_wastage_cms, pile_yarn_wastage_gms=@pile_yarn_wastage_gms,
        phy_wt=@phy_wt, calculated_height_cms=@calculated_height_cms,
        actual_height_cms=@actual_height_cms, crimp_pct=@crimp_pct,
        fabric_wt_per_mtr=@fabric_wt_per_mtr, costing_wt_per_mtr=@costing_wt_per_mtr,
        composition_json=@composition_json,
        updated_at=datetime('now')
      WHERE id=@id
    `).run({ ...s, id });
    db.prepare(`UPDATE velvet_structures SET ground_composition_json = ?, pile_composition_json = ? WHERE id = ?`)
      .run(s.ground_composition_json ?? null, s.pile_composition_json ?? null, parseInt(id));
    db.prepare(`DELETE FROM velvet_structure_warp_yarns WHERE velvet_structure_id = ?`).run(id);
    db.prepare(`DELETE FROM velvet_structure_weft_yarns WHERE velvet_structure_id = ?`).run(id);
    const warpStmt = db.prepare(`
      INSERT INTO velvet_structure_warp_yarns
        (velvet_structure_id, sort_order, yarn_type, quality, yarn_id, denier, total_ends, fabric_weight_gms, costing_weight_gms, costing_weight_override)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    warp_yarns.forEach((y, i) =>
      warpStmt.run(id, i, y.yarn_type ?? 'ground', y.quality, y.yarn_id ?? null, y.denier, y.total_ends, y.fabric_weight_gms, y.costing_weight_gms, y.costing_weight_override ?? null)
    );
    const weftStmt = db.prepare(`
      INSERT INTO velvet_structure_weft_yarns
        (velvet_structure_id, sort_order, quality, yarn_id, denier, ppc_per_col, total_picks, fabric_weight_gms, costing_weight_gms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    weft_yarns.forEach((y, i) =>
      weftStmt.run(id, i, y.quality, y.yarn_id ?? null, y.denier, y.ppc_per_col, y.total_picks, y.fabric_weight_gms, y.costing_weight_gms)
    );
  });
  updateAll();
  return getById(id);
};

const remove = (id) => {
  const db = getDb();
  db.prepare(`DELETE FROM velvet_structures WHERE id = ?`).run(id);
};

const linkCosting = (id, costingId) => {
  const db = getDb();
  db.prepare(`UPDATE velvet_structures SET fabric_costing_id = ? WHERE id = ?`).run(costingId, id);
};

module.exports = { getAll, getById, create, update, remove, linkCosting };
