-- Sign-in sessions. The cookie carries a random token; only its SHA-256 hash
-- is stored, so a copied database never signs anyone in. user_sub/user_email
-- come from the verified Google id_token; account_id links the visitor's
-- workspace rows. Applied to preview and production with
-- `npx wrangler d1 migrations apply DB --env preview --remote` and again
-- with --env production.
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_sub TEXT NOT NULL,
  user_email TEXT NOT NULL,
  account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS shipsite_sessions_expiry ON shipsite_sessions(expires_at);
