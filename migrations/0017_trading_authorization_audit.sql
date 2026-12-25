CREATE TABLE IF NOT EXISTS trading_authorization_audit (
  audit_id TEXT PRIMARY KEY,
  authorization_id TEXT NOT NULL REFERENCES trading_authorizations(authorization_id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  detail_json TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trade_auth_audit_owner ON trading_authorization_audit(owner_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_trade_auth_audit_record ON trading_authorization_audit(authorization_id, occurred_at DESC);
