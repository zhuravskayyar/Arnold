-- Additive migration: pre-existing queued and played scenes keep their exact
-- content, clocks, IDs and position relative to other default-priority scenes.
ALTER TABLE rp_scenes ADD COLUMN priority INTEGER NOT NULL DEFAULT 0
  CHECK(typeof(priority) = 'integer' AND priority BETWEEN 0 AND 10);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS rp_scene_priority_queue
  ON rp_scenes(priority DESC, created_at, id) WHERE starts_at IS NULL;
