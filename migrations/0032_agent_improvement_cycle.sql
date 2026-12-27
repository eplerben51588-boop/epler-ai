-- Owner-controlled, auditable improvement proposals. This table never executes code or deploys changes.
CREATE TABLE agent_improvement_proposals (
  proposal_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  weakness TEXT NOT NULL CHECK (length(weakness) BETWEEN 1 AND 1000),
  proposed_change TEXT NOT NULL CHECK (length(proposed_change) BETWEEN 1 AND 2000),
  acceptance_criteria TEXT NOT NULL CHECK (length(acceptance_criteria) BETWEEN 1 AND 1000),
  test_evidence TEXT CHECK (test_evidence IS NULL OR length(test_evidence) <= 2000),
  status TEXT NOT NULL CHECK (status IN ('draft','approved','testing','retained','rejected','rolled_back')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES auth_users(user_id) ON DELETE CASCADE
);
CREATE INDEX idx_agent_improvement_owner_updated
  ON agent_improvement_proposals(owner_id, updated_at DESC);
