-- Waffo webhook deliveries: the (event_type, event_id, mode) uniqueness constraint
-- makes a provider redelivery a no-op instead of a second entitlement grant.
CREATE TABLE IF NOT EXISTS shipsite_webhook_events (
  mode TEXT NOT NULL,
  event_type TEXT NOT NULL,
  event_id TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (event_type, event_id, mode)
);
