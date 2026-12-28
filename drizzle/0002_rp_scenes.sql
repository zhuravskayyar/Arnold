CREATE TABLE IF NOT EXISTS rp_scenes (
  id TEXT PRIMARY KEY NOT NULL,
  topic TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  roles TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  starts_at INTEGER,
  ends_at INTEGER,
  duration_ms INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS rp_scene_start ON rp_scenes(starts_at) WHERE starts_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS rp_scene_queue ON rp_scenes(starts_at, created_at, id);
CREATE TABLE IF NOT EXISTS rp_presence (
  slot INTEGER PRIMARY KEY CHECK(slot=1),
  last_seen INTEGER NOT NULL
);
