-- Android Firebase Cloud Messaging device registrations and durable delivery outbox.
CREATE TABLE IF NOT EXISTS market_alert_push_devices (
  device_token TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('android')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_market_alert_push_devices_owner ON market_alert_push_devices(owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS market_alert_push_deliveries (
  alert_id TEXT NOT NULL REFERENCES market_alert_events(alert_id) ON DELETE CASCADE,
  device_token TEXT NOT NULL REFERENCES market_alert_push_devices(device_token) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending','sent','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  last_error TEXT,
  sent_at TEXT,
  PRIMARY KEY(alert_id, device_token)
);
CREATE INDEX IF NOT EXISTS idx_market_alert_push_deliveries_due ON market_alert_push_deliveries(status, next_attempt_at);
