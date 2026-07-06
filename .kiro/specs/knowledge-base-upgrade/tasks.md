# Implementation Plan: Knowledge Base Upgrade

## Overview

שדרוג ארכיטקטורת "מאגר הידע" — שינוי שם, הרחבת מודל נתונים (ratings, source links), שירות לוקליזציה, ו-API היררכי עם חיפוש ופגינציה. Implementation uses TypeScript across the monorepo (packages/backend with Express + PostgreSQL, packages/frontend with React).

## Tasks

- [x] 1. Rename "מאגר ידע" to "מאגר הידע" across the codebase
  - [x] 1.1 Replace all occurrences of "מאגר ידע" with "מאגר הידע" in frontend source files
    - Update `packages/frontend/src/layouts/AppLayout.tsx` navigation label
    - Update `packages/frontend/src/pages/KnowledgePage.tsx` heading text
    - Update any other frontend components, constants, or config files containing the old string
    - Update frontend test assertions (e.g., `packages/frontend/__tests__/App.test.tsx`)
    - _Requirements: 1.1, 1.3_

  - [x] 1.2 Replace all occurrences of "מאגר ידע" with "מאגר הידע" in backend source files
    - Update backend route comments, log messages, and response strings in `packages/backend/src/routes/knowledge.ts`
    - Search all backend services for occurrences
    - Do NOT modify historical migration files
    - _Requirements: 1.2, 1.3_

  - [x] 1.3 Verify rename completeness and run existing test suites
    - Run `grep -r "מאגר ידע"` to confirm no remaining occurrences (except migrations and spec docs)
    - Run `vitest --run` in packages/backend to confirm all 359+ tests pass
    - Run frontend tests to confirm no regressions
    - _Requirements: 1.3, 1.4_

- [x] 2. Database migration and data model extension
  - [x] 2.1 Create migration 006_knowledge_base_upgrade.sql
    - Add `authority_rating SMALLINT` with CHECK constraint (1-10 or NULL)
    - Add `discussion_rating SMALLINT` with CHECK constraint (1-10 or NULL)
    - Add `source_links JSONB DEFAULT '[]'`
    - Add `assumptions_document_link TEXT DEFAULT NULL`
    - Create index `idx_summary_reports_hierarchy` on (super_topic_id, sub_topic_id, created_at DESC)
    - Create GIN index `idx_summary_reports_conclusions_gin` for full-text search on conclusions
    - File: `packages/backend/src/db/migrations/006_knowledge_base_upgrade.sql`
    - _Requirements: 2.1, 3.1, 4.1, 5.1_

  - [x] 2.2 Update TypeScript types for SummaryReport
    - Add `authorityRating`, `discussionRating`, `sourceLinks`, `assumptionsDocumentLink` to the SummaryReport interface
    - Add rating validation utility function (accepts only integers 1-10)
    - _Requirements: 2.1, 2.3, 3.1, 3.3_

- [x] 3. Implement URL utilities service
  - [x] 3.1 Create `packages/backend/src/services/url-utils.ts`
    - Implement `extractUrls(messages: ProcessedMessage[]): string[]` — extract all HTTP/HTTPS URLs from message text
    - Implement `filterValidUrls(urls: string[]): string[]` — keep only valid http/https URLs, preserve order
    - Implement `isValidUrl(url: string): boolean` — validate single URL
    - _Requirements: 4.2, 4.3, 4.4_

  - [ ]* 3.2 Write property tests for URL utilities
    - **Property 4: URL extraction captures all valid URLs from messages**
    - **Property 5: URL filtering preserves valid URLs and removes invalid ones**
    - **Validates: Requirements 4.1, 4.2, 4.3, 4.4**
    - Use `fc.webUrl()` and `fc.string()` generators for mixed content
    - File: `packages/backend/__tests__/url-utils.property.test.ts`

- [x] 4. Implement LocalizationService
  - [x] 4.1 Create `packages/backend/src/services/localization.ts`
    - Implement `detectLanguage(acceptLanguageHeader: string | undefined): SupportedLanguage`
    - Define `SupportedLanguage` type: 'he' | 'en' | 'ar' | 'ru' | 'fr' | 'es' | 'de'
    - Parse Accept-Language per RFC 7231: split by comma, extract primary subtag and q-value
    - Sort by q-value descending (tie-break: appearance order)
    - Select first supported language, fallback to "he"
    - _Requirements: 6.1, 6.2, 6.3, 6.5, 6.6_

  - [ ]* 4.2 Write property tests for LocalizationService
    - **Property 6: Accept-Language parsing and fallback**
    - **Validates: Requirements 6.1, 6.2, 6.3, 6.5, 6.6**
    - Use `fc.array(fc.record({ lang: fc.string(), q: fc.float({min:0, max:1}) }))` formatted as Accept-Language header
    - Test edge cases: empty header, undefined, invalid formats, unsupported languages
    - File: `packages/backend/__tests__/localization.property.test.ts`

