-- Owner-scoped audit history for actual EPLER agent tool executions.
-- Store metadata only; never persist prompts, raw tool arguments, or result contents.
CREATE TABLE IF NOT EXISTS agent_execution_log (
  execution_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  tool_name TEXT NOT NULL CHECK (tool_name IN ('calculator','unit_converter','current_time','text_stats','wikipedia_search','public_research_search','file_read')),
  status TEXT NOT NULL CHECK (status IN ('succeeded','failed')),
  duration_ms INTEGER NOT NULL DEFAULT 0 CHECK (duration_ms >= 0 AND duration_ms <= 120000),
  created_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES auth_users(user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_agent_execution_owner_created
  ON agent_execution_log(owner_id, created_at DESC);
