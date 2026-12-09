-- The site's event collection (owner-accounts.md, "Events"): one row per event the page's beacon posts.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT,
  path TEXT,
  props TEXT,
  occurred_at TEXT NOT NULL,
  sid TEXT,
  visitor TEXT
);
CREATE INDEX IF NOT EXISTS shipsite_events_occurred_at ON shipsite_events (occurred_at);
CREATE INDEX IF NOT EXISTS shipsite_events_visitor_time ON shipsite_events (visitor, occurred_at);
