-- One-time owner-approved tickets for bounded mission progress actions.
-- This table cannot authorize external services, deployments, purchases or destructive file actions.
CREATE TABLE IF NOT EXISTS mission_action_approvals (
  action_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  mission_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','approved','denied','executed','expired')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  approved_at TEXT,
  executed_at TEXT,
  FOREIGN KEY (owner_id) REFERENCES auth_users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (mission_id) REFERENCES mission_tasks(mission_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_mission_action_owner_status
  ON mission_action_approvals(owner_id, status, created_at DESC);
