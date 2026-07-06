-- 006_knowledge_base_upgrade.sql
-- Knowledge Base Upgrade: add authority/discussion ratings, source links, and assumptions document link

ALTER TABLE summary_reports
  ADD COLUMN IF NOT EXISTS authority_rating SMALLINT DEFAULT NULL
    CHECK (authority_rating IS NULL OR (authority_rating BETWEEN 1 AND 10)),
  ADD COLUMN IF NOT EXISTS discussion_rating SMALLINT DEFAULT NULL
    CHECK (discussion_rating IS NULL OR (discussion_rating BETWEEN 1 AND 10)),
  ADD COLUMN IF NOT EXISTS source_links JSONB DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS assumptions_document_link TEXT DEFAULT NULL;

-- Index for hierarchical queries (super_topic + sub_topic + date)
CREATE INDEX IF NOT EXISTS idx_summary_reports_hierarchy
  ON summary_reports(super_topic_id, sub_topic_id, created_at DESC);

-- Full-text search index on conclusions (for search API)
CREATE INDEX IF NOT EXISTS idx_summary_reports_conclusions_gin
  ON summary_reports USING gin (to_tsvector('simple', conclusions::text));
