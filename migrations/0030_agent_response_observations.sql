CREATE TABLE agent_response_observations (
  observation_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  response_nonempty INTEGER NOT NULL CHECK (response_nonempty IN (0,1)),
  response_bytes INTEGER NOT NULL CHECK (response_bytes BETWEEN 0 AND 2097152),
  tool_used INTEGER NOT NULL CHECK (tool_used IN (0,1)),
  tool_succeeded INTEGER CHECK (tool_succeeded IN (0,1)),
  research_used INTEGER NOT NULL CHECK (research_used IN (0,1)),
  research_succeeded INTEGER CHECK (research_succeeded IN (0,1)),
  orchestration_used INTEGER NOT NULL CHECK (orchestration_used IN (0,1)),
  created_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES auth_users(user_id) ON DELETE CASCADE
);
CREATE INDEX idx_agent_observations_owner_created
  ON agent_response_observations(owner_id, created_at DESC);
