-- Durable campaign generation/publishing work queue metadata.
-- Apply only after provisioning D1 and configuring the binding.
-- This table does not activate a queue or execute jobs by itself.

CREATE TABLE IF NOT EXISTS campaign_jobs (
  job_id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES social_campaigns(campaign_id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  job_type TEXT NOT NULL CHECK (job_type IN ('generate_video', 'publish_post', 'cleanup_temp_asset')),
  target_post_id TEXT,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'leased', 'retry_wait', 'succeeded', 'failed', 'cancelled')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 10),
  available_at TEXT NOT NULL,
  lease_until TEXT,
  cancellation_requested INTEGER NOT NULL DEFAULT 0 CHECK (cancellation_requested IN (0, 1)),
  idempotency_key TEXT NOT NULL,
  last_error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, idempotency_key),
  FOREIGN KEY (target_post_id) REFERENCES social_campaign_posts(post_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_campaign_jobs_due
  ON campaign_jobs (status, available_at, lease_until);
CREATE INDEX IF NOT EXISTS idx_campaign_jobs_owner
  ON campaign_jobs (owner_id, campaign_id, created_at DESC);

CREATE TABLE IF NOT EXISTS campaign_job_events (
  event_id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES campaign_jobs(job_id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  metadata_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_campaign_job_events_owner
  ON campaign_job_events (owner_id, created_at DESC);
