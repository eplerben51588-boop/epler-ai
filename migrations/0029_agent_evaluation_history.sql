CREATE TABLE agent_evaluation_history (
  evaluation_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
  passed INTEGER NOT NULL CHECK (passed IN (0,1)),
  rubric_version TEXT NOT NULL CHECK (rubric_version = '1.0'),
  failed_checks_json TEXT NOT NULL CHECK (length(failed_checks_json) <= 1024),
  review_source TEXT NOT NULL CHECK (review_source IN ('owner_review','automated_observation')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES auth_users(user_id) ON DELETE CASCADE
);
CREATE INDEX idx_agent_eval_owner_created
  ON agent_evaluation_history(owner_id, created_at DESC);
