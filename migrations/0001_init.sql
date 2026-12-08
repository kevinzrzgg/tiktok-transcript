-- Tiktok Transcript: accounts, entitlements, jobs and contact messages.
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  google_sub TEXT NOT NULL UNIQUE,
  provider_customer_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS purchases (
  id TEXT PRIMARY KEY,
  account_id TEXT,
  email TEXT,
  plan TEXT NOT NULL,
  period TEXT NOT NULL,
  status TEXT NOT NULL,
  amount_usd REAL,
  provider TEXT NOT NULL,
  provider_session TEXT,
  provider_subscription TEXT,
  offer TEXT,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  ends_at TEXT
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  idempotency_key TEXT,
  status TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_job TEXT,
  seconds REAL,
  error TEXT,
  result TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS jobs_idem ON jobs(account_id, idempotency_key);

CREATE TABLE IF NOT EXISTS contact_messages (
  id TEXT PRIMARY KEY,
  email TEXT,
  subject TEXT,
  message TEXT NOT NULL,
  page TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
