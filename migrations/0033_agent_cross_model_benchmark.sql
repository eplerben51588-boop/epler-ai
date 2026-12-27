-- One metadata-only cross-model benchmark attempt per owner per UTC day.
-- Candidate prompts and model responses are never persisted.
CREATE TABLE agent_cross_model_benchmark_runs (
  owner_id TEXT NOT NULL,
  run_day TEXT NOT NULL CHECK (length(run_day) = 10),
  run_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, run_day),
  FOREIGN KEY (owner_id) REFERENCES auth_users(user_id) ON DELETE CASCADE
);
