-- Owner-scoped market watchlists and persistent alert inbox.
CREATE TABLE IF NOT EXISTS market_alert_watchlist (
  watch_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  market TEXT NOT NULL CHECK (market IN ('crypto','memecoin','stock','forex','commodity')),
  symbol TEXT NOT NULL,
  timeframe TEXT NOT NULL DEFAULT '1h',
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  last_scanned_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(owner_id, market, symbol, timeframe)
);
CREATE INDEX IF NOT EXISTS idx_market_alert_watchlist_due ON market_alert_watchlist(enabled, last_scanned_at);
CREATE INDEX IF NOT EXISTS idx_market_alert_watchlist_owner ON market_alert_watchlist(owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS market_alert_events (
  alert_id TEXT PRIMARY KEY,
  watch_id TEXT NOT NULL REFERENCES market_alert_watchlist(watch_id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  market TEXT NOT NULL,
  symbol TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('buy_watch','sell_watch')),
  score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
  reference_price REAL NOT NULL,
  signal_key TEXT NOT NULL,
  summary_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read_at TEXT,
  UNIQUE(watch_id, signal_key, direction)
);
CREATE INDEX IF NOT EXISTS idx_market_alert_events_owner ON market_alert_events(owner_id, created_at DESC);
