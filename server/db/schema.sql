CREATE TABLE IF NOT EXISTS yarns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sap_code TEXT UNIQUE NOT NULL,
  yarn_name TEXT NOT NULL,
  finishing_process TEXT,
  finishing_cost REAL DEFAULT 0,
  cost_per_kg REAL DEFAULT 0,
  dyeing_cost REAL DEFAULT 0,
  variation_buffer_pct REAL DEFAULT 0.15,
  vendor_name TEXT,
  remarks TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS finishing_processes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  process_name TEXT NOT NULL,
  cost REAL NOT NULL DEFAULT 0,
  vendor_name TEXT,
  vendor_code TEXT,
  remarks TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE(process_name, cost)
);

CREATE TABLE IF NOT EXISTS fabric_costings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  design_code TEXT NOT NULL UNIQUE,
  design_name TEXT,
  costing_weight_per_meter REAL,
  fabric_weight_per_meter REAL,
  width_cms REAL,
  final_ppc REAL,
  horizontal_repeat REAL,
  vertical_repeat REAL,

  direct_conversion_cost REAL DEFAULT 250,
  slow_production_surcharge_pics REAL DEFAULT 0,
  slow_production_surcharge_cost REAL DEFAULT 0,
  freight REAL DEFAULT 156.60,
  depreciation REAL DEFAULT 65,
  interest_on_loan REAL DEFAULT 0,
  rejection_pct REAL DEFAULT 0.03,
  twisting_surcharge_pct REAL DEFAULT 0,
  designing_cost REAL DEFAULT 0,
  surcharge_per_extra_pic REAL DEFAULT 1.5,

  express_direct_conversion_cost REAL DEFAULT 190,
  express_slow_production_surcharge_cost REAL DEFAULT 0,
  express_freight REAL DEFAULT 156.60,
  express_depreciation REAL DEFAULT 0,
  express_surcharge_per_extra_pic REAL DEFAULT 1.0,

  composition TEXT,
  notes TEXT,
  source TEXT DEFAULT 'manual',
  customer_name TEXT,
  artist_id INTEGER REFERENCES personnel(id) ON DELETE SET NULL,
  designer_id INTEGER REFERENCES personnel(id) ON DELETE SET NULL,
  weave_technician_id INTEGER REFERENCES personnel(id) ON DELETE SET NULL,
  colourway_id INTEGER REFERENCES personnel(id) ON DELETE SET NULL,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS app_settings (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  surcharge_per_extra_pic REAL DEFAULT 1.5,
  express_surcharge_per_extra_pic REAL DEFAULT 1.0,
  slow_production_surcharge_pics REAL DEFAULT 0,
  depreciation REAL DEFAULT 65,
  express_depreciation REAL DEFAULT 0,
  interest_on_loan REAL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS personnel (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('artist', 'designer', 'weave_technician', 'colourway')),
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fabric_structures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  jsml_code TEXT,
  design_name TEXT,
  reference TEXT,
  done_by TEXT,
  date TEXT,
  remarks TEXT,
  finish_given TEXT,
  fabric_width_cms REAL,
  finished_width_cms REAL,
  horizontal_repeat_cms REAL,
  vertical_repeat_cms REAL,
  epi REAL,
  warp_wastage_pct REAL DEFAULT 12,
  woven_ppc REAL,
  final_ppc REAL,
  weft_wastage_cms REAL DEFAULT 19,
  size_width REAL,
  size_height REAL,
  calculated_height_cms REAL,
  actual_height_cms REAL,
  crimp_pct REAL,
  fabric_wt_per_mtr REAL,
  costing_wt_per_mtr REAL,
  composition_json TEXT,
  fabric_costing_id INTEGER REFERENCES fabric_costings(id),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fabric_structure_warp_yarns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fabric_structure_id INTEGER NOT NULL REFERENCES fabric_structures(id) ON DELETE CASCADE,
  sort_order INTEGER DEFAULT 0,
  yarn_id INTEGER REFERENCES yarns(id) ON DELETE SET NULL,
  quality TEXT,
  denier REAL,
  total_ends INTEGER,
  fabric_weight_gms REAL,
  costing_weight_gms REAL
);

CREATE TABLE IF NOT EXISTS fabric_structure_weft_yarns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fabric_structure_id INTEGER NOT NULL REFERENCES fabric_structures(id) ON DELETE CASCADE,
  sort_order INTEGER DEFAULT 0,
  yarn_id INTEGER REFERENCES yarns(id) ON DELETE SET NULL,
  quality TEXT,
  denier REAL,
  ppc_per_col REAL,
  total_picks INTEGER,
  fabric_weight_gms REAL,
  costing_weight_gms REAL,
  cramming INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS fabric_structure_finishing_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fabric_structure_id INTEGER NOT NULL REFERENCES fabric_structures(id) ON DELETE CASCADE,
  finishing_process_id INTEGER NOT NULL REFERENCES finishing_processes(id),
  cost_override REAL,
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS fabric_yarn_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fabric_costing_id INTEGER NOT NULL REFERENCES fabric_costings(id) ON DELETE CASCADE,
  yarn_id INTEGER NOT NULL REFERENCES yarns(id),
  gms_per_meter REAL DEFAULT 0,
  weight_to_issue_for_dyeing REAL DEFAULT 0,
  warp_or_weft TEXT CHECK(warp_or_weft IN ('Warp','Weft')),
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS fabric_finishing_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fabric_costing_id INTEGER NOT NULL REFERENCES fabric_costings(id) ON DELETE CASCADE,
  finishing_process_id INTEGER NOT NULL REFERENCES finishing_processes(id),
  cost_override REAL,
  sort_order INTEGER DEFAULT 0
);
