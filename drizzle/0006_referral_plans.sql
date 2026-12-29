-- The empty value preserves all earlier agreements without rewriting data.
ALTER TABLE partners ADD COLUMN referral_plan TEXT NOT NULL DEFAULT '';
CREATE INDEX partner_referral_plan ON partners(referral_plan);
CREATE INDEX partner_credit_history ON leads(partner_id, test, billing_state);
