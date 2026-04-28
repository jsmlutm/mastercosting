const { getDb } = require('./database');

const getAll = (search = '') => {
  const db = getDb();
  if (search) {
    return db.prepare(
      `SELECT * FROM finishing_processes WHERE process_name LIKE ? ORDER BY process_name`
    ).all(`%${search}%`);
  }
  return db.prepare(`SELECT * FROM finishing_processes ORDER BY process_name`).all();
};

const getById = (id) => {
  const db = getDb();
  return db.prepare(`SELECT * FROM finishing_processes WHERE id = ?`).get(id);
};

const create = (data) => {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO finishing_processes (process_name, cost, vendor_name, vendor_code, remarks)
    VALUES (@process_name, @cost, @vendor_name, @vendor_code, @remarks)
  `);
  const result = stmt.run(data);
  return getById(result.lastInsertRowid);
};

const update = (id, data) => {
  const db = getDb();
  const stmt = db.prepare(`
    UPDATE finishing_processes SET
      process_name = @process_name,
      cost = @cost,
      vendor_name = @vendor_name,
      vendor_code = @vendor_code,
      remarks = @remarks,
      updated_at = datetime('now')
    WHERE id = @id
  `);
  stmt.run({ ...data, id });
  return getById(id);
};

const remove = (id) => {
  const db = getDb();
  return db.prepare(`DELETE FROM finishing_processes WHERE id = ?`).run(id);
};

const insertMany = (rows) => {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO finishing_processes (process_name, cost, vendor_name, vendor_code, remarks)
    VALUES (@process_name, @cost, @vendor_name, @vendor_code, @remarks)
    ON CONFLICT(process_name, cost) DO NOTHING
  `);
  const insertAll = db.transaction((items) => {
    for (const item of items) stmt.run(item);
  });
  insertAll(rows);
};

// Upsert by process_name: inserts if new, selectively updates non-blank fields if existing.
// Returns { action: 'created'|'updated', fieldsChanged: number }
const upsertByName = (data) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM finishing_processes WHERE process_name = ?').get(data.process_name);

  if (!existing) {
    db.prepare(`
      INSERT INTO finishing_processes (process_name, cost, vendor_name, vendor_code, remarks)
      VALUES (@process_name, @cost, @vendor_name, @vendor_code, @remarks)
    `).run(data);
    return { action: 'created', fieldsChanged: 0 };
  }

  // Count fields that will actually change (non-blank new value that differs from existing)
  let fieldsChanged = 0;
  if (data.cost != null && data.cost !== 0 && data.cost !== existing.cost) fieldsChanged++;
  if (data.vendor_name && data.vendor_name !== existing.vendor_name) fieldsChanged++;
  if (data.vendor_code && data.vendor_code !== existing.vendor_code) fieldsChanged++;
  if (data.remarks && data.remarks !== existing.remarks) fieldsChanged++;

  db.prepare(`
    UPDATE finishing_processes SET
      cost         = CASE WHEN @cost IS NOT NULL AND @cost != 0 THEN @cost ELSE cost END,
      vendor_name  = CASE WHEN @vendor_name IS NOT NULL AND @vendor_name != '' THEN @vendor_name ELSE vendor_name END,
      vendor_code  = CASE WHEN @vendor_code IS NOT NULL AND @vendor_code != '' THEN @vendor_code ELSE vendor_code END,
      remarks      = CASE WHEN @remarks IS NOT NULL AND @remarks != '' THEN @remarks ELSE remarks END,
      updated_at   = datetime('now')
    WHERE process_name = @process_name
  `).run(data);

  return { action: 'updated', fieldsChanged };
};

module.exports = { getAll, getById, create, update, remove, insertMany, upsertByName };
