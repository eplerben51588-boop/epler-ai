-- Separate owner-scoped progress records; never implies autonomous execution.
CREATE TABLE IF NOT EXISTS mission_progress (
  mission_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  progress_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (mission_id) REFERENCES mission_tasks(mission_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_mission_progress_owner
  ON mission_progress(owner_id, updated_at DESC);
