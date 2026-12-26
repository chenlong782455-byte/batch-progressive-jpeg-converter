-- Guest checkout stores the receipt email so a later verified Google session
-- can restore the same entitlement on another device. Applied with
-- `npx wrangler d1 migrations apply DB --env preview --remote` and again
-- with --env production.
ALTER TABLE subscriptions ADD COLUMN receipt_email TEXT;
