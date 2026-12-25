-- General account connection registry for social, messaging, email, and commerce providers.
-- OAuth credentials and PKCE secrets belong in an encrypted token vault, never in D1 plaintext.
CREATE TABLE IF NOT EXISTS connected_accounts (
  connection_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  account_id TEXT NOT NULL,
  account_label TEXT NOT NULL,
  token_vault_reference TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('connected','expired','revoked','needs_reauthorization','disconnected')),
  connected_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, provider, account_id)
);
CREATE INDEX IF NOT EXISTS idx_connected_accounts_owner_status
  ON connected_accounts(owner_id, status, provider);

-- One-time OAuth transaction records. Only hashes/references are stored here.
CREATE TABLE IF NOT EXISTS oauth_connection_states (
  state_hash TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  pkce_verifier_vault_reference TEXT,
  redirect_uri TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_oauth_connection_states_expiry
  ON oauth_connection_states(expires_at, consumed_at);
