# Implementation Plan: Discussion Summary Report Engine

## Overview

This plan replaces the existing `summary-generator.ts` with a comprehensive analytical report engine. Implementation proceeds in logical phases: database schema and interfaces first, then the core ReportEngine service (Room Authority Score, conclusions, Truth Quality Index, Delta Analysis, references), followed by ChatRoomManager integration with snapshot logic, the Highlight Reels API/feed, and finally the frontend report display components. TypeScript is the implementation language across backend (Node/Express) and frontend (React).

## Tasks

- [x] 1. Database migration and shared interfaces
  - [x] 1.1 Create the database migration for analytical report fields
    - Create `packages/backend/src/db/migrations/004_analytical_reports.sql`
    - Add columns to `summary_reports`: `room_authority_score` (SMALLINT, CHECK 1-100), `truth_quality_index` (SMALLINT, CHECK 1-10), `truth_quality_note` (TEXT), `delta_analysis` (JSONB), `report_references` (JSONB), `is_minimal` (BOOLEAN)
    - Create index `idx_summary_reports_created_at` on `created_at DESC`
    - _Requirements: 8.1, 8.2, 8.4_

  - [x] 1.2 Define TypeScript interfaces for the report engine
    - Create `packages/backend/src/services/report-engine.ts` with interfaces: `RoomDataSnapshot`, `AnalyticalReport`, `DeltaAnalysis`, `AssumptionDelta`, `ReportReference`
    - Export function signatures: `generateAnalyticalReport`, `calculateRoomAuthorityScore`, `generateConclusions`, `calculateTruthQualityIndex`, `generateDeltaAnalysis`, `findRelevantReferences`
    - Add helper type `HighlightCard` for the Highlight Reels feed
    - _Requirements: 2.1, 3.1, 4.1, 5.1, 6.1, 7.1_

- [x] 2. Core computation: Room Authority Score and duration
  - [x] 2.1 Implement `calculateRoomAuthorityScore` function
    - Implement weighted average formula: `R_weighted = Σ(R_i × W_i) / Σ(W_i)` where `W_i = R_i²`
    - Return 1 when all scores are 0 (division by zero guard)
    - For single participant, return `Math.max(score, 1)`
    - Clamp result to integer in range [1, 100]
    - _Requirements: 2.1, 2.2, 2.3, 2.4_

  - [ ]* 2.2 Write property tests for Room Authority Score (Properties 1, 2)
    - **Property 1: Room Authority Score formula correctness** — For any non-empty array of 1-5 participant scores in [0, 100], the result equals `Σ(R_i³) / Σ(R_i²)` clamped to [1, 100], with denominator-zero returning 1
    - **Property 2: Room Authority Score range invariant** — Result is always an integer in [1, 100]
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.4**
    - Test file: `packages/backend/__tests__/room-authority-score.test.ts`

  - [x] 2.3 Implement `calculateDuration` helper function
    - Calculate duration between start and end timestamps
    - Round to whole minutes: `Math.ceil` when fractional seconds > 30, `Math.round` otherwise
    - Export from `report-engine.ts`
    - _Requirements: 3.3_

  - [ ]* 2.4 Write property test for duration rounding (Property 4)
    - **Property 4: Duration rounding rule** — For any pair of timestamps (end > start), result matches the specified rounding rule
    - **Validates: Requirements 3.3**
    - Test file: `packages/backend/__tests__/report-engine.test.ts`

  - [x] 2.5 Implement `countActiveParticipants` helper function
    - Count unique `senderAlias` values from processed messages array
    - Exclude participants who joined but never sent a message
    - _Requirements: 3.4_

  - [ ]* 2.6 Write property test for participant counting (Property 10)
    - **Property 10: Participant count equals unique message senders** — For any messages array, participant count equals number of unique `senderAlias` values in messages
    - **Validates: Requirements 3.4**
    - Test file: `packages/backend/__tests__/report-engine.test.ts`

