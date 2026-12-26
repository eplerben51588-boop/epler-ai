-- Coins.ph exact-order intents. Live submission is feature-flagged off by default.
CREATE TABLE IF NOT EXISTS coinsph_order_intents (
  intent_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  connection_id TEXT NOT NULL REFERENCES connected_accounts(connection_id) ON DELETE CASCADE,
  account_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('BUY','SELL')),
  quantity TEXT NOT NULL,
  price TEXT NOT NULL,
  client_order_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pending_approval','submitting','accepted','rejected','outcome_unknown','expired')),
  provider_order_id TEXT,
  provider_result_json TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_coinsph_order_intents_owner ON coinsph_order_intents(owner_id, created_at DESC);
CREATE TABLE IF NOT EXISTS coinsph_order_audit (
  audit_id TEXT PRIMARY KEY,
  intent_id TEXT NOT NULL REFERENCES coinsph_order_intents(intent_id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  detail_json TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_coinsph_order_audit_intent ON coinsph_order_audit(intent_id, occurred_at DESC);
