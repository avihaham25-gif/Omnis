-- 001_initial_schema.sql
-- Initial database schema for Discourse Platform (שיח בין רעיונות)
-- CRITICAL: No PII stored anywhere - full anonymity

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Table: super_topics (נושאי-על)
CREATE TABLE super_topics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    color VARCHAR(7) NOT NULL, -- hex color
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Table: sub_topics (תתי-נושאים)
CREATE TABLE sub_topics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    super_topic_id UUID NOT NULL REFERENCES super_topics(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    consensus_level FLOAT DEFAULT 0.5, -- 0-1
    active_users INTEGER DEFAULT 0,
    open_rooms INTEGER DEFAULT 0,
    is_pulsing BOOLEAN DEFAULT FALSE,
    last_updated TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Table: chat_rooms (metadata only, NO message content stored)
CREATE TABLE chat_rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sub_topic_id UUID NOT NULL REFERENCES sub_topics(id) ON DELETE CASCADE,
    system_prompt JSONB NOT NULL,
    participant_count INTEGER DEFAULT 0,
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'voting', 'closing', 'closed')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    closed_at TIMESTAMP WITH TIME ZONE
);

-- Table: summary_reports (דוחות סיכום)
CREATE TABLE summary_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chat_room_id UUID REFERENCES chat_rooms(id) ON DELETE SET NULL,
    sub_topic_id UUID NOT NULL REFERENCES sub_topics(id) ON DELETE CASCADE,
    super_topic_id UUID NOT NULL REFERENCES super_topics(id) ON DELETE CASCADE,
    start_time TIMESTAMP WITH TIME ZONE NOT NULL,
    end_time TIMESTAMP WITH TIME ZONE NOT NULL,
    duration_minutes INTEGER NOT NULL,
    participant_count INTEGER NOT NULL,
    participant_ratings JSONB NOT NULL, -- [{alias: 1, subTopicStars: 4}, ...]
    conclusions JSONB NOT NULL, -- ["conclusion1", "conclusion2", ...]
    consensus_level FLOAT NOT NULL, -- 0-100
    system_prompt_link VARCHAR(500),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Table: reputation (uses session_hash for anonymity - SHA-256 of token, NOT the token itself)
CREATE TABLE reputation (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_hash VARCHAR(64) NOT NULL, -- SHA-256 hash, NOT the session token
    sub_topic_id UUID NOT NULL REFERENCES sub_topics(id) ON DELETE CASCADE,
    score FLOAT DEFAULT 0 CHECK (score >= 0 AND score <= 100),
    time_spent_minutes INTEGER DEFAULT 0,
    likes_received INTEGER DEFAULT 0,
    votes_received INTEGER DEFAULT 0,
    prompts_approved INTEGER DEFAULT 0,
    last_updated TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(session_hash, sub_topic_id)
);

-- Table: consensus_stats (סטטיסטיקות קונצנזוס)
CREATE TABLE consensus_stats (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sub_topic_id UUID NOT NULL REFERENCES sub_topics(id) ON DELETE CASCADE UNIQUE,
    agreement_percentage FLOAT DEFAULT 50.0,
    total_reports INTEGER DEFAULT 0,
    position_distribution JSONB DEFAULT '{}',
    last_updated TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX idx_sub_topics_super_topic_id ON sub_topics(super_topic_id);
CREATE INDEX idx_chat_rooms_sub_topic_id ON chat_rooms(sub_topic_id);
CREATE INDEX idx_summary_reports_sub_topic_id ON summary_reports(sub_topic_id);
CREATE INDEX idx_summary_reports_super_topic_id ON summary_reports(super_topic_id);
CREATE INDEX idx_reputation_session_hash ON reputation(session_hash);
CREATE INDEX idx_reputation_sub_topic_id ON reputation(sub_topic_id);
