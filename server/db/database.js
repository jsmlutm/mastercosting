const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, '../../data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const dbPath = path.join(dataDir, 'jsml_costing.db');

let sqljsDb = null;
let inTransaction = false;
let wrapper = null;

function save() {
  const data = sqljsDb.export();
  fs.writeFileSync(dbPath, Buffer.from(data));
}

// Convert better-sqlite3-style params to sql.js format.
// better-sqlite3 accepts: (val), (val1, val2, ...), ({key: val})
// sql.js accepts:         [val, ...] for positional, {'@key': val} for named
function normalizeParams(args) {
  if (args.length === 0) return null;
  if (args.length > 1) return Array.from(args);
  const p = args[0];
  if (p == null) return null;
  if (Array.isArray(p)) return p;
  if (typeof p === 'object') {
    // Named params — add sigil prefix if missing (SQL uses @name style)
    const result = {};
    for (const [k, v] of Object.entries(p)) {
      result[/^[:@$]/.test(k) ? k : '@' + k] = v;
    }
    return result;
  }
  return [p]; // single scalar → positional array
}

// Returns a better-sqlite3-compatible statement object.
// Each call to .all()/.get()/.run() prepares a fresh sql.js statement
// so the wrapper object can be reused across loop iterations.
function createStmtWrapper(sql) {
  return {
    all(...args) {
      const stmt = sqljsDb.prepare(sql);
      const params = normalizeParams(args);
      if (params !== null) stmt.bind(params);
      const rows = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      stmt.free();
      return rows;
    },

    get(...args) {
      const stmt = sqljsDb.prepare(sql);
      const params = normalizeParams(args);
      if (params !== null) stmt.bind(params);
      const row = stmt.step() ? stmt.getAsObject() : undefined;
      stmt.free();
      return row;
    },

    run(...args) {
      const stmt = sqljsDb.prepare(sql);
      const params = normalizeParams(args);
      if (params !== null) stmt.bind(params);
      stmt.step();
      const changes = sqljsDb.getRowsModified();
      const rowidResult = sqljsDb.exec('SELECT last_insert_rowid()');
      const lastInsertRowid = rowidResult.length ? rowidResult[0].values[0][0] : 0;
      stmt.free();
      if (!inTransaction) save();
      return { lastInsertRowid, changes };
    },
  };
}

function createWrapper(SQL) {
  sqljsDb = fs.existsSync(dbPath)
    ? new SQL.Database(fs.readFileSync(dbPath))
    : new SQL.Database();

  return {
    prepare(sql) {
      return createStmtWrapper(sql);
    },

    exec(sql) {
      sqljsDb.exec(sql);
      if (!inTransaction) save();
    },

    pragma(str) {
      sqljsDb.run(`PRAGMA ${str}`);
    },

    transaction(fn) {
      return (...args) => {
        sqljsDb.run('BEGIN');
        inTransaction = true;
        try {
          const result = fn(...args);
          sqljsDb.run('COMMIT');
          inTransaction = false;
          save();
          return result;
        } catch (e) {
          sqljsDb.run('ROLLBACK');
          inTransaction = false;
          throw e;
        }
      };
    },
  };
}

