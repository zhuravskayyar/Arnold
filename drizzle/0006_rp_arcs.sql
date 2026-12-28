-- Additive ordered fictional series, without changing any existing RP record.
ALTER TABLE rp_scenes ADD COLUMN arc_key TEXT CHECK(arc_key IS NULL OR length(arc_key) BETWEEN 1 AND 64);
--> statement-breakpoint
ALTER TABLE rp_scenes ADD COLUMN episode_index INTEGER CHECK(episode_index IS NULL OR (typeof(episode_index)='integer' AND episode_index BETWEEN 1 AND 12));
--> statement-breakpoint
ALTER TABLE rp_scenes ADD COLUMN episode_count INTEGER CHECK(
 (arc_key IS NULL AND episode_index IS NULL AND episode_count IS NULL)
 OR (arc_key IS NOT NULL AND episode_index IS NOT NULL AND typeof(episode_count)='integer' AND episode_count BETWEEN 2 AND 12 AND episode_index<=episode_count)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS rp_arc_episode ON rp_scenes(arc_key,episode_index) WHERE arc_key IS NOT NULL;
