-- Durable media render job state. Provider submission remains disabled until
-- an authenticated provider adapter and Queue/Workflow consumer are configured.
CREATE TABLE IF NOT EXISTS media_jobs (
  job_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  campaign_id TEXT,
  provider TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('image-generation', 'video-generation', 'audio-generation')),
  status TEXT NOT NULL CHECK (status IN ('queued', 'submitted', 'processing', 'succeeded', 'failed', 'cancelled')),
  idempotency_key TEXT NOT NULL,
  request_json TEXT NOT NULL,
  result_json TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_media_jobs_owner_created
  ON media_jobs (owner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_media_jobs_status_updated
  ON media_jobs (status, updated_at);
