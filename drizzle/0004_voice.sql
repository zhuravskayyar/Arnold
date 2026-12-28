-- Private generated speech, durable only after the referenced R2 object exists.
CREATE TABLE IF NOT EXISTS voice_clips (
  id TEXT PRIMARY KEY NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  duration_ms INTEGER NOT NULL CHECK(duration_ms BETWEEN 100 AND 240000),
  size_bytes INTEGER NOT NULL CHECK(size_bytes BETWEEN 1 AND 262144),
  sha256 TEXT NOT NULL CHECK(length(sha256)=64),
  source_sha256 TEXT NOT NULL CHECK(length(source_sha256)=64),
  created_at INTEGER NOT NULL
);
