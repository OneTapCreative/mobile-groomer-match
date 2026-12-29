ALTER TABLE leads ADD COLUMN source_channel TEXT NOT NULL DEFAULT 'Unattributed';
ALTER TABLE leads ADD COLUMN campaign TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN landing_page TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN visit_id TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS leads_acquisition_idx ON leads(test,created_at,source_channel);
CREATE TABLE IF NOT EXISTS funnel_sessions (
 visit_id TEXT PRIMARY KEY,
 channel TEXT NOT NULL,
 campaign TEXT NOT NULL DEFAULT '',
 landing_page TEXT NOT NULL,
 stage INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS funnel_sessions_date_idx ON funnel_sessions(created_at,channel);
CREATE TABLE IF NOT EXISTS acquisition_costs (
 id TEXT PRIMARY KEY,
 day TEXT NOT NULL,
 channel TEXT NOT NULL,
 campaign TEXT NOT NULL DEFAULT '',
 amount_cents INTEGER NOT NULL CHECK (amount_cents>0),
 description TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS acquisition_costs_day_idx ON acquisition_costs(day,channel);
