CREATE TABLE IF NOT EXISTS bybit_testnet_order_intents (
  intent_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL REFERENCES bybit_testnet_credentials(credential_id),
  symbol TEXT NOT NULL,
  side TEXT NOT NULL CHECK(side IN ('Buy','Sell')),
  quantity TEXT NOT NULL,
  limit_price TEXT NOT NULL,
  quote_value REAL NOT NULL,
  order_link_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK(status IN ('pending_confirmation','submitting','accepted','outcome_unknown','rejected','cancelled')),
  provider_order_id TEXT,
  provider_status TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bybit_testnet_intents_owner ON bybit_testnet_order_intents(owner_id,created_at DESC);