- [x] 5. Extend SummaryGenerator with new ratings and localization
  - [x] 5.1 Implement authority_rating computation in summary-generator.ts
    - Compute from average of participant sub-topic star ratings × 2, clamped to 1-10
    - Integrate with existing `buildParticipantRatings` / `intensityToStars` functions
    - _Requirements: 2.2_

  - [x] 5.2 Implement discussion_rating computation in summary-generator.ts
    - Compute using weighted formula: diversity(30%) + depth(40%) + consensus(30%) → scale to 1-10
    - diversity = min(uniqueSenders / 5, 1)
    - depth = min(avgMessageLength / 100, 1)
    - consensus = consensusLevel / 100
    - _Requirements: 3.2_

  - [x] 5.3 Integrate localization and source extraction into generateReport
    - Accept `acceptLanguage` parameter in `generateReport()`
    - Call `LocalizationService.detectLanguage()` and pass language to `generateConclusions()`
    - Call `extractUrls()` on messages and store in `source_links`
    - Resolve `assumptions_document_link` from sub-topic data
    - _Requirements: 4.2, 5.2, 5.3, 6.4_

  - [ ]* 5.4 Write property tests for rating computations
    - **Property 1: Rating validation accepts only 1-10**
    - **Property 2: Authority rating computation correctness**
    - **Property 3: Discussion rating computation correctness**
    - **Validates: Requirements 2.1, 2.2, 2.3, 3.1, 3.2, 3.3**
    - Use `fc.integer()` for validation, `fc.array(fc.integer({min:0, max:5}))` for authority
    - File: `packages/backend/__tests__/ratings.property.test.ts`

- [x] 6. Checkpoint — Core logic complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Rewrite Knowledge API router to hierarchical format
  - [x] 7.1 Implement hierarchical grouping logic
    - Create helper function to group flat report rows into `SuperTopicGroup[] > SubTopicGroup[] > ReportSummary[]`
    - Sort super_topics alphabetically by name, sub_topics alphabetically by name, reports by created_at DESC
    - Exclude empty super_topic/sub_topic nodes
    - _Requirements: 7.1, 7.2_

  - [x] 7.2 Rewrite `GET /api/reports` with hierarchical response and pagination
    - Accept query params: `superTopicId`, `subTopicId`, `page` (default 1)
    - Validate UUID format for topic IDs (regex), return 400 on invalid
    - Return 200 with empty `superTopics: []` for non-existent IDs
    - Apply pagination (page size 20) across total reports, return `page`, `pageSize`, `hasMore`
    - JOIN with super_topics and sub_topics tables for names
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7_

  - [x] 7.3 Implement `GET /api/reports/search` endpoint
    - Accept query params: `query`, `superTopicId` (optional), `page`
    - Case-insensitive substring search on conclusions and sub_topic name
    - Return empty search → all reports (no filter)
    - Return results in hierarchical format
    - Validate UUID format for superTopicId
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5_

  - [x] 7.4 Update `GET /api/reports/:id` to include new extended fields
    - Return `authority_rating`, `discussion_rating`, `source_links`, `assumptions_document_link`
    - _Requirements: 2.4, 3.4, 4.5, 5.4_

  - [ ]* 7.5 Write property tests for hierarchical grouping, filters, pagination, and search
    - **Property 7: Hierarchical grouping correctness**
    - **Property 8: Super-topic filter correctness**
    - **Property 9: Sub-topic filter correctness**
    - **Property 10: Pagination correctness**
    - **Property 11: Search returns only matching results**
    - **Property 12: Search respects topic filter**
    - **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 8.1, 8.2, 8.5**
    - File: `packages/backend/__tests__/knowledge-api.property.test.ts`

- [x] 8. Update frontend to consume hierarchical API
  - [x] 8.1 Update KnowledgePage to render hierarchical topic structure
    - Fetch from new `GET /api/reports` and render super_topic > sub_topic > report cards
    - Add super_topic filter UI (dropdown or sidebar)
    - Add search input calling `GET /api/reports/search`
    - Add pagination controls using `page` and `hasMore`
    - _Requirements: 7.1, 7.2, 8.1_

  - [x] 8.2 Update ReportDetailPage to display new fields
    - Display `authority_rating` and `discussion_rating` as visual indicators
    - Render `source_links` as clickable list of external links
    - Render `assumptions_document_link` as a link (if not null)
    - _Requirements: 2.4, 3.4, 4.5, 5.4_

- [x] 9. Final checkpoint — Full integration verification
  - Ensure all tests pass, ask the user if questions arise.
  - Verify no remaining "מאגר ידע" occurrences (except migrations/spec docs)
  - Confirm hierarchical API returns correct structure with real data

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from the design document using fast-check
- Unit tests validate specific examples and edge cases
- The project already has fast-check installed in devDependencies
- All property tests should use the tag format: `Feature: knowledge-base-upgrade, Property {N}: {title}`

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "2.1"] },
    { "id": 1, "tasks": ["1.3", "2.2", "3.1", "4.1"] },
    { "id": 2, "tasks": ["3.2", "4.2", "5.1", "5.2"] },
    { "id": 3, "tasks": ["5.3", "5.4"] },
    { "id": 4, "tasks": ["7.1"] },
    { "id": 5, "tasks": ["7.2", "7.3", "7.4"] },
    { "id": 6, "tasks": ["7.5"] },
    { "id": 7, "tasks": ["8.1", "8.2"] }
  ]
}
```
