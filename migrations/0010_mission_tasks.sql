-- Owner-scoped Mission Commander plan records. This stores plans, not autonomous executions.
CREATE TABLE IF NOT EXISTS mission_tasks (
  mission_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  goal TEXT NOT NULL CHECK (length(goal) BETWEEN 1 AND 1000),
  steps_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','queued','running','completed','failed','cancelled')),
  approval_status TEXT NOT NULL CHECK (approval_status IN ('pending','approved','denied')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mission_tasks_owner_created
  ON mission_tasks(owner_id, created_at DESC);
