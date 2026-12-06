CREATE TABLE members (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE plots (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  area_m2 REAL,
  notes TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE machines (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT,
  notes TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE crops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  variety TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE materials (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT,
  default_unit TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE record_types (
  id TEXT PRIMARY KEY,
  key TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT '',
  plot_mode TEXT NOT NULL CHECK (plot_mode IN ('none', 'single', 'multi')),
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  fields_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE TABLE records (
  id TEXT PRIMARY KEY,
  type_id TEXT NOT NULL REFERENCES record_types(id),
  date TEXT NOT NULL,
  start_time TEXT,
  duration_min INTEGER NOT NULL CHECK (duration_min BETWEEN 0 AND 1440),
  helper_count INTEGER NOT NULL DEFAULT 0 CHECK (helper_count >= 0),
  notes TEXT NOT NULL DEFAULT '',
  data_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX idx_records_date ON records(date);
CREATE INDEX idx_records_type_date ON records(type_id, date);

CREATE TABLE record_members (
  record_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  PRIMARY KEY (record_id, member_id)
);

CREATE TABLE record_plots (
  record_id TEXT NOT NULL,
  plot_id TEXT NOT NULL,
  PRIMARY KEY (record_id, plot_id)
);

CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  thumb_key TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  taken_at TEXT,
  created_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX idx_photos_record ON photos(record_id);

CREATE TABLE record_revisions (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  changed_at TEXT NOT NULL
);
CREATE INDEX idx_revisions_record ON record_revisions(record_id);
