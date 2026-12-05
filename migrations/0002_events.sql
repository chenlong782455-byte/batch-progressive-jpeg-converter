CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  occurred_at TEXT NOT NULL,
  sid TEXT,
  environment TEXT NOT NULL DEFAULT 'preview'
);
CREATE INDEX IF NOT EXISTS shipsite_events_occurred ON shipsite_events(occurred_at);
