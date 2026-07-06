-- Migration 011: Singleton Report Cleanup
-- Ensures only ONE report per chat_room_id exists.
-- Step 1: Delete duplicate reports, keeping only the most recent per chat_room_id.
-- Step 2: Add a unique partial index on chat_room_id (allows NULL for reports without a room).

-- Step 1: Remove duplicates — keep only the newest report per chat_room_id
DELETE FROM summary_reports
WHERE id NOT IN (
  SELECT DISTINCT ON (chat_room_id) id
  FROM summary_reports
  WHERE chat_room_id IS NOT NULL
  ORDER BY chat_room_id, created_at DESC
);

-- Step 2: Add UNIQUE partial index (NULLs are not constrained)
CREATE UNIQUE INDEX IF NOT EXISTS idx_summary_reports_unique_room
  ON summary_reports(chat_room_id) WHERE chat_room_id IS NOT NULL;
