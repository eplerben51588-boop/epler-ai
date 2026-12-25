-- Execution metadata for approved campaigns. Apply after migrations 0001-0005.
-- Scheduling records are created only after a separate owner "Queue campaign" action.
ALTER TABLE social_campaigns ADD COLUMN execution_status TEXT NOT NULL DEFAULT 'not_started'
  CHECK (execution_status IN ('not_started','queued','running','paused','cancelled','completed','failed'));
ALTER TABLE social_campaigns ADD COLUMN execution_started_at TEXT;
ALTER TABLE social_campaigns ADD COLUMN execution_completed_at TEXT;
ALTER TABLE social_campaign_posts ADD COLUMN selected_connection_id TEXT;
CREATE INDEX IF NOT EXISTS idx_campaign_posts_connection
  ON social_campaign_posts(owner_id, selected_connection_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_campaign_jobs_campaign_status
  ON campaign_jobs(owner_id, campaign_id, status, available_at);
