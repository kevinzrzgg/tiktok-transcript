-- Stripe price-id cache for ensureStripeCatalog (backend/stripe.mjs): one row per
-- provider + mode + tier, so a checkout never pays for catalog lookups twice.
CREATE TABLE IF NOT EXISTS pay_catalog (
  provider TEXT NOT NULL,
  mode TEXT NOT NULL,
  tier TEXT NOT NULL,
  price_id TEXT NOT NULL,
  updated_at TEXT,
  PRIMARY KEY (provider, mode, tier)
);
