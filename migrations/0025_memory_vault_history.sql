-- Owner-scoped Memory Vault version history and user-selected retention policy.
CREATE TABLE IF NOT EXISTS user_memory_revisions (
  revision_id TEXT PRIMARY KEY,
  memory_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  event TEXT NOT NULL CHECK (event IN ('updated','deleted','before_restore')),
  category TEXT NOT NULL CHECK (category IN ('profile','preference','project','note')),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 4000),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_memory_revisions_owner_memory_time
  ON user_memory_revisions(owner_id, memory_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_memory_settings (
  owner_id TEXT PRIMARY KEY,
  revision_limit INTEGER NOT NULL DEFAULT 20 CHECK (revision_limit IN (5,10,20,50,100)),
  retention_days INTEGER NOT NULL DEFAULT 0 CHECK (retention_days IN (0,30,90,365)),
  updated_at TEXT NOT NULL
);
