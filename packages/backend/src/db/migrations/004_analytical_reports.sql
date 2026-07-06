-- 004_analytical_reports.sql
-- Extend summary_reports with analytical report fields for the Report Engine

ALTER TABLE summary_reports
  ADD COLUMN IF NOT EXISTS room_authority_score SMALLINT DEFAULT 1 CHECK (room_authority_score BETWEEN 1 AND 100),
  ADD COLUMN IF NOT EXISTS truth_quality_index SMALLINT DEFAULT 1 CHECK (truth_quality_index BETWEEN 1 AND 10),
  ADD COLUMN IF NOT EXISTS truth_quality_note TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS delta_analysis JSONB DEFAULT '{"assumptions": []}',
  ADD COLUMN IF NOT EXISTS report_references JSONB DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS is_minimal BOOLEAN DEFAULT FALSE;

-- Index for Highlight Reels feed (chronological ordering, newest first)
CREATE INDEX IF NOT EXISTS idx_summary_reports_created_at ON summary_reports(created_at DESC);
