ALTER TABLE leads ADD COLUMN offer_sent_at TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN offer_expires_at TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN fee_snapshot_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leads ADD COLUMN verification_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN verified_at TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN verification_method TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN invoice_number TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN fee_due_at TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN paid_at TEXT NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN payment_reference TEXT NOT NULL DEFAULT '';
CREATE TABLE offer_attempts (
 lead_id TEXT NOT NULL, partner_id TEXT NOT NULL, offered_at TEXT NOT NULL,
 response TEXT NOT NULL DEFAULT 'Offered', responded_at TEXT NOT NULL DEFAULT '',
 PRIMARY KEY (lead_id,partner_id)
);
CREATE TABLE notifications (
 id TEXT PRIMARY KEY NOT NULL, lead_id TEXT NOT NULL, event_type TEXT NOT NULL,
 recipient TEXT NOT NULL, subject TEXT NOT NULL, message TEXT NOT NULL,
 action_url TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'Pending', sent_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX lead_offer_deadline ON leads(status,partner_status,offer_expires_at);
CREATE INDEX notification_status ON notifications(status,created_at);
CREATE INDEX customer_verification ON leads(verification_hash);