const initPromise = initSqlJs().then((SQL) => {
  wrapper = createWrapper(SQL);
  wrapper.pragma('foreign_keys = ON');

  // Initialize schema
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  wrapper.exec(schema);

  // Migrations for existing databases
  try { wrapper.exec(`ALTER TABLE fabric_costings ADD COLUMN composition TEXT`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_costings ADD COLUMN source TEXT DEFAULT 'manual'`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_costings ADD COLUMN customer_name TEXT`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE yarns ADD COLUMN vendor_name TEXT`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE finishing_processes ADD COLUMN vendor_name TEXT`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE finishing_processes ADD COLUMN vendor_code TEXT`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_costings ADD COLUMN horizontal_repeat REAL`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_costings ADD COLUMN vertical_repeat REAL`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_costings ADD COLUMN artist_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_costings ADD COLUMN designer_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_costings ADD COLUMN weave_technician_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_costings ADD COLUMN colourway_id INTEGER`); } catch (_) {}
  wrapper.exec(`CREATE TABLE IF NOT EXISTS personnel (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('artist', 'designer', 'weave_technician', 'colourway')),
  created_at TEXT DEFAULT (datetime('now'))
)`);
  // Migrate: recreate personnel table to update CHECK constraint with colourway role
  try {
    sqljsDb.run('PRAGMA foreign_keys = OFF');
    sqljsDb.run(`DROP TABLE IF EXISTS personnel_v2`);
    sqljsDb.run(`CREATE TABLE personnel_v2 (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('artist', 'designer', 'weave_technician', 'colourway')),
      created_at TEXT DEFAULT (datetime('now'))
    )`);
    sqljsDb.run(`INSERT INTO personnel_v2 SELECT * FROM personnel`);
    sqljsDb.run(`DROP TABLE personnel`);
    sqljsDb.run(`ALTER TABLE personnel_v2 RENAME TO personnel`);
    sqljsDb.run('PRAGMA foreign_keys = ON');
    save();
  } catch (_) {
    try { sqljsDb.run('PRAGMA foreign_keys = ON'); } catch (_2) {}
  }

  // Drop old single-column unique index on design_code — versioned costings share the same design_code
  try { wrapper.exec(`DROP INDEX IF EXISTS idx_fabric_costings_design_code`); } catch (_) {}
  // Unique constraint is now on (design_code, version) so V1/V2/V3 of the same design can coexist
  try {
    wrapper.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_costing_design_version ON fabric_costings(design_code, COALESCE(version, 1))`);
  } catch (_) {}

  // Fabric structure tables
  try { wrapper.exec(`CREATE TABLE IF NOT EXISTS fabric_structures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    jsml_code TEXT, design_name TEXT, reference TEXT, done_by TEXT, date TEXT,
    remarks TEXT, finish_given TEXT, fabric_width_cms REAL, finished_width_cms REAL,
    horizontal_repeat_cms REAL, vertical_repeat_cms REAL, epi REAL,
    warp_wastage_pct REAL DEFAULT 12, woven_ppc REAL, final_ppc REAL,
    weft_wastage_cms REAL DEFAULT 19, size_width REAL, size_height REAL,
    calculated_height_cms REAL, actual_height_cms REAL, crimp_pct REAL,
    fabric_wt_per_mtr REAL, costing_wt_per_mtr REAL, composition_json TEXT,
    fabric_costing_id INTEGER REFERENCES fabric_costings(id),
    created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
  )`); } catch (_) {}
  try { wrapper.exec(`CREATE TABLE IF NOT EXISTS fabric_structure_warp_yarns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fabric_structure_id INTEGER NOT NULL REFERENCES fabric_structures(id) ON DELETE CASCADE,
    sort_order INTEGER DEFAULT 0, yarn_id INTEGER, quality TEXT, denier REAL, total_ends INTEGER,
    fabric_weight_gms REAL, costing_weight_gms REAL
  )`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structure_warp_yarns ADD COLUMN yarn_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`CREATE TABLE IF NOT EXISTS fabric_structure_weft_yarns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fabric_structure_id INTEGER NOT NULL REFERENCES fabric_structures(id) ON DELETE CASCADE,
    sort_order INTEGER DEFAULT 0, yarn_id INTEGER, quality TEXT, denier REAL, ppc_per_col REAL,
    total_picks INTEGER, fabric_weight_gms REAL, costing_weight_gms REAL
  )`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structure_weft_yarns ADD COLUMN yarn_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structure_weft_yarns ADD COLUMN cramming INTEGER DEFAULT 0`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structures ADD COLUMN artist_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structures ADD COLUMN designer_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structures ADD COLUMN weave_technician_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structures ADD COLUMN colourway_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`CREATE TABLE IF NOT EXISTS fabric_structure_finishing_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fabric_structure_id INTEGER NOT NULL REFERENCES fabric_structures(id) ON DELETE CASCADE,
    finishing_process_id INTEGER NOT NULL REFERENCES finishing_processes(id),
    cost_override REAL, sort_order INTEGER DEFAULT 0
  )`); } catch (_) {}

  // Fabric types master
  wrapper.exec(`CREATE TABLE IF NOT EXISTS fabric_types (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    express_direct_conversion_cost REAL NOT NULL DEFAULT 190,
    created_at TEXT DEFAULT (datetime('now'))
  )`);
  // Seed default fabric types if table is empty
  try {
    const existing = wrapper.prepare(`SELECT COUNT(*) as cnt FROM fabric_types`).get();
    if (!existing || existing.cnt === 0) {
      wrapper.exec(`INSERT INTO fabric_types (name, express_direct_conversion_cost) VALUES ('Dobby', 140)`);
      wrapper.exec(`INSERT INTO fabric_types (name, express_direct_conversion_cost) VALUES ('Jacquard', 190)`);
    }
  } catch (_) {}
  // fabric_type_id on structures and costings
  try { wrapper.exec(`ALTER TABLE fabric_structures ADD COLUMN fabric_type_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_costings ADD COLUMN fabric_type_id INTEGER`); } catch (_) {}

  // Yarn composition table
  try { wrapper.exec(`CREATE TABLE IF NOT EXISTS yarn_compositions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    yarn_id INTEGER NOT NULL REFERENCES yarns(id) ON DELETE CASCADE,
    fibre_type TEXT NOT NULL,
    percentage REAL NOT NULL,
    sort_order INTEGER DEFAULT 0
  )`); } catch (_) {}

  // Backfill: set fabric_type_id = Jacquard for all records with 'JJRD' in the design code
  try {
    sqljsDb.run(`
      UPDATE fabric_structures
      SET fabric_type_id = (SELECT id FROM fabric_types WHERE name = 'Jacquard' LIMIT 1)
      WHERE (jsml_code LIKE '%JJRD%') AND fabric_type_id IS NULL
    `);
    sqljsDb.run(`
      UPDATE fabric_costings
      SET fabric_type_id = (SELECT id FROM fabric_types WHERE name = 'Jacquard' LIMIT 1)
      WHERE (design_code LIKE '%JJRD%') AND fabric_type_id IS NULL
    `);
    save();
  } catch (_) {}

  // Backfill: set 100% single-fibre composition for yarns by SAP code prefix that have no composition yet
  try {
    // [ sql WHERE clause, fibre type ]
    const COMPOSITION_BACKFILLS = [
      [`sap_code LIKE 'PLR%'`,     'Polyester'],
      [`sap_code LIKE 'ZRI%'`,     'Zari'],
      [`sap_code LIKE 'CTN%'`,     'Cotton'],
      [`sap_code LIKE 'WOL%'`,     'Wool'],
      [`sap_code LIKE 'SVS%'`,     'Ecovera Spun Viscose'],
      [`sap_code LIKE 'VSC%' OR sap_code LIKE 'VCS%'`, 'Filament Viscose'],
      [`sap_code LIKE 'RCYLPLR%'`, 'Recycled Polyester'],
      [`sap_code LIKE 'NYL%'`,     'Nylon'],
      [`sap_code LIKE 'MRS%'`,     'Silk'],
      [`sap_code LIKE 'LIN%' AND sap_code != 'LIN.Acr.Cot.Ly.Zr(Fancy).1P.5200D'`, 'Linen'],
      [`sap_code LIKE 'FRY%'`,     'FR Polyester'],
      [`sap_code LIKE 'ECOVCS%'`,  'Ecovera Spun Viscose'],
      [`sap_code LIKE 'BMB%'`,     'Bamboo'],
      [`sap_code LIKE 'BCICTN%'`,  'BCI Cotton'],
      [`sap_code LIKE 'ACR%'`,     'Acrylic'],
      [`sap_code LIKE 'CHD%'`,     'Silk'],
      [`sap_code LIKE 'CHR%'`,     'Silk'],
      [`sap_code LIKE 'ITD%'`,     'Silk'],
      [`sap_code LIKE 'LUR%'`,     'Lurex'],
      [`sap_code LIKE 'NTD%'`,     'Silk'],
      [`sap_code LIKE 'PLB%'`,     'Polyester'],
      [`sap_code LIKE 'RVS%'`,     'Filament Viscose'],
      [`sap_code LIKE 'SPY%'`,     'Spun Polyester'],
      [`sap_code LIKE 'SSL%'`,     'Silk'],
      [`sap_code LIKE 'STR%'`,     'Silk'],
    ];

    const backfillOne = (fibreType, yarnId) => {
      const chk = sqljsDb.prepare(`SELECT COUNT(*) as cnt FROM yarn_compositions WHERE yarn_id = ?`);
      chk.bind([yarnId]);
      chk.step();
      const cnt = chk.getAsObject().cnt;
      chk.free();
      if (cnt === 0) {
        sqljsDb.run(
          `INSERT INTO yarn_compositions (yarn_id, fibre_type, percentage, sort_order) VALUES (?, ?, 100, 0)`,
          [yarnId, fibreType]
        );
        return true;
      }
      return false;
    };

    let changed = false;
    COMPOSITION_BACKFILLS.forEach(([whereClause, fibreType]) => {
      const stmt = sqljsDb.prepare(`SELECT id FROM yarns WHERE ${whereClause}`);
      while (stmt.step()) {
        if (backfillOne(fibreType, stmt.getAsObject().id)) changed = true;
      }
      stmt.free();
    });
    if (changed) save();
  } catch (_) {}

  // Velvet structure tables
  try { wrapper.exec(`CREATE TABLE IF NOT EXISTS velvet_structures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    jsml_code TEXT, design_name TEXT, reference TEXT, technical TEXT,
    artist TEXT, concept TEXT, colorway TEXT, date TEXT, remarks TEXT, finish_given TEXT,
    fabric_width_cms REAL, finished_width_cms REAL,
    size_width_4rep INTEGER, size_width_2rep INTEGER,
    picks INTEGER,
    epi REAL, warp_wastage_pct REAL DEFAULT 12,
    woven_ppc REAL, final_ppc REAL, avg_ppc REAL, weft_wastage_cms REAL DEFAULT 19,
    pile_yarn_wastage_gms REAL DEFAULT 0, phy_wt REAL,
    calculated_height_cms REAL, actual_height_cms REAL, crimp_pct REAL,
    fabric_wt_per_mtr REAL, costing_wt_per_mtr REAL,
    composition_json TEXT,
    fabric_costing_id INTEGER REFERENCES fabric_costings(id),
    created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
  )`); } catch (_) {}
  try { wrapper.exec(`CREATE TABLE IF NOT EXISTS velvet_structure_warp_yarns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    velvet_structure_id INTEGER NOT NULL REFERENCES velvet_structures(id) ON DELETE CASCADE,
    sort_order INTEGER DEFAULT 0,
    yarn_type TEXT CHECK(yarn_type IN ('ground', 'pile')),
    quality TEXT, denier REAL, total_ends INTEGER,
    fabric_weight_gms REAL,
    costing_weight_gms REAL
  )`); } catch (_) {}
  try { wrapper.exec(`CREATE TABLE IF NOT EXISTS velvet_structure_weft_yarns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    velvet_structure_id INTEGER NOT NULL REFERENCES velvet_structures(id) ON DELETE CASCADE,
    sort_order INTEGER DEFAULT 0,
    quality TEXT, denier REAL, ppc_per_col REAL, total_picks INTEGER,
    fabric_weight_gms REAL, costing_weight_gms REAL
  )`); } catch (_) {}

  // Velvet costing tables
  try { wrapper.exec(`CREATE TABLE IF NOT EXISTS velvet_costings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    jvel_code TEXT NOT NULL,
    jsml_ref TEXT,
    width_cms REAL,
    date TEXT,
    notes TEXT,
    weight_kora_kg REAL DEFAULT 0,
    weight_incl_dye_kg REAL DEFAULT 0,
    picks_per_cm REAL DEFAULT 0,
    dyeing_rate REAL DEFAULT 210,
    direct_conversion_cost REAL DEFAULT 250,
    freight_rate_per_kg REAL DEFAULT 562.50,
    interest_on_loan REAL DEFAULT 0,
    depreciation REAL DEFAULT 300,
    finishing_shearing_softening REAL DEFAULT 120,
    twisting_charges REAL DEFAULT 0,
    rejection_flat REAL DEFAULT 10,
    designing REAL DEFAULT 0,
    slow_production REAL DEFAULT 0,
    raw_material_cost REAL,
    freight_calculated REAL,
    total_cost_cif REAL,
    total_cost_fob REAL,
    velvet_structure_id INTEGER,
    source TEXT DEFAULT 'manual',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`); } catch (_) {}
  try { wrapper.exec(`CREATE TABLE IF NOT EXISTS velvet_costing_yarn_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    velvet_costing_id INTEGER NOT NULL REFERENCES velvet_costings(id) ON DELETE CASCADE,
    sort_order INTEGER DEFAULT 0,
    yarn_type TEXT CHECK(yarn_type IN ('Warp', 'Weft', 'Pile')),
    yarn_name TEXT NOT NULL,
    yarn_id INTEGER REFERENCES yarns(id),
    weight_kora REAL DEFAULT 0,
    weight_incl_dye REAL DEFAULT 0,
    price_per_kg REAL DEFAULT 0,
    cost_per_mtr REAL DEFAULT 0
  )`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structures ADD COLUMN velvet_costing_id INTEGER`); } catch (_) {}

  // Velvet mode on fabric_structures
  try { wrapper.exec(`ALTER TABLE fabric_structures ADD COLUMN fabric_type TEXT DEFAULT 'jacquard'`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structures ADD COLUMN picks INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structures ADD COLUMN phy_wt REAL`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structures ADD COLUMN pile_yarn_wastage_gms REAL DEFAULT 0`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structure_warp_yarns ADD COLUMN yarn_type TEXT DEFAULT 'ground'`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structures ADD COLUMN customer_name TEXT`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structures ADD COLUMN reed REAL`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structures ADD COLUMN ends_per_dent REAL`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structures ADD COLUMN avg_ppc REAL`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_structures ADD COLUMN ground_composition_json TEXT`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_structures ADD COLUMN pile_composition_json TEXT`); } catch (_) {}

  // Link velvet structure yarns to yarn master
  try { wrapper.exec(`ALTER TABLE velvet_structure_warp_yarns ADD COLUMN yarn_id INTEGER REFERENCES yarns(id)`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_structure_weft_yarns ADD COLUMN yarn_id INTEGER REFERENCES yarns(id)`); } catch (_) {}

  // Pile yarn manual costing weight override (NULL = use auto-calc)
  try { wrapper.exec(`ALTER TABLE velvet_structure_warp_yarns ADD COLUMN costing_weight_override REAL DEFAULT NULL`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_structure_warp_yarns ADD COLUMN costing_weight_override REAL DEFAULT NULL`); } catch (_) {}

  // Per-line yarn wastage in velvet costing yarn lines
  try { wrapper.exec(`ALTER TABLE velvet_costing_yarn_lines ADD COLUMN wastage REAL DEFAULT 0`); } catch (_) {}

  // Fabric information fields on velvet costings (matching jacquard costing)
  try { wrapper.exec(`ALTER TABLE velvet_costings ADD COLUMN composition TEXT`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_costings ADD COLUMN customer_name TEXT`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_costings ADD COLUMN fabric_type_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_costings ADD COLUMN artist_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_costings ADD COLUMN designer_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_costings ADD COLUMN weave_technician_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_costings ADD COLUMN colourway_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_costings ADD COLUMN horizontal_repeat TEXT`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_costings ADD COLUMN vertical_repeat TEXT`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_costings ADD COLUMN ppc_threshold REAL DEFAULT 32`); } catch (_) {}
  try { wrapper.exec(`CREATE TABLE IF NOT EXISTS velvet_costing_finishing_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    velvet_costing_id INTEGER NOT NULL REFERENCES velvet_costings(id) ON DELETE CASCADE,
    finishing_process_id INTEGER NOT NULL REFERENCES finishing_processes(id),
    cost_override REAL, sort_order INTEGER DEFAULT 0
  )`); } catch (_) {}

  // Price snapshots — store prices at time of costing
  try { wrapper.exec(`ALTER TABLE fabric_yarn_lines ADD COLUMN price_per_kg_snapshot REAL`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_yarn_lines ADD COLUMN dyeing_cost_snapshot REAL`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_finishing_lines ADD COLUMN cost_snapshot REAL`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_costing_yarn_lines ADD COLUMN price_per_kg_snapshot REAL`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_costing_yarn_lines ADD COLUMN dyeing_cost_snapshot REAL DEFAULT 0`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_costing_finishing_lines ADD COLUMN cost_snapshot REAL`); } catch (_) {}

  // Backfill snapshots for all existing rows that have no snapshot yet.
  // This stamps the current master price as the baseline so old costings
  // are protected from future yarn price changes.
  try {
    wrapper.exec(`
      UPDATE fabric_yarn_lines
      SET price_per_kg_snapshot = (SELECT cost_per_kg FROM yarns WHERE yarns.id = fabric_yarn_lines.yarn_id),
          dyeing_cost_snapshot  = (SELECT dyeing_cost FROM yarns WHERE yarns.id = fabric_yarn_lines.yarn_id)
      WHERE price_per_kg_snapshot IS NULL AND yarn_id IS NOT NULL
    `);
    wrapper.exec(`
      UPDATE fabric_finishing_lines
      SET cost_snapshot = (SELECT cost FROM finishing_processes WHERE finishing_processes.id = fabric_finishing_lines.finishing_process_id)
      WHERE cost_snapshot IS NULL AND finishing_process_id IS NOT NULL
    `);
    wrapper.exec(`
      UPDATE velvet_costing_yarn_lines
      SET price_per_kg_snapshot = (SELECT cost_per_kg FROM yarns WHERE yarns.id = velvet_costing_yarn_lines.yarn_id)
      WHERE price_per_kg_snapshot IS NULL AND yarn_id IS NOT NULL
    `);
    wrapper.exec(`
      UPDATE velvet_costing_yarn_lines
      SET dyeing_cost_snapshot = (SELECT dyeing_cost FROM yarns WHERE yarns.id = velvet_costing_yarn_lines.yarn_id)
      WHERE yarn_id IS NOT NULL AND (dyeing_cost_snapshot IS NULL OR dyeing_cost_snapshot = 0)
    `);
    wrapper.exec(`
      UPDATE velvet_costing_finishing_lines
      SET cost_snapshot = (SELECT cost FROM finishing_processes WHERE finishing_processes.id = velvet_costing_finishing_lines.finishing_process_id)
      WHERE cost_snapshot IS NULL AND finishing_process_id IS NOT NULL
    `);
  } catch (_) {}

  // Costing versions
  try { wrapper.exec(`ALTER TABLE fabric_costings ADD COLUMN version INTEGER DEFAULT 1`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_costings ADD COLUMN parent_costing_id INTEGER REFERENCES fabric_costings(id)`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE fabric_costings ADD COLUMN is_latest INTEGER DEFAULT 1`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_costings ADD COLUMN version INTEGER DEFAULT 1`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_costings ADD COLUMN parent_costing_id INTEGER REFERENCES velvet_costings(id)`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE velvet_costings ADD COLUMN is_latest INTEGER DEFAULT 1`); } catch (_) {}

  // Design images
  try { wrapper.exec(`CREATE TABLE IF NOT EXISTS design_images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type TEXT NOT NULL,
    entity_id INTEGER NOT NULL,
    filename TEXT NOT NULL,
    original_name TEXT,
    caption TEXT DEFAULT '',
    sort_order INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
  )`); } catch (_) {}
  // Add FK columns and temp_key to design_images (idempotent)
  try { wrapper.exec(`ALTER TABLE design_images ADD COLUMN fabric_structure_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE design_images ADD COLUMN velvet_structure_id INTEGER`); } catch (_) {}
  try { wrapper.exec(`ALTER TABLE design_images ADD COLUMN temp_key TEXT`); } catch (_) {}
  // Backfill fabric_structure_id from old entity_type column
  try { wrapper.exec(`UPDATE design_images SET fabric_structure_id = entity_id WHERE entity_type = 'fabric_structure' AND fabric_structure_id IS NULL`); } catch (_) {}
  // Add fabric_structure_id to velvet_costings so we can resolve photos when created from a fabric structure
  try { wrapper.exec(`ALTER TABLE velvet_costings ADD COLUMN fabric_structure_id INTEGER`); } catch (_) {}
  // Backfill velvet_costings.fabric_structure_id by matching jvel_code = jsml_code on velvet-type fabric structures
  try { wrapper.exec(`
    UPDATE velvet_costings
    SET fabric_structure_id = (
      SELECT fs.id FROM fabric_structures fs
      WHERE fs.jsml_code = velvet_costings.jvel_code
        AND fs.fabric_type = 'velvet'
      LIMIT 1
    )
    WHERE fabric_structure_id IS NULL
      AND source = 'fabric_structure'
  `); } catch (_) {}
  // Cleanup abandoned temp images older than 24 hours
  try {
    const oldTempImages = wrapper.prepare(`
      SELECT id, filename FROM design_images
      WHERE temp_key IS NOT NULL AND created_at < datetime('now', '-1 day')
    `).all();
    if (oldTempImages.length) {
      const path = require('path');
      const imagesDir = path.join(__dirname, '../../data/images');
      oldTempImages.forEach(img => {
        try {
          const fp = path.join(imagesDir, img.filename);
          if (fs.existsSync(fp)) fs.unlinkSync(fp);
        } catch (_) {}
      });
      const ids = oldTempImages.map(i => i.id).join(',');
      wrapper.exec(`DELETE FROM design_images WHERE id IN (${ids})`);
    }
  } catch (_) {}

  // Seed default settings row if not present
  wrapper.exec(`INSERT OR IGNORE INTO app_settings (id) VALUES (1)`);
}).catch((err) => {
  console.error('Failed to initialize sql.js database:', err);
  process.exit(1);
});

function getDb() {
  if (!wrapper) throw new Error('Database not initialized. Ensure initPromise resolves before use.');
  return wrapper;
}

module.exports = { initPromise, getDb };
