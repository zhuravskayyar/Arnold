-- Only one current display, not a browsing history. Replaced on every approved observation.
CREATE TABLE IF NOT EXISTS office_monitor (
  slot INTEGER PRIMARY KEY CHECK (slot=1),
  job_id TEXT NOT NULL REFERENCES office_jobs(id),
  role TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  summary TEXT NOT NULL,
  screenshot TEXT,
  observed_at TEXT NOT NULL
);
--> statement-breakpoint
-- Short-lived, content-free replay receipts; never store past URLs or image data here.
CREATE TABLE IF NOT EXISTS office_monitor_receipts (
  job_id TEXT NOT NULL REFERENCES office_jobs(id),
  role TEXT NOT NULL,
  request_id TEXT NOT NULL,
  op TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (job_id,role,request_id)
);
