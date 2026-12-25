-- Explicitly approved, bounded scheduled trading instructions. No withdrawal/transfer capability.
CREATE TABLE IF NOT EXISTS scheduled_trade_instructions (
  instruction_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  connection_id TEXT NOT NULL REFERENCES connected_accounts(connection_id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('binance','bybit','coinsph')),
  account_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('buy','sell')),
  max_quote_amount REAL NOT NULL CHECK (max_quote_amount > 0),
  max_quantity REAL,
  limit_price REAL NOT NULL CHECK (limit_price > 0),
  max_slippage_bps INTEGER NOT NULL CHECK (max_slippage_bps BETWEEN 0 AND 100),
  scheduled_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  approved_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending_approval','approved','paused','executing','completed','skipped','cancelled')),
  last_result TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_scheduled_trade_due ON scheduled_trade_instructions(status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_scheduled_trade_owner ON scheduled_trade_instructions(owner_id, created_at DESC);
CREATE TABLE IF NOT EXISTS scheduled_trade_audit (
  audit_id TEXT PRIMARY KEY,
  instruction_id TEXT NOT NULL REFERENCES scheduled_trade_instructions(instruction_id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  detail_json TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_scheduled_trade_audit ON scheduled_trade_audit(instruction_id, occurred_at DESC);
