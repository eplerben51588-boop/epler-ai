-- Separate, explicit trade-capable credential vault. Never reuse read-only balance credentials.
CREATE TABLE IF NOT EXISTS trading_authorizations (
  authorization_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  connection_id TEXT NOT NULL REFERENCES connected_accounts(connection_id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('binance','bybit')),
  account_id TEXT NOT NULL,
  encrypted_trade_credentials TEXT NOT NULL,
  allowed_actions_json TEXT NOT NULL CHECK (allowed_actions_json = '["buy","sell"]'),
  max_order_quote REAL NOT NULL CHECK (max_order_quote > 0),
  max_daily_quote REAL NOT NULL CHECK (max_daily_quote > 0),
  max_slippage_bps INTEGER NOT NULL CHECK (max_slippage_bps BETWEEN 0 AND 100),
  status TEXT NOT NULL CHECK (status IN ('pending_confirmation','active','paused','revoked')),
  permission_version INTEGER NOT NULL DEFAULT 1,
  approved_at TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(owner_id, connection_id)
);
CREATE TABLE IF NOT EXISTS trading_order_attempts (
  attempt_id TEXT PRIMARY KEY,
  authorization_id TEXT NOT NULL REFERENCES trading_authorizations(authorization_id) ON DELETE CASCADE,
  instruction_id TEXT NOT NULL REFERENCES scheduled_trade_instructions(instruction_id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  client_order_id TEXT NOT NULL UNIQUE,
  provider_order_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('prepared','submitted','filled','partially_filled','rejected','unknown','cancelled')),
  request_summary_json TEXT NOT NULL,
  result_summary_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trade_auth_owner_status ON trading_authorizations(owner_id,status,expires_at);
CREATE INDEX IF NOT EXISTS idx_trade_attempt_instruction ON trading_order_attempts(instruction_id,created_at DESC);
