CREATE TABLE IF NOT EXISTS media_image_generation_usage (
  owner_id TEXT NOT NULL,
  usage_date TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0 CHECK (request_count >= 0 AND request_count <= 5),
  PRIMARY KEY (owner_id, usage_date)
);

CREATE INDEX IF NOT EXISTS idx_media_image_generation_usage_date
  ON media_image_generation_usage (usage_date);
