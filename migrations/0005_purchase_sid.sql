-- The purchase row keeps the visit's id the checkout put in the provider's
-- metadata (shipsite_sid), so the funnel reads end to end: which visit became
-- which paying Workspace. Additive like 0004: rows already stored keep their
-- values.
ALTER TABLE subscriptions ADD COLUMN sid TEXT;
