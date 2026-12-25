-- Portfolio-aware strategy schedules and exact-order proposals.
-- This schema stores monitoring rules and proposed trades only; it does not execute exchange orders.
CREATE TABLE IF NOT EXISTS portfolio_trade_schedules (
  schedule_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  connection_id TEXT NOT NULL REFERENCES connected_accounts(connection_id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  interval_minutes INTEGER NOT NULL CHECK (interval_minutes IN (5, 15, 30, 60, 240, 1440)),
  allowed_symbols_json TEXT NOT NULL,
  quote_asset TEXT NOT NULL DEFAULT 'USDT',
  max_order_value REAL NOT NULL CHECK (max_order_value > 0),
  max_daily_loss REAL NOT NULL CHECK (max_daily_loss > 0),
  max_portfolio_exposure_pct REAL NOT NULL CHECK (max_portfolio_exposure_pct > 0 AND max_portfolio_exposure_pct <= 100),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  last_checked_at TEXT,
  next_check_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_portfolio_trade_schedules_due
  ON portfolio_trade_schedules(enabled, next_check_at);
CREATE INDEX IF NOT EXISTS idx_portfolio_trade_schedules_owner
  ON portfolio_trade_schedules(owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS portfolio_trade_proposals (
  proposal_id TEXT PRIMARY KEY,
  schedule_id TEXT NOT NULL REFERENCES portfolio_trade_schedules(schedule_id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  connection_id TEXT NOT NULL REFERENCES connected_accounts(connection_id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('buy','sell')),
  quantity REAL NOT NULL CHECK (quantity > 0),
  quote_amount REAL NOT NULL CHECK (quote_amount >= 0),
  estimated_price REAL NOT NULL CHECK (estimated_price > 0),
  estimated_fee REAL NOT NULL CHECK (estimated_fee >= 0),
  risk_snapshot_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('proposed','approved_for_manual_confirmation','rejected','expired','cancelled')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_portfolio_trade_proposals_owner
  ON portfolio_trade_proposals(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_portfolio_trade_proposals_schedule
  ON portfolio_trade_proposals(schedule_id, created_at DESC);

CREATE TABLE IF NOT EXISTS portfolio_trading_audit (
  audit_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  schedule_id TEXT,
  proposal_id TEXT,
  event TEXT NOT NULL,
  details_json TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_portfolio_trading_audit_owner
  ON portfolio_trading_audit(owner_id, occurred_at DESC);
