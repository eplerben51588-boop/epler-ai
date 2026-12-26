-- Owner-scoped append-only Mission Commander activity history.
CREATE TABLE IF NOT EXISTS mission_events (
  event_id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('mission_created','approved','denied','progress_updated','cancelled')),
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  FOREIGN KEY (mission_id) REFERENCES mission_tasks(mission_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_mission_events_owner_mission_time
  ON mission_events(owner_id, mission_id, created_at DESC);
