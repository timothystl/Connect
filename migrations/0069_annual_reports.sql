-- Annual report builder (src/api-annual-report.js): one row per report year, one row per section so
-- several people can write at once. Photos live in R2 under annual-report/<year>/.
CREATE TABLE IF NOT EXISTS annual_reports (
  year       INTEGER PRIMARY KEY,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS annual_report_sections (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  year        INTEGER NOT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  key         TEXT    NOT NULL DEFAULT '',
  needs       TEXT    NOT NULL DEFAULT '',
  group_label TEXT    NOT NULL DEFAULT '',
  title       TEXT    NOT NULL DEFAULT '',
  hint        TEXT    NOT NULL DEFAULT '',
  body        TEXT    NOT NULL DEFAULT '',
  table_json  TEXT    NOT NULL DEFAULT '',
  photos_json TEXT    NOT NULL DEFAULT '[]',
  hidden      INTEGER NOT NULL DEFAULT 0,
  rev         INTEGER NOT NULL DEFAULT 1,
  updated_by  TEXT    NOT NULL DEFAULT '',
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_annual_report_sections_year ON annual_report_sections(year, sort_order);
