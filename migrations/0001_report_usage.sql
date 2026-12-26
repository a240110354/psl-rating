-- Metering rows for the written report: one row per generated report, so the
-- anonymous daily allowance (1/day hard cap) and the per-IP rate limit can be
-- counted with one indexed query each (backend contract 0001_report_usage).
CREATE TABLE IF NOT EXISTS report_usage (
  id TEXT PRIMARY KEY,
  visitor_id TEXT,
  ip_hash TEXT,
  day TEXT NOT NULL,
  report_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_report_usage_visitor_day ON report_usage (visitor_id, day);
CREATE INDEX IF NOT EXISTS idx_report_usage_ip_created ON report_usage (ip_hash, created_at);
