-- 場域：紀錄發生的場地。每筆紀錄可選可不選。
CREATE TABLE sites (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);
INSERT INTO sites (id, name, sort) VALUES ('site_puzhua', '樸爪農園', 0);
ALTER TABLE records ADD COLUMN site_id TEXT REFERENCES sites(id);
CREATE INDEX idx_records_site ON records(site_id);
