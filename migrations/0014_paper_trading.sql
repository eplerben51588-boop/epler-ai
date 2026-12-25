-- Owner-scoped virtual-only paper trading. No exchange credentials or real balances.
CREATE TABLE IF NOT EXISTS paper_portfolios (
  portfolio_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  quote_asset TEXT NOT NULL DEFAULT 'USDT',
  virtual_cash REAL NOT NULL,
  initial_cash REAL NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_paper_portfolios_owner ON paper_portfolios(owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS paper_positions (
  portfolio_id TEXT NOT NULL REFERENCES paper_portfolios(portfolio_id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  quantity REAL NOT NULL,
  average_entry_price REAL NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (portfolio_id, symbol)
);

CREATE TABLE IF NOT EXISTS paper_orders (
  order_id TEXT PRIMARY KEY,
  portfolio_id TEXT NOT NULL REFERENCES paper_portfolios(portfolio_id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('buy','sell')),
  quantity REAL NOT NULL,
  reference_price REAL NOT NULL,
  fill_price REAL NOT NULL,
  fee REAL NOT NULL,
  slippage REAL NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('filled','rejected')),
  reason TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_paper_orders_owner ON paper_orders(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_paper_orders_portfolio ON paper_orders(portfolio_id, created_at DESC);