- [x] 3. Checkpoint - Core computations
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. AI-powered analysis: Conclusions and Truth Quality Index
  - [x] 4.1 Implement `generateConclusions` function
    - Call Ollama (llama3) via existing `ollamaChat()` client with a prompt requesting exactly 5 concise Hebrew conclusions
    - Filter noise (social messages, off-topic) by instructing the AI prompt
    - Enforce each conclusion is a single sentence, professional tone, data-driven
    - Implement 30-second timeout per AI call
    - _Requirements: 4.1, 4.2, 4.3, 4.4_

  - [x] 4.2 Implement statistical fallback for conclusions
    - When Ollama is unavailable or returns invalid response, use keyword frequency analysis and recurring sentence extraction
    - Generate 5 fallback conclusions from processed messages
    - _Requirements: 4.5_

  - [ ]* 4.3 Write property test for conclusions count (Property 8)
    - **Property 8: Conclusions count exactness** — For any snapshot with ≥3 messages, the report contains exactly 5 non-empty string conclusions
    - **Validates: Requirements 4.1**
    - Test file: `packages/backend/__tests__/report-engine.test.ts`

  - [x] 4.4 Implement `calculateTruthQualityIndex` function
    - Query prior reports from same sub-topic in `summary_reports`
    - Weigh two factors: (a) alignment with prior reports' conclusions, (b) current room authority score
    - Return score clamped to integer [1, 10]
    - When no prior reports exist, base solely on room authority score and set note to "אין נתוני הצלבה זמינים"
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

  - [ ]* 4.5 Write property test for Truth Quality Index range (Property 3)
    - **Property 3: Truth Quality Index range invariant** — For any combination of authority score [1, 100] and prior report count [0, N], result is an integer in [1, 10]
    - **Validates: Requirements 5.2**
    - Test file: `packages/backend/__tests__/report-engine.test.ts`

- [x] 5. AI-powered analysis: Delta Analysis and References
  - [x] 5.1 Implement `generateDeltaAnalysis` function
    - Compare conclusions against the room's system prompt (initial assumptions) via Ollama (llama3)
    - Classify each assumption as 'challenged', 'updated', or 'validated'
    - Generate explanation (up to 3 sentences) for 'challenged' and 'updated'; null for 'validated'
    - Include link to the original system prompt document
    - _Requirements: 6.1, 6.2, 6.3, 6.4_

  - [ ]* 5.2 Write property test for Delta Analysis structure (Property 6)
    - **Property 6: Delta Analysis structural integrity** — Every assumption is classified as exactly one category; 'challenged'/'updated' have non-empty explanation; 'validated' has null explanation
    - **Validates: Requirements 6.2, 6.3**
    - Test file: `packages/backend/__tests__/report-engine.test.ts`

  - [x] 5.3 Implement `findRelevantReferences` function
    - Query up to 5 prior reports from the same sub-topic ordered by relevance
    - Build reference objects with title (sub-topic + date) and link (`/api/reports/{id}`)
    - Return empty array with appropriate message when no prior reports exist
    - _Requirements: 7.1, 7.2, 7.3_

  - [ ]* 5.4 Write property test for references bounds (Property 7)
    - **Property 7: References bounded with valid structure** — References array has 0-5 entries, each with non-empty title and link matching `/api/reports/{uuid}`
    - **Validates: Requirements 7.1, 7.2**
    - Test file: `packages/backend/__tests__/report-engine.test.ts`

- [x] 6. Report orchestrator and minimal report logic
  - [x] 6.1 Implement `generateAnalyticalReport` main orchestrator
    - Coordinate all sub-components: authority score, conclusions, TQI, delta, references
    - Implement 60-second total timeout with `Promise.race` and partial report fallback
    - Handle graceful degradation levels: full → partial AI → no AI → minimal
    - Build complete `AnalyticalReport` object and persist to PostgreSQL
    - Update consensus stats for the sub-topic in knowledge base
    - _Requirements: 1.1, 1.3, 8.1, 8.3_

  - [x] 6.2 Implement minimal report path for short discussions
    - When message count < 3, generate metadata-only report with `is_minimal = true`
    - Skip analytical core (no conclusions, no delta, default TQI)
    - _Requirements: 1.4_

  - [ ]* 6.3 Write property test for minimal report threshold (Property 5)
    - **Property 5: Minimal report threshold** — For any snapshot with <3 messages, report has `is_minimal = true` and no AI-generated content
    - **Validates: Requirements 1.4**
    - Test file: `packages/backend/__tests__/report-engine.test.ts`

