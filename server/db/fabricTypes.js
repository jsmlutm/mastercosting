const { getDb } = require('./database');

const getAll = () => {
  const db = getDb();
  return db.prepare(`SELECT * FROM fabric_types ORDER BY name`).all();
};

const getById = (id) => {
  const db = getDb();
  return db.prepare(`SELECT * FROM fabric_types WHERE id = ?`).get(id);
};

const create = (data) => {
  const db = getDb();
  const result = db.prepare(
    `INSERT INTO fabric_types (name, express_direct_conversion_cost) VALUES (?, ?)`
  ).run(data.name, data.express_direct_conversion_cost ?? 190);
  return getById(result.lastInsertRowid);
};

const update = (id, data) => {
  const db = getDb();
  db.prepare(
    `UPDATE fabric_types SET name = ?, express_direct_conversion_cost = ? WHERE id = ?`
  ).run(data.name, data.express_direct_conversion_cost ?? 190, id);
  return getById(id);
};

const remove = (id) => {
  const db = getDb();
  return db.prepare(`DELETE FROM fabric_types WHERE id = ?`).run(id);
};

module.exports = { getAll, getById, create, update, remove };
