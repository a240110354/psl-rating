-- The generated written reports themselves (backend contract 0002_deep_reports).
CREATE TABLE IF NOT EXISTS deep_reports (
  id TEXT PRIMARY KEY,
  visitor_id TEXT,
  score_data TEXT NOT NULL,
  report_text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_deep_reports_visitor ON deep_reports (visitor_id, created_at);