- [x] 7. Checkpoint - Report engine complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. ChatRoomManager integration and room snapshot
  - [x] 8.1 Implement `snapshotRoomData` function in ChatRoomManager
    - Capture messages, aliases, system prompt, and room metadata from Redis before cleanup
    - Return `RoomDataSnapshot` object with all fields needed by the report engine
    - _Requirements: 1.1_

  - [x] 8.2 Modify `leaveRoom` to snapshot before cleanup and trigger report generation
    - When `updatedParticipants.length === 0`, call `snapshotRoomData` before `cleanupRoomData`
    - Close room to new participants immediately
    - Fire-and-forget `generateAnalyticalReport(snapshot)` with error logging
    - Ensure report generation starts within 5 seconds of last user leaving
    - _Requirements: 1.1, 1.2_

  - [ ]* 8.3 Write unit tests for snapshot and room closure integration
    - Test snapshot captures all required fields from Redis
    - Test room is closed immediately without waiting for report
    - Test report generation is triggered asynchronously
    - Test error in report generation does not affect room closure
    - _Requirements: 1.1, 1.2, 1.3_

- [x] 9. Highlight Reels backend: API route and real-time events
  - [x] 9.1 Create Highlight Reels API route
    - Create `packages/backend/src/routes/highlights.ts`
    - Implement `GET /api/highlights?page=1&subTopicId=xxx` returning paginated `HighlightCard` array
    - No authentication required (public API)
    - Order by `created_at DESC` (newest first)
    - _Requirements: 10.1, 10.4, 11.1, 11.2_

  - [x] 9.2 Implement Redis Pub/Sub for new report notifications
    - After report save, publish `new-report` event to Redis channel
    - Payload: `{ reportId, subTopicId, conclusions, roomAuthorityScore, createdAt }`
    - Wire Socket.IO to forward event to connected frontend clients within 10 seconds
    - _Requirements: 10.2_

  - [ ]* 9.3 Write property test for Highlight Reels cards (Property 9)
    - **Property 9: Highlight Reels card generation** — For any non-minimal report, exactly 5 cards are produced with conclusion text, sub-topic name, authority score [1-100], and report link
    - **Validates: Requirements 10.1, 10.3**
    - Test file: `packages/backend/__tests__/highlights-route.test.ts`

  - [ ]* 9.4 Write property test for chronological ordering (Property 13)
    - **Property 13: Highlight Reels chronological ordering** — Cards returned by API are ordered by `createdAt` descending
    - **Validates: Requirements 10.4**
    - Test file: `packages/backend/__tests__/highlights-route.test.ts`

  - [ ]* 9.5 Write unit tests for highlights route
    - Test public access without authentication token
    - Test pagination returns correct page size
    - Test filtering by subTopicId
    - Test empty response when no reports exist
    - _Requirements: 11.1, 11.2_

- [x] 10. Checkpoint - Backend complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Frontend: Report View component
  - [x] 11.1 Create the ReportView component
    - Create `packages/frontend/src/components/Knowledge/ReportView.tsx`
    - Display hierarchical layout: metadata section → conclusions → delta analysis → references
    - Style with Dark Mode theme (dark background, light text, rounded cards)
    - _Requirements: 9.1, 9.6_

  - [x] 11.2 Implement Room Authority Score visual display
    - Render progress bar (1-100) with color coding: green ≥70, orange 40-69, red 1-39
    - Display numeric value alongside the bar
    - _Requirements: 9.2_

  - [x] 11.3 Implement Truth Quality Index display
    - Render numeric score (1-10) with appropriate visual icon
    - Show `truthQualityNote` when present (e.g., "אין נתוני הצלבה זמינים")
    - _Requirements: 9.3_

  - [x] 11.4 Implement conclusions and delta analysis display
    - Render 5 conclusions as bullet points with bold font and clear spacing
    - Render delta analysis with colored category tags: green for 'validated', orange for 'updated', red for 'challenged'
    - Show explanation text for challenged/updated assumptions
    - _Requirements: 9.4, 9.5_

  - [ ]* 11.5 Write property tests for UI color mappings (Properties 11, 12)
    - **Property 11: Authority score color mapping** — Green for ≥70, orange for [40, 69], red for [1, 39]
    - **Property 12: Delta category color mapping** — Green for 'validated', orange for 'updated', red for 'challenged'
    - **Validates: Requirements 9.2, 9.5**
    - Test file: `packages/frontend/src/components/Knowledge/__tests__/ReportView.test.tsx`

  - [ ]* 11.6 Write unit tests for ReportView component
    - Test hierarchical layout renders all sections
    - Test metadata displays correctly (duration, participants, scores)
    - Test references section with links
    - Test Dark Mode styling applied
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_

