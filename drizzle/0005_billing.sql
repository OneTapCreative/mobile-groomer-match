ALTER TABLE partners ADD COLUMN free_allowance INTEGER NOT NULL DEFAULT 3;
ALTER TABLE partners ADD COLUMN terms_reference TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN billing_state TEXT NOT NULL DEFAULT 'Review';
ALTER TABLE leads ADD COLUMN billing_note TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN service_day TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN billing_reviewed_at TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN statement_id TEXT;
CREATE TABLE billing_statements (
 id TEXT PRIMARY KEY,
 partner_id TEXT NOT NULL,
 through_day TEXT NOT NULL,
 created_at TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'Draft',
 total_cents INTEGER NOT NULL DEFAULT 0,
 invoice_id TEXT NOT NULL DEFAULT '',
 hosted_url TEXT NOT NULL DEFAULT '',
 sent_day TEXT NOT NULL DEFAULT '',
 due_day TEXT NOT NULL DEFAULT '',
 paid_at TEXT NOT NULL DEFAULT '',
 payment_reference TEXT NOT NULL DEFAULT '',
 note TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX billing_stripe_id ON billing_statements(invoice_id) WHERE invoice_id!='';
CREATE INDEX billing_statement_partner ON billing_statements(partner_id,created_at);
CREATE INDEX billing_review_queue ON leads(status,billing_state,statement_id);
CREATE TABLE billing_audit (
 id TEXT PRIMARY KEY,
 statement_id TEXT NOT NULL DEFAULT '',
 lead_id TEXT NOT NULL DEFAULT '',
 action TEXT NOT NULL,
 note TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL
);
CREATE INDEX billing_audit_statement ON billing_audit(statement_id,created_at);
