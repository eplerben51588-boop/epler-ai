-- Campaign plans, per-platform post state, and OAuth connection references.
-- Apply only after creating the D1 database and configuring its binding.
-- Never store raw OAuth access/refresh tokens in these tables.

CREATE TABLE IF NOT EXISTS social_connections (
  connection_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('facebook', 'tiktok', 'threads', 'instagram')),
  platform_account_id TEXT NOT NULL,
  account_label TEXT NOT NULL,
  token_vault_reference TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('connected', 'expired', 'revoked', 'needs_reauthorization')),
  connected_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, platform, platform_account_id)
);
CREATE INDEX IF NOT EXISTS idx_social_connections_owner
  ON social_connections (owner_id, status);

CREATE TABLE IF NOT EXISTS social_campaigns (
  campaign_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  niche TEXT NOT NULL,
  niche_auto_selected INTEGER NOT NULL DEFAULT 0 CHECK (niche_auto_selected IN (0, 1)),
  start_date TEXT NOT NULL,
  end_date_inclusive TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  videos_per_day INTEGER NOT NULL DEFAULT 3 CHECK (videos_per_day = 3),
  total_videos INTEGER NOT NULL CHECK (total_videos > 0),
  platform_list_json TEXT NOT NULL,
  approval_status TEXT NOT NULL CHECK (approval_status IN ('draft', 'awaiting_approval', 'approved', 'rejected', 'cancelled')),
  generation_budget_minor INTEGER,
  currency_code TEXT,
  approved_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (generation_budget_minor IS NULL OR generation_budget_minor >= 0)
);
CREATE INDEX IF NOT EXISTS idx_social_campaigns_owner_created
  ON social_campaigns (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS social_campaign_posts (
  post_id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES social_campaigns(campaign_id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  day_number INTEGER NOT NULL CHECK (day_number > 0),
  video_number INTEGER NOT NULL CHECK (video_number BETWEEN 1 AND 3),
  platform TEXT NOT NULL CHECK (platform IN ('facebook', 'tiktok', 'threads', 'instagram')),
  scheduled_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('planned', 'ready', 'publishing', 'published', 'failed', 'unknown', 'cancelled')),
  generated_asset_id TEXT,
  platform_post_id TEXT,
  permalink TEXT,
  cleanup_status TEXT NOT NULL DEFAULT 'retained' CHECK (cleanup_status IN ('retained', 'eligible', 'deleted')),
  idempotency_key TEXT NOT NULL,
  last_error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, idempotency_key),
  UNIQUE (campaign_id, day_number, video_number, platform)
);
CREATE INDEX IF NOT EXISTS idx_campaign_posts_due
  ON social_campaign_posts (status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_campaign_posts_owner
  ON social_campaign_posts (owner_id, campaign_id, scheduled_at);

CREATE TABLE IF NOT EXISTS social_publish_audit (
  audit_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  post_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  event_metadata_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_social_publish_audit_owner
  ON social_publish_audit (owner_id, created_at DESC);
