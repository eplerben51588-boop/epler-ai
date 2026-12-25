-- Dedicated encrypted Bybit TESTNET key vault. Never stores production exchange credentials.
CREATE TABLE IF NOT EXISTS bybit_testnet_credentials (
  credential_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  account_uid TEXT NOT NULL,
  encrypted_credentials TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending_confirmation','confirmed','revoked')),
  approved_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bybit_testnet_owner_uid
  ON bybit_testnet_credentials(owner_id, account_uid);
