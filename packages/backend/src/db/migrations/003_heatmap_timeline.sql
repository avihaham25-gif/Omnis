-- 003_heatmap_timeline.sql
-- Periodic snapshots of heatmap state for timeline feature

CREATE TABLE IF NOT EXISTS heatmap_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    snapshot_time TIMESTAMP WITH TIME ZONE NOT NULL,
    data JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_heatmap_snapshots_time ON heatmap_snapshots(snapshot_time DESC);

-- Track opinion direction changes per sub-topic (for wave texture trigger)
ALTER TABLE sub_topics ADD COLUMN IF NOT EXISTS opinion_change_count INTEGER DEFAULT 0;
ALTER TABLE sub_topics ADD COLUMN IF NOT EXISTS last_opinion_change TIMESTAMP WITH TIME ZONE;
