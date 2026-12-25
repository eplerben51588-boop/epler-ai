-- Private, owner-scoped profile references are separate from OAuth-connected accounts.
CREATE TABLE IF NOT EXISTS account_profile_references (
  profile_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  account_label TEXT NOT NULL,
  profile_url TEXT,
  email_address TEXT,
  status TEXT NOT NULL DEFAULT 'saved_unverified' CHECK (status IN ('saved_unverified','connected')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (profile_url IS NOT NULL OR email_address IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_account_profile_references_owner
  ON account_profile_references(owner_id, provider, created_at);
