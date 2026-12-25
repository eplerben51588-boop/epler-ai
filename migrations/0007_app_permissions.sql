-- User-controlled, short-lived app access grants. Apply after migrations 0001-0006.
-- Requests are pending until an authenticated owner explicitly approves them.
CREATE TABLE IF NOT EXISTS app_permissions (
  permission_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  account_id TEXT NOT NULL,
  data_categories_json TEXT NOT NULL,
  purpose TEXT NOT NULL,
  requested_duration_minutes INTEGER NOT NULL CHECK (requested_duration_minutes BETWEEN 1 AND 10080),
  status TEXT NOT NULL CHECK (status IN ('pending','approved','denied','revoked','expired')),
  permission_version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  approved_at TEXT,
  expires_at TEXT,
  revoked_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_app_permissions_owner_status
  ON app_permissions(owner_id, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_app_permissions_scope
  ON app_permissions(owner_id, provider, account_id, status);

CREATE TABLE IF NOT EXISTS app_permission_tasks (
  task_id TEXT PRIMARY KEY,
  permission_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  permission_version INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running','cancelled','completed','failed')),
  started_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(permission_id) REFERENCES app_permissions(permission_id)
);
CREATE INDEX IF NOT EXISTS idx_app_permission_tasks_active
  ON app_permission_tasks(permission_id, status);

CREATE TABLE IF NOT EXISTS app_permission_audit (
  audit_id TEXT PRIMARY KEY,
  permission_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  event TEXT NOT NULL CHECK (event IN ('requested','approved','denied','revoked','expired')),
  occurred_at TEXT NOT NULL,
  FOREIGN KEY(permission_id) REFERENCES app_permissions(permission_id)
);
CREATE INDEX IF NOT EXISTS idx_app_permission_audit_owner
  ON app_permission_audit(owner_id, occurred_at);
