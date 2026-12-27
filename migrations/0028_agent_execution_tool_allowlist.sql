-- Extend the metadata-only tool audit allowlist for new deterministic tools.
-- Rebuild the table to update its CHECK constraint without dropping existing audit records.
DROP INDEX IF EXISTS idx_agent_execution_owner_created;
ALTER TABLE agent_execution_log RENAME TO agent_execution_log_previous;
CREATE TABLE agent_execution_log (
  execution_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  tool_name TEXT NOT NULL CHECK (tool_name IN (
    'calculator','unit_converter','current_time','text_stats',
    'percentage','date_difference',
    'wikipedia_search','public_research_search','file_read'
  )),
  status TEXT NOT NULL CHECK (status IN ('succeeded','failed')),
  duration_ms INTEGER NOT NULL DEFAULT 0 CHECK (duration_ms >= 0 AND duration_ms <= 120000),
  created_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES auth_users(user_id) ON DELETE CASCADE
);
INSERT INTO agent_execution_log (execution_id, owner_id, tool_name, status, duration_ms, created_at)
SELECT execution_id, owner_id, tool_name, status, duration_ms, created_at
FROM agent_execution_log_previous;
DROP TABLE agent_execution_log_previous;
CREATE INDEX idx_agent_execution_owner_created
  ON agent_execution_log(owner_id, created_at DESC);
