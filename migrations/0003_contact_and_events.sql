-- The platform's contact-form table (one row per stored message, payload
-- JSON: message, email, and a hashed-IP metering key) and the measurement
-- kit's event table (browser events; sid only when a consented session
-- sent it — aggregate rows keep it NULL).
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contact_created ON shipsite_contact_messages (created_at);

CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  occurred_at TEXT NOT NULL,
  sid TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_occurred ON shipsite_events (occurred_at);
