-- 0001 also creates shipsite_events in an older shape (id INTEGER, ts, event).
-- A plain CREATE TABLE IF NOT EXISTS would leave that table untouched and the
-- index below would then fail on occurred_at, so rebuild the table into this
-- migration's shape and carry every row already stored (event -> name,
-- ts -> occurred_at). environment stays out of this file: 0003 adds it.
ALTER TABLE shipsite_events RENAME TO shipsite_events_pre_0002;
CREATE TABLE shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  occurred_at TEXT NOT NULL,
  sid TEXT
);
INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid)
  SELECT CAST(id AS TEXT), event, path, props, ts, sid FROM shipsite_events_pre_0002;
DROP TABLE shipsite_events_pre_0002;
CREATE INDEX IF NOT EXISTS shipsite_events_occurred ON shipsite_events(occurred_at);
