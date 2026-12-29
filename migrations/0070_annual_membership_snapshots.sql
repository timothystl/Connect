-- One permanent membership count for each year, independent of annual-report drafts.
-- The scheduled capture runs at midnight Central time on January 1.
CREATE TABLE IF NOT EXISTS annual_membership_snapshots (
  year        INTEGER PRIMARY KEY,
  baptized    INTEGER NOT NULL CHECK (baptized >= 0),
  confirmed   INTEGER NOT NULL CHECK (confirmed >= 0),
  households  INTEGER NOT NULL CHECK (households >= 0),
  scheduled_at TEXT NOT NULL,
  captured_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
