const { getDb } = require('./database');

const getAll = () => {
  const db = getDb();
  return db.prepare(`SELECT * FROM personnel ORDER BY role, name`).all();
};

const getByRole = (role) => {
  const db = getDb();
  return db.prepare(`SELECT * FROM personnel WHERE role = ? ORDER BY name`).all(role);
};

const create = (data) => {
  const db = getDb();
  const result = db.prepare(`INSERT INTO personnel (name, role) VALUES (@name, @role)`).run(data);
  return db.prepare(`SELECT * FROM personnel WHERE id = ?`).get(result.lastInsertRowid);
};

const update = (id, data) => {
  const db = getDb();
  db.prepare(`UPDATE personnel SET name = @name, role = @role WHERE id = @id`).run({ ...data, id });
  return db.prepare(`SELECT * FROM personnel WHERE id = ?`).get(id);
};

const remove = (id) => {
  const db = getDb();
  return db.prepare(`DELETE FROM personnel WHERE id = ?`).run(id);
};

module.exports = { getAll, getByRole, create, update, remove };
