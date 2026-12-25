-- Private media asset catalog. Objects live in a private R2 bucket.
-- Apply only after creating the D1 database and configuring the Worker binding.
CREATE TABLE IF NOT EXISTS media_assets (
  asset_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 8388608),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_media_assets_owner_created
  ON media_assets (owner_id, created_at DESC);
