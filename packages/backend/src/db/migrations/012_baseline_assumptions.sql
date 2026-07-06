-- 012_baseline_assumptions.sql
-- Store a filename reference to the user's baseline assumptions JSON file per room.

ALTER TABLE chat_rooms
  ADD COLUMN IF NOT EXISTS baseline_assumptions_id TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_rooms_baseline_assumptions_id
  ON chat_rooms(baseline_assumptions_id)
  WHERE baseline_assumptions_id IS NOT NULL;
