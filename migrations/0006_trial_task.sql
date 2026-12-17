-- trial_task settlement (backend/trial-task.mjs): the once-per-account marker
-- behind the measurement's hit field — 1 only the first time an account reaches
-- its free cloud allowance. The rows themselves go into the existing
-- shipsite_events table; this table holds only the marker.
CREATE TABLE IF NOT EXISTS trial_task_hits (
  account_id TEXT PRIMARY KEY,
  hit_at TEXT NOT NULL
);
-- Reading the measurement back by event name and time.
CREATE INDEX IF NOT EXISTS shipsite_events_name_time ON shipsite_events (name, occurred_at);
