-- Owner-private office queue. Shared within this one Site; no fabricated activity.
CREATE TABLE IF NOT EXISTS office_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('mira','taras','leia','noks','bit','sova','arnold')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  project TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('queued','running','done','needs_attention','cancelled','failed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  operation_id TEXT NOT NULL,
  UNIQUE (owner_id, request_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS office_jobs_status_created ON office_jobs (status, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS office_jobs_updated ON office_jobs (updated_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS office_workers (
  role TEXT PRIMARY KEY NOT NULL CHECK (role IN ('mira','taras','leia','noks','bit','sova','arnold')),
  status TEXT NOT NULL CHECK (status IN ('idle','running','done','needs_attention','failed')),
  detail TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  stage TEXT CHECK (stage IN ('meeting','work','review')),
  job_id TEXT REFERENCES office_jobs(id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS office_messages (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL REFERENCES office_jobs(id),
  role TEXT NOT NULL CHECK (role IN ('mira','taras','leia','noks','bit','sova','arnold')),
  text TEXT NOT NULL,
  at TEXT NOT NULL,
  external_id TEXT,
  stage TEXT CHECK (stage IN ('meeting','work','review')),
  report_status TEXT CHECK (report_status IN ('running','done','needs_attention','failed')),
  UNIQUE (job_id,role,external_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS office_messages_at ON office_messages (at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS office_messages_job ON office_messages (job_id, at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS office_artifacts (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL REFERENCES office_jobs(id),
  role TEXT NOT NULL CHECK (role IN ('mira','taras','leia','noks','bit','sova','arnold')),
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  at TEXT NOT NULL,
  UNIQUE(job_id,role,title,url)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS office_artifacts_at ON office_artifacts (at DESC);
