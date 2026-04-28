const { getDb } = require('./database');
const path = require('path');
const fs = require('fs');

const imagesDir = path.join(__dirname, '../../data/images');

// ── Fetch helpers ────────────────────────────────────────────────────────────

const getForFabricStructure = (structureId) => {
  const db = getDb();
  return db.prepare(`
    SELECT * FROM design_images
    WHERE fabric_structure_id = ?
    ORDER BY sort_order ASC, created_at ASC
  `).all(structureId);
};

const getByTempKey = (tempKey) => {
  const db = getDb();
  return db.prepare(`
    SELECT * FROM design_images
    WHERE temp_key = ?
    ORDER BY sort_order ASC, created_at ASC
  `).all(tempKey);
};

const getForFabricCosting = (costingId) => {
  const db = getDb();
  const structure = db.prepare(
    `SELECT id FROM fabric_structures WHERE fabric_costing_id = ? LIMIT 1`
  ).get(costingId);
  if (!structure) return [];
  return getForFabricStructure(structure.id);
};

const getForVelvetStructure = (velvetStructureId) => {
  const db = getDb();
  return db.prepare(`
    SELECT * FROM design_images
    WHERE velvet_structure_id = ?
    ORDER BY sort_order ASC, created_at ASC
  `).all(velvetStructureId);
};

const getForVelvetCosting = (velvetCostingId) => {
  const db = getDb();
  const vc = db.prepare(
    `SELECT velvet_structure_id, fabric_structure_id FROM velvet_costings WHERE id = ?`
  ).get(velvetCostingId);
  if (!vc) return [];

  // Images from linked velvet structure
  if (vc.velvet_structure_id) {
    const structureImgs = db.prepare(`
      SELECT *, 1 AS from_structure FROM design_images
      WHERE velvet_structure_id = ?
      ORDER BY sort_order ASC, created_at ASC
    `).all(vc.velvet_structure_id);
    return structureImgs;
  }

  // Images from linked fabric structure (velvet type, linked via StructureForm)
  if (vc.fabric_structure_id) {
    const structureImgs = db.prepare(`
      SELECT *, 1 AS from_structure FROM design_images
      WHERE fabric_structure_id = ?
      ORDER BY sort_order ASC, created_at ASC
    `).all(vc.fabric_structure_id);
    return structureImgs;
  }

  return [];
};

// ── Write helpers ────────────────────────────────────────────────────────────

const create = (data) => {
  // data: { filename, original_name, caption?, sort_order?, temp_key?, fabric_structure_id?, velvet_structure_id?, entity_type?, entity_id? }
  const db = getDb();

  // Compute sort_order: max within same entity + 1
  let maxOrder = { m: -1 };
  if (data.temp_key) {
    maxOrder = db.prepare(`SELECT COALESCE(MAX(sort_order), -1) AS m FROM design_images WHERE temp_key = ?`).get(data.temp_key);
  } else if (data.fabric_structure_id) {
    maxOrder = db.prepare(`SELECT COALESCE(MAX(sort_order), -1) AS m FROM design_images WHERE fabric_structure_id = ?`).get(data.fabric_structure_id);
  } else if (data.velvet_structure_id) {
    maxOrder = db.prepare(`SELECT COALESCE(MAX(sort_order), -1) AS m FROM design_images WHERE velvet_structure_id = ?`).get(data.velvet_structure_id);
  } else if (data.entity_type && data.entity_id) {
    maxOrder = db.prepare(`SELECT COALESCE(MAX(sort_order), -1) AS m FROM design_images WHERE entity_type = ? AND entity_id = ?`).get(data.entity_type, data.entity_id);
  }
  const sortOrder = (maxOrder?.m ?? -1) + 1;

  const result = db.prepare(`
    INSERT INTO design_images
      (entity_type, entity_id, fabric_structure_id, velvet_structure_id, temp_key, filename, original_name, caption, sort_order)
    VALUES
      (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    data.entity_type ?? '',
    data.entity_id ?? 0,
    data.fabric_structure_id ?? null,
    data.velvet_structure_id ?? null,
    data.temp_key ?? null,
    data.filename,
    data.original_name ?? '',
    data.caption ?? '',
    sortOrder,
  );

  return db.prepare(`SELECT * FROM design_images WHERE id = ?`).get(result.lastInsertRowid);
};

const linkTemp = (tempKey, fabricStructureId) => {
  const db = getDb();
  const images = db.prepare(`SELECT * FROM design_images WHERE temp_key = ?`).all(tempKey);
  if (!images.length) return;

  const destDir = path.join(imagesDir, String(fabricStructureId));
  if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });

  images.forEach(img => {
    const oldAbsPath = path.join(imagesDir, img.filename);
    const basename = path.basename(img.filename);
    const newRelPath = `${fabricStructureId}/${basename}`;
    const newAbsPath = path.join(imagesDir, newRelPath);

    try {
      if (fs.existsSync(oldAbsPath)) fs.renameSync(oldAbsPath, newAbsPath);
    } catch (_) {}

    db.prepare(`
      UPDATE design_images
      SET fabric_structure_id = ?, entity_type = 'fabric_structure', entity_id = ?,
          temp_key = NULL, filename = ?
      WHERE id = ?
    `).run(fabricStructureId, fabricStructureId, newRelPath, img.id);
  });

  // Remove now-empty temp directory
  try {
    const tempDir = path.join(imagesDir, 'temp', tempKey);
    if (fs.existsSync(tempDir)) fs.rmdirSync(tempDir, { recursive: true });
  } catch (_) {}
};

const updateCaption = (id, caption) => {
  const db = getDb();
  db.prepare(`UPDATE design_images SET caption = ? WHERE id = ?`).run(caption, id);
  return db.prepare(`SELECT * FROM design_images WHERE id = ?`).get(id);
};

const remove = (id) => {
  const db = getDb();
  const img = db.prepare(`SELECT * FROM design_images WHERE id = ?`).get(id);
  if (!img) return;
  db.prepare(`DELETE FROM design_images WHERE id = ?`).run(id);
  try {
    const filepath = path.join(imagesDir, img.filename);
    if (fs.existsSync(filepath)) fs.unlinkSync(filepath);
  } catch (_) {}
};

module.exports = {
  getForFabricStructure, getByTempKey, getForFabricCosting,
  getForVelvetStructure, getForVelvetCosting,
  create, linkTemp, updateCaption, remove,
};
