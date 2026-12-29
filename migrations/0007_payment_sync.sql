-- Payment reconciliation ledger. The /api/pay webhook only grants orders Waffo
-- pushes; a charge whose event never arrived (webhook registered late, a bare
-- `charge` kind Waffo's handler does not match, a delivery gap) left the site's
-- purchases table without the order record the fulfilment and revenue reports
-- read. The sync step (backend/sync.mjs) fetches recent succeeded Waffo
-- payments, inserts the missing purchase rows, and keeps this ledger so every
-- charge is processed once, deduped by provider charge id and timestamp.
CREATE TABLE IF NOT EXISTS shipsite_synced_charges (
  provider TEXT NOT NULL,
  mode TEXT NOT NULL,
  charge_id TEXT NOT NULL,
  order_id TEXT,
  occurred_at TEXT,
  amount_usd REAL,
  tier TEXT,
  recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (provider, mode, charge_id)
);