- [x] 12. Frontend: Highlight Reels feed component
  - [x] 12.1 Create the HighlightReels component
    - Create `packages/frontend/src/components/Dashboard/HighlightReels.tsx`
    - Fetch from `GET /api/highlights` and display conclusion cards
    - Each card shows: conclusion text, sub-topic name, authority score icon, link to full report
    - Order cards chronologically (newest first)
    - _Requirements: 10.1, 10.3, 10.4_

  - [x] 12.2 Implement real-time updates via Socket.IO
    - Listen for `new-report` events and prepend new conclusion cards to the feed
    - Navigate to full report with auto-scroll to relevant conclusion on card click
    - _Requirements: 10.2, 10.5_

  - [ ]* 12.3 Write unit tests for HighlightReels component
    - Test cards render with all required fields
    - Test click navigates to full report page
    - Test new cards appear at top after Socket.IO event
    - Test accessible without authentication
    - _Requirements: 10.1, 10.3, 10.5, 11.1_

- [x] 13. Public API access and report route
  - [x] 13.1 Create public report API endpoint
    - Add `GET /api/reports/:id` to serve full report data without authentication
    - Add `GET /api/reports?subTopicId=xxx&page=1` for listing reports by sub-topic
    - Ensure no auth middleware applied to these routes
    - _Requirements: 11.2, 11.3_

  - [ ]* 13.2 Write unit tests for public report API
    - Test report retrieval without auth token
    - Test listing by sub-topic with pagination
    - Test full report includes all fields (metadata, conclusions, delta, references)
    - _Requirements: 11.2, 11.3_

