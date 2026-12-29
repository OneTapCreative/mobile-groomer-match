CREATE TABLE leads (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  zip TEXT NOT NULL,
  pet TEXT NOT NULL,
  breed TEXT NOT NULL,
  size TEXT NOT NULL,
  service TEXT NOT NULL,
  needs TEXT NOT NULL,
  timing TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Received',
  partner TEXT NOT NULL DEFAULT '',
  fee_cents INTEGER NOT NULL DEFAULT 0,
  test INTEGER NOT NULL DEFAULT 1
);
