-- Immutable campaign approvals bind exact plan/account/provider/schedule/budget snapshots.
-- Apply only after the campaign and account tables exist and D1 is provisioned.
CREATE TABLE IF NOT EXISTS campaign_approvals (
  approval_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  campaign_revision TEXT NOT NULL,
  plan_snapshot TEXT NOT NULL,
  plan_digest TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','approved','revoked','expired')),
  estimated_cost_usd REAL NOT NULL CHECK (estimated_cost_usd >= 0),
  max_spend_usd REAL NOT NULL CHECK (max_spend_usd >= 0),
  approved_by TEXT,
  approved_at TEXT,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (estimated_cost_usd <= max_spend_usd),
  UNIQUE (owner_id, campaign_id, campaign_revision, plan_digest)
);
CREATE INDEX IF NOT EXISTS idx_campaign_approvals_owner
  ON campaign_approvals(owner_id, campaign_id, status, expires_at);
