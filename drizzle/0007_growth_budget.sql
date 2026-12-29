-- Owner reporting only. No changes to partners, statements or leads.
CREATE TABLE IF NOT EXISTS growth_budget (
  month TEXT PRIMARY KEY NOT NULL,
  budget_cents INTEGER NOT NULL CHECK (budget_cents BETWEEN 0 AND 100000000),
  other_cents INTEGER CHECK (other_cents BETWEEN 0 AND 100000000)
);