- [x] 14. Vector Database embedding and semantic search integration
  - [x] 14.1 Create vector embedding service
    - Create `packages/backend/src/services/vector-embedding.ts`
    - Implement `generateReportEmbedding(report: AnalyticalReport): Promise<number[]>` using Ollama embedding model (nomic-embed-text)
    - Compose embedding input from: concatenated conclusions + sub-topic name + super-topic name
    - Include metadata: room_authority_score, truth_quality_index for context
    - Implement graceful fallback: if embedding model unavailable, log error and return null
    - _Requirements: 12.1, 12.2, 12.5_

  - [x] 14.2 Create database migration for vector storage
    - Create `packages/backend/src/db/migrations/005_vector_embeddings.sql`
    - Create table `report_embeddings` with columns: `id` (UUID), `report_id` (FK to summary_reports), `sub_topic_id` (UUID), `embedding` (vector type via pgvector extension), `created_at` (TIMESTAMP)
    - Enable pgvector extension (`CREATE EXTENSION IF NOT EXISTS vector`)
    - Create HNSW index on embedding column for cosine similarity search
    - _Requirements: 12.1, 12.4_

  - [x] 14.3 Implement `storeReportEmbedding` function
    - Insert embedding vector with metadata (report_id, sub_topic_id, created_at) into `report_embeddings`
    - Call this after successful PostgreSQL report save in `generateAnalyticalReport` orchestrator
    - Ensure embedding storage completes within 10 seconds of report save
    - Handle failures gracefully: log error, do not block report completion
    - _Requirements: 12.1, 12.4, 12.5_

  - [x] 14.4 Implement `searchSimilarReports` function for vector similarity search
    - Create `searchSimilarReports(queryEmbedding: number[], subTopicId?: string, limit?: number): Promise<SimilarReport[]>`
    - Query pgvector with cosine similarity, return up to 10 results ranked by similarity score
    - Support optional sub_topic_id filter for combined vector + metadata search
    - Return report_id, similarity_score, and created_at for each result
    - _Requirements: 12.3, 12.6_

  - [x] 14.5 Update `findRelevantReferences` to use vector similarity search
    - Modify existing `findRelevantReferences` (task 5.3) to first attempt vector similarity search
    - Generate embedding for current conclusions, query similar reports, select top 5
    - Fall back to sub-topic-based SQL query if vector search unavailable
    - _Requirements: 12.3, 12.6, 7.1_

  - [x] 14.6 Update `calculateTruthQualityIndex` to use vector similarity search
    - Modify existing `calculateTruthQualityIndex` (task 4.4) to use vector similarity for finding related prior reports
    - Use semantic similarity scores as a factor in TQI calculation
    - Fall back to sub-topic-only approach if vector search unavailable
    - _Requirements: 12.3, 5.1_

  - [x] 14.7 Integrate embedding generation into report orchestrator
    - After successful report save in `generateAnalyticalReport`, call `generateReportEmbedding` then `storeReportEmbedding`
    - Run embedding as async step that does not block report completion or Highlight Reels notification
    - Skip embedding for minimal reports (`is_minimal = true`)
    - _Requirements: 12.1, 12.5_

  - [ ]* 14.8 Write property test for vector embedding integration (Property 14)
    - **Property 14: Embedding generation completeness** — For any non-minimal report saved successfully, an embedding generation attempt SHALL be made within 10 seconds; the embedding vector SHALL be non-empty when the model is available
    - **Validates: Requirements 12.1, 12.2**
    - Test file: `packages/backend/__tests__/vector-embedding.test.ts`

  - [ ]* 14.9 Write unit tests for vector embedding service
    - Test embedding generation with mocked Ollama embedding endpoint
    - Test graceful fallback when Ollama embedding model unavailable
    - Test `searchSimilarReports` returns results ranked by cosine similarity
    - Test metadata filtering (sub_topic_id) combined with vector search
    - Test `storeReportEmbedding` persists embedding with correct metadata
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6_

- [x] 15. Checkpoint - Vector DB integration complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 16. Final checkpoint
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation between phases
- Property tests validate universal correctness properties from the design document
- Unit tests validate specific examples and edge cases
- The existing `summary-generator.ts` is replaced entirely by `report-engine.ts`; call sites in `chat-room-manager.ts` and `chat-events.ts` are updated in task 8
- `fast-check` (v4.8.0) is already in devDependencies and used for property-based testing
- Ollama client (`ollama-client.ts`) already exists and is reused for AI calls
- Vector embedding uses pgvector PostgreSQL extension and Ollama's nomic-embed-text model
- Tasks 14.5 and 14.6 modify functions from tasks 5.3 and 4.4 respectively to add vector search capabilities

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2.1", "2.3", "2.5"] },
    { "id": 2, "tasks": ["2.2", "2.4", "2.6"] },
    { "id": 3, "tasks": ["4.1", "4.2", "4.4"] },
    { "id": 4, "tasks": ["4.3", "4.5", "5.1", "5.3"] },
    { "id": 5, "tasks": ["5.2", "5.4", "6.1", "6.2"] },
    { "id": 6, "tasks": ["6.3", "8.1"] },
    { "id": 7, "tasks": ["8.2"] },
    { "id": 8, "tasks": ["8.3", "9.1", "9.2"] },
    { "id": 9, "tasks": ["9.3", "9.4", "9.5", "14.1", "14.2"] },
    { "id": 10, "tasks": ["14.3", "14.4"] },
    { "id": 11, "tasks": ["14.5", "14.6", "14.7"] },
    { "id": 12, "tasks": ["14.8", "14.9"] },
    { "id": 13, "tasks": ["11.1", "11.2", "11.3", "11.4", "13.1"] },
    { "id": 14, "tasks": ["11.5", "11.6", "12.1", "13.2"] },
    { "id": 15, "tasks": ["12.2", "12.3"] }
  ]
}
```
