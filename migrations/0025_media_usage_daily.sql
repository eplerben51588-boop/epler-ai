-- Free-plan image generation daily quota. Two low-step image renders per owner per UTC day.
CREATE TABLE IF NOT EXISTS media_usage_daily (
  owner_id TEXT NOT NULL,
  usage_date TEXT NOT NULL,
  image_generations INTEGER NOT NULL DEFAULT 0 CHECK (image_generations >= 0 AND image_generations <= 2),
  PRIMARY KEY (owner_id, usage_date)
);
CREATE INDEX IF NOT EXISTS idx_media_usage_daily_date ON media_usage_daily (usage_date);
