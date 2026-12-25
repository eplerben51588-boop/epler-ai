-- Explicitly user-managed, owner-scoped memory. No automatic ingestion is performed.
CREATE TABLE IF NOT EXISTS user_memory (
  memory_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('profile','preference','project','note')),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 4000),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_memory_owner_updated
  ON user_memory(owner_id, updated_at DESC);
