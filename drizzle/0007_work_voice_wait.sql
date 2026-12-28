-- Optional bounded voice rendezvous for real reports with pre-rendered audio.
-- Existing messages keep NULL and play/display without the new waiting policy.
ALTER TABLE office_messages ADD COLUMN voice_wait_until INTEGER CHECK(voice_wait_until IS NULL OR (typeof(voice_wait_until)='integer' AND voice_wait_until>0));
