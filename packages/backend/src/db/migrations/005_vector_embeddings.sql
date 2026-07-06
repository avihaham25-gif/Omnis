-- 005_vector_embeddings.sql
-- Vector embeddings storage for semantic search across summary reports
-- Uses pgvector extension for cosine similarity search

-- Enable pgvector extension for vector data type and similarity operators
CREATE EXTENSION IF NOT EXISTS vector;

-- Table: report_embeddings (vector representations of summary reports)
CREATE TABLE report_embeddings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id UUID NOT NULL REFERENCES summary_reports(id) ON DELETE CASCADE,
    sub_topic_id UUID NOT NULL,
    embedding vector(768) NOT NULL, -- nomic-embed-text outputs 768-dimensional vectors
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- HNSW index for efficient cosine similarity search
CREATE INDEX idx_report_embeddings_embedding ON report_embeddings
    USING hnsw (embedding vector_cosine_ops);

-- Index on sub_topic_id for metadata filtering combined with vector search
CREATE INDEX idx_report_embeddings_sub_topic_id ON report_embeddings(sub_topic_id);
