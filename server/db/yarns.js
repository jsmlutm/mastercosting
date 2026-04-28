const { getDb } = require('./database');

const saveComposition = (db, yarnId, composition = []) => {
  db.prepare(`DELETE FROM yarn_compositions WHERE yarn_id = ?`).run(yarnId);
  const stmt = db.prepare(`INSERT INTO yarn_compositions (yarn_id, fibre_type, percentage, sort_order) VALUES (?, ?, ?, ?)`);
  composition.forEach((c, i) => stmt.run(yarnId, c.fibre_type, c.percentage, i));
};

const attachComposition = (db, yarns) => {
  if (!yarns.length) return yarns;
  const allComps = db.prepare(`SELECT * FROM yarn_compositions ORDER BY yarn_id, sort_order`).all();
  const byId = {};
  allComps.forEach(c => {
    if (!byId[c.yarn_id]) byId[c.yarn_id] = [];
    byId[c.yarn_id].push({ fibre_type: c.fibre_type, percentage: c.percentage });
  });
  return yarns.map(y => ({ ...y, composition: byId[y.id] || [] }));
};

const getAll = (search = '') => {
  const db = getDb();
  const yarns = search
    ? db.prepare(`SELECT * FROM yarns WHERE sap_code LIKE ? OR yarn_name LIKE ? ORDER BY sap_code`).all(`%${search}%`, `%${search}%`)
    : db.prepare(`SELECT * FROM yarns ORDER BY sap_code`).all();
  return attachComposition(db, yarns);
};

const getById = (id) => {
  const db = getDb();
  const yarn = db.prepare(`SELECT * FROM yarns WHERE id = ?`).get(id);
  if (!yarn) return null;
  const composition = db.prepare(`SELECT fibre_type, percentage FROM yarn_compositions WHERE yarn_id = ? ORDER BY sort_order`).all(id);
  return { ...yarn, composition };
};

const create = (data) => {
  const db = getDb();
  const { composition = [], ...yarnData } = data;
  const doCreate = db.transaction(() => {
    const result = db.prepare(`
      INSERT INTO yarns (sap_code, yarn_name, finishing_process, finishing_cost, cost_per_kg, dyeing_cost, variation_buffer_pct, vendor_name, remarks)
      VALUES (@sap_code, @yarn_name, @finishing_process, @finishing_cost, @cost_per_kg, @dyeing_cost, @variation_buffer_pct, @vendor_name, @remarks)
    `).run(yarnData);
    saveComposition(db, result.lastInsertRowid, composition);
    return result.lastInsertRowid;
  });
  return getById(doCreate());
};

const update = (id, data) => {
  const db = getDb();
  const { composition = [], ...yarnData } = data;
  const doUpdate = db.transaction(() => {
    db.prepare(`
      UPDATE yarns SET
        sap_code = @sap_code,
        yarn_name = @yarn_name,
        finishing_process = @finishing_process,
        finishing_cost = @finishing_cost,
        cost_per_kg = @cost_per_kg,
        dyeing_cost = @dyeing_cost,
        variation_buffer_pct = @variation_buffer_pct,
        vendor_name = @vendor_name,
        remarks = @remarks,
        updated_at = datetime('now')
      WHERE id = @id
    `).run({ ...yarnData, id });
    saveComposition(db, id, composition);
  });
  doUpdate();
  return getById(id);
};

const remove = (id) => {
  const db = getDb();
  return db.prepare(`DELETE FROM yarns WHERE id = ?`).run(id);
};

const upsertBySapCode = (data) => {
  const db = getDb();
  const { composition = [], ...yarnData } = data;
  const doUpsert = db.transaction(() => {
    db.prepare(`
      INSERT INTO yarns (sap_code, yarn_name, finishing_process, finishing_cost, cost_per_kg, dyeing_cost, variation_buffer_pct, vendor_name, remarks)
      VALUES (@sap_code, @yarn_name, @finishing_process, @finishing_cost, @cost_per_kg, @dyeing_cost, @variation_buffer_pct, @vendor_name, @remarks)
      ON CONFLICT(sap_code) DO UPDATE SET
        yarn_name = CASE WHEN excluded.yarn_name IS NOT NULL AND excluded.yarn_name != '' THEN excluded.yarn_name ELSE yarn_name END,
        finishing_process = CASE WHEN excluded.finishing_process IS NOT NULL AND excluded.finishing_process != '' THEN excluded.finishing_process ELSE finishing_process END,
        finishing_cost = CASE WHEN excluded.finishing_cost IS NOT NULL AND excluded.finishing_cost != 0 THEN excluded.finishing_cost ELSE finishing_cost END,
        cost_per_kg = CASE WHEN excluded.cost_per_kg IS NOT NULL AND excluded.cost_per_kg != 0 THEN excluded.cost_per_kg ELSE cost_per_kg END,
        dyeing_cost = CASE WHEN excluded.dyeing_cost IS NOT NULL AND excluded.dyeing_cost != 0 THEN excluded.dyeing_cost ELSE dyeing_cost END,
        variation_buffer_pct = CASE WHEN excluded.variation_buffer_pct IS NOT NULL AND excluded.variation_buffer_pct != 0 THEN excluded.variation_buffer_pct ELSE variation_buffer_pct END,
        vendor_name = CASE WHEN excluded.vendor_name IS NOT NULL AND excluded.vendor_name != '' THEN excluded.vendor_name ELSE vendor_name END,
        remarks = CASE WHEN excluded.remarks IS NOT NULL AND excluded.remarks != '' THEN excluded.remarks ELSE remarks END,
        updated_at = datetime('now')
    `).run(yarnData);
    if (composition.length > 0) {
      const yarn = db.prepare(`SELECT id FROM yarns WHERE sap_code = ?`).get(yarnData.sap_code);
      if (yarn) saveComposition(db, yarn.id, composition);
    }
  });
  doUpsert();
};

module.exports = { getAll, getById, create, update, remove, upsertBySapCode };
