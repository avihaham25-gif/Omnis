# Design Document: Discussion Summary Report Engine

## Overview

This design replaces the existing basic `summary-generator.ts` with a comprehensive analytical report engine for the Omnis platform. The new engine generates rich reports containing technical metadata, a Room Authority Score, an analytical core with 5 conclusions, a Truth Quality Index, delta analysis from initial assumptions, and linked references to the Knowledge Base. Reports are auto-generated when the last user leaves a chat room and are surfaced in the Highlight Reels feed.

### Key Design Decisions

1. **In-place replacement**: The new `report-engine.ts` replaces `summary-generator.ts` entirely. The existing `generateReport()` call sites in `chat-room-manager.ts` and `chat-events.ts` will invoke the new engine.
2. **Schema migration**: A new PostgreSQL migration extends the `summary_reports` table with columns for `room_authority_score`, `truth_quality_index`, `delta_analysis`, and `references`. This preserves backwards compatibility with existing rows.
3. **Async pipeline**: Report generation runs asynchronously after room closure, matching the existing fire-and-forget pattern. A 60-second timeout guard prevents hung AI calls from blocking the system.
4. **Ollama-first with fallback**: The engine uses the existing `ollamaChat()` client for AI analysis. A statistical keyword-extraction fallback ensures reports are always generated even when the AI is unavailable.
5. **Privacy preserved**: The engine continues to operate only on processed messages (PII already stripped by AI Mediator) and stores only thematic conclusions—no session tokens or participant identities persist.

---

## Architecture

```mermaid
sequenceDiagram
    participant U as Last User
    participant WS as Socket.IO (chat-events)
    participant CRM as ChatRoomManager
    participant RE as ReportEngine
    participant OL as Ollama (llama3)
    participant PG as PostgreSQL
    participant RD as Redis
    participant FE as Frontend (Highlight Reels)

    U->>WS: disconnect / leave-room
    WS->>CRM: leaveRoom(roomId, token)
    CRM->>CRM: updatedParticipants.length === 0
    CRM->>CRM: Snapshot messages + aliases from Redis BEFORE cleanup
    CRM->>CRM: cleanupRoomData(roomId)
    CRM-->>RE: generateAnalyticalReport(snapshot) [async, fire-and-forget]
    RE->>PG: Fetch participant reputation scores
    RE->>RE: Calculate Room Authority Score
    RE->>OL: Generate 5 conclusions
    RE->>PG: Fetch prior reports for sub-topic
    RE->>OL: Calculate Truth Quality Index
    RE->>OL: Generate Delta Analysis
    RE->>PG: INSERT extended summary_report
    RE->>PG: UPDATE consensus_stats
    RE->>RD: PUBLISH 'new-report' event
    RD-->>FE: Real-time Highlight Reels update
```

### Critical Sequencing Change

The current implementation calls `cleanupRoomData()` **before** generating the report, which destroys messages and aliases. The new design **snapshots** all required Redis data (messages, aliases, room metadata) before cleanup, then passes the snapshot to the report engine. This ensures the report has full data while maintaining the existing privacy guarantee that ephemeral data is destroyed promptly.

---

## Components and Interfaces

### 1. ReportEngine (`packages/backend/src/services/report-engine.ts`)

The main orchestrator that replaces `summary-generator.ts`.

```typescript
/** Snapshot of room data captured before Redis cleanup */
export interface RoomDataSnapshot {
  roomId: string;
  subTopicId: string;
  superTopicId: string;
  messages: ProcessedMessage[];
  aliases: Record<string, string>; // sessionToken → aliasNumber
  systemPrompt: SystemPrompt;
  createdAt: string; // ISO timestamp
  participantCount: number; // unique participants who sent messages
}

/** Extended report with all analytical fields */
export interface AnalyticalReport {
  id: string;
  chatRoomId: string;
  subTopicId: string;
  superTopicId: string;
  startTime: Date;
  endTime: Date;
  durationMinutes: number;
  participantCount: number;
  roomAuthorityScore: number; // 1-100
  conclusions: string[]; // exactly 5
  truthQualityIndex: number; // 1-10
  truthQualityNote: string | null; // e.g., "אין נתוני הצלבה זמינים"
  deltaAnalysis: DeltaAnalysis;
  references: ReportReference[];
  consensusLevel: number; // 0-100
  systemPromptLink: string;
  createdAt: Date;
}

export interface DeltaAnalysis {
  assumptions: AssumptionDelta[];
}

export interface AssumptionDelta {
  assumption: string; // original assumption text
  category: 'challenged' | 'updated' | 'validated';
  explanation: string | null; // up to 3 sentences, null for 'validated'
}

export interface ReportReference {
  reportId: string;
  title: string; // sub-topic + date
  link: string; // /api/reports/{id}
}

// Main entry point
export async function generateAnalyticalReport(
  snapshot: RoomDataSnapshot
): Promise<AnalyticalReport>;

// Sub-components (exported for testing)
export function calculateRoomAuthorityScore(
  participantScores: number[]
): number;

export async function generateConclusions(
  messages: ProcessedMessage[],
  systemPrompt: SystemPrompt
): Promise<string[]>;

export async function calculateTruthQualityIndex(
  conclusions: string[],
  subTopicId: string,
  roomAuthorityScore: number
): Promise<{ score: number; note: string | null }>;

export async function generateDeltaAnalysis(
  conclusions: string[],
  systemPrompt: SystemPrompt
): Promise<DeltaAnalysis>;

export async function findRelevantReferences(
  subTopicId: string,
  conclusions: string[]
): Promise<ReportReference[]>;
```

### 2. Updated ChatRoomManager (`chat-room-manager.ts`)

Modified `leaveRoom()` to snapshot data before cleanup:

```typescript
export async function leaveRoom(
  roomId: string,
  sessionToken: SessionToken
): Promise<LeaveRoomResult> {
  // ... existing logic ...

  if (updatedParticipants.length === 0) {
    // SNAPSHOT before cleanup
    const snapshot = await snapshotRoomData(roomId, subTopicId);

    // Close room in PostgreSQL
    await pool.query(/* existing close query */);

    // Destroy ephemeral data
    await cleanupRoomData(roomId);

    // Fire-and-forget: generate analytical report
    if (snapshot) {
      generateAnalyticalReport(snapshot).catch(err => {
        console.error(`[ReportEngine] Generation failed: ${err instanceof Error ? err.name : 'unknown'}`);
      });
    }

    return { roomClosed: true, subTopicId };
  }
  // ...
}
```

### 3. Highlight Reels API (`packages/backend/src/routes/highlights.ts`)

New route for the Highlight Reels feed:

```typescript
// GET /api/highlights?page=1&subTopicId=xxx
// Returns paginated conclusion cards from recent reports
interface HighlightCard {
  id: string; // unique card ID
  reportId: string;
  conclusion: string;
  subTopicName: string;
  superTopicName: string;
  roomAuthorityScore: number;
  createdAt: string;
}
```

### 4. Frontend Components

#### `ReportView` (`packages/frontend/src/components/Knowledge/ReportView.tsx`)
Full report display with hierarchical layout: metadata → conclusions → delta → references.

#### `HighlightReels` (`packages/frontend/src/components/Dashboard/HighlightReels.tsx`)
Feed component on the main page showing conclusion cards with real-time updates via Socket.IO.

---

## Data Models

### PostgreSQL Schema Extension (Migration `004_analytical_reports.sql`)

```sql
-- Extend summary_reports with analytical fields
ALTER TABLE summary_reports
  ADD COLUMN room_authority_score SMALLINT DEFAULT 1 CHECK (room_authority_score BETWEEN 1 AND 100),
  ADD COLUMN truth_quality_index SMALLINT DEFAULT 1 CHECK (truth_quality_index BETWEEN 1 AND 10),
  ADD COLUMN truth_quality_note TEXT DEFAULT NULL,
  ADD COLUMN delta_analysis JSONB DEFAULT '{"assumptions": []}',
  ADD COLUMN report_references JSONB DEFAULT '[]',
  ADD COLUMN is_minimal BOOLEAN DEFAULT FALSE;

-- Index for Highlight Reels feed (chronological, filterable by sub-topic)
CREATE INDEX idx_summary_reports_created_at ON summary_reports(created_at DESC);
-- The idx_summary_reports_sub_topic_id index already exists from 001
```

### DeltaAnalysis JSON Structure

```json
{
  "assumptions": [
    {
      "assumption": "הנחה: הסכמה רחבה בנושא X",
      "category": "challenged",
      "explanation": "משתתפים העלו טיעונים נגדיים שהצביעו על חוסר הסכמה בנקודות Y ו-Z."
    },
    {
      "assumption": "הנחה: גישה A היא המובילה",
      "category": "validated",
      "explanation": null
    }
  ]
}
```

### References JSON Structure

```json
[
  {
    "reportId": "uuid-1234",
    "title": "AI ורפואה — 2024-01-15",
    "link": "/api/reports/uuid-1234"
  }
]
```

### Redis Key Addition

```typescript
// New Pub/Sub channel for real-time Highlight Reels
// Channel: 'new-report'
// Payload: { reportId, subTopicId, conclusions, roomAuthorityScore, createdAt }
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Room Authority Score formula correctness

*For any* non-empty array of 1-5 participant expertise scores (each in range [0, 100]), the calculated Room Authority Score SHALL equal `Σ(R_i³) / Σ(R_i²)` clamped to [1, 100]. When all scores are 0 (making the denominator 0), the result SHALL be 1. For a single participant, the result SHALL equal `max(score, 1)`.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4**

### Property 2: Room Authority Score range invariant

*For any* array of 1-5 participant scores where each score is in [0, 100], the resulting Room Authority Score SHALL always be an integer in the closed range [1, 100], regardless of input distribution.

**Validates: Requirements 2.3**

### Property 3: Truth Quality Index range invariant

*For any* combination of conclusions array, room authority score in [1, 100], and number of prior reports (0 to N), the calculated Truth Quality Index SHALL be an integer in the closed range [1, 10].

**Validates: Requirements 5.2**

### Property 4: Duration rounding rule

*For any* pair of start time and end time where end > start, the calculated duration in minutes SHALL equal `Math.ceil(diff_ms / 60000)` when `diff_ms % 60000 > 30000`, and `Math.round(diff_ms / 60000)` otherwise.

**Validates: Requirements 3.3**

### Property 5: Minimal report threshold

*For any* room data snapshot with fewer than 3 processed messages, the generated report SHALL have `is_minimal = true` and SHALL NOT contain an analytical core (no AI-generated conclusions, no delta analysis, no truth quality index beyond a default).

**Validates: Requirements 1.4**

### Property 6: Delta Analysis structural integrity

*For any* delta analysis result, every assumption from the system prompt SHALL be classified as exactly one of 'challenged', 'updated', or 'validated'. Assumptions classified as 'challenged' or 'updated' SHALL have a non-empty explanation string, while 'validated' assumptions SHALL have explanation = null.

**Validates: Requirements 6.2, 6.3**

### Property 7: References bounded with valid structure

*For any* report generation, the references array SHALL contain between 0 and 5 entries (inclusive). Each entry SHALL contain a non-empty `title` string and a non-empty `link` string matching the pattern `/api/reports/{uuid}`.

**Validates: Requirements 7.1, 7.2**

### Property 8: Conclusions count exactness

*For any* room data snapshot with 3 or more processed messages, the generated report SHALL contain exactly 5 conclusions, each being a non-empty string.

**Validates: Requirements 4.1**

### Property 9: Highlight Reels card generation

*For any* non-minimal analytical report, the system SHALL produce exactly 5 Highlight Reels cards. Each card SHALL contain: the conclusion text, sub-topic name, room authority score (1-100), and a link to the full report.

**Validates: Requirements 10.1, 10.3**

### Property 10: Participant count equals unique message senders

*For any* room data snapshot, the participant count in the report SHALL equal the number of unique `senderAlias` values present in the processed messages array — excluding aliases that appear only in the room's participant list but never sent a message.

**Validates: Requirements 3.4**

### Property 11: Authority score color mapping

*For any* Room Authority Score in [1, 100], the UI color assignment SHALL be: green for scores ≥ 70, orange for scores in [40, 69], and red for scores in [1, 39].

**Validates: Requirements 9.2**

### Property 12: Delta category color mapping

*For any* delta analysis assumption category, the UI tag color SHALL be: green for 'validated', orange for 'updated', and red for 'challenged'.

**Validates: Requirements 9.5**

### Property 13: Highlight Reels chronological ordering

*For any* set of Highlight Reels cards returned by the feed API, the cards SHALL be ordered by `createdAt` in descending order (newest first).

**Validates: Requirements 10.4**

---

## Error Handling

### Report Generation Failures

| Failure Mode | Handling | Result |
|---|---|---|
| Ollama unavailable | Fallback to statistical keyword extraction for conclusions; skip delta analysis | Partial report with `truth_quality_note = "ניתוח AI לא זמין"` |
| Ollama timeout (>30s per call) | Abort AI call, use fallback | Same as above |
| PostgreSQL write failure | Retry once, then log error and discard | No report persisted; error logged |
| Total timeout (60s) | Cancel all pending operations | Partial report with available data saved |
| Invalid JSON from Ollama | Parse error caught; use fallback conclusions | Report generated with fallback data |
| No prior reports for TQI cross-reference | TQI based solely on Room Authority Score | `truth_quality_note = "אין נתוני הצלבה זמינים"` |
| Room snapshot fails (Redis already cleaned) | Cannot generate report | Error logged; no report created |

### Timeout Architecture

```typescript
const REPORT_TIMEOUT_MS = 60_000; // Total report generation timeout
const AI_CALL_TIMEOUT_MS = 30_000; // Per-AI-call timeout

async function generateAnalyticalReport(snapshot: RoomDataSnapshot): Promise<AnalyticalReport> {
  return Promise.race([
    generateReportInternal(snapshot),
    timeoutWithPartial(REPORT_TIMEOUT_MS, snapshot),
  ]);
}
```

### Graceful Degradation Levels

1. **Full report**: All AI calls succeed → complete analytical report
2. **Partial AI**: Some AI calls fail → fallback conclusions, skip delta analysis
3. **No AI**: Ollama completely down → metadata-only report with statistical conclusions
4. **Minimal report**: <3 messages → metadata only, `is_minimal = true`

---

## Testing Strategy

### Property-Based Testing (fast-check)

The project already uses `fast-check` (v4.8.0) in both backend and frontend packages. Property-based tests are appropriate for this feature because:
- `calculateRoomAuthorityScore` is a pure mathematical function with clear invariants
- Duration calculation is a pure transformation with a well-defined rounding rule
- Report field validation (ranges, counts, structural rules) must hold universally across all inputs
- Color mappings are pure functions from score → color
- Feed ordering is a sortedness property

**Configuration:**
- Library: `fast-check` (already in devDependencies)
- Minimum 100 iterations per property test
- Each property test tagged with: `Feature: discussion-summary-report, Property {N}: {property_text}`
- Each correctness property implemented as a SINGLE property-based test

**Property Test Coverage:**
| Property | Function Under Test | Generator Strategy |
|---|---|---|
| 1 (Formula) | `calculateRoomAuthorityScore` | `fc.array(fc.integer({min: 0, max: 100}), {minLength: 1, maxLength: 5})` |
| 2 (Range) | `calculateRoomAuthorityScore` | Same as above |
| 3 (TQI Range) | `calculateTruthQualityIndex` | `fc.integer({min:1,max:100})` for authority, `fc.nat({max:50})` for prior count |
| 4 (Duration) | `calculateDuration` | `fc.tuple(fc.date(), fc.date())` with end > start |
| 5 (Minimal) | `generateAnalyticalReport` | Snapshots with `fc.array(message, {maxLength: 2})` |
| 6 (Delta) | `generateDeltaAnalysis` | Mock AI returning random categories |
| 7 (References) | `findRelevantReferences` | Variable prior report counts |
| 8 (Conclusions) | `generateConclusions` | Message arrays with length ≥ 3 |
| 9 (Cards) | `buildHighlightCards` | Random non-minimal reports |
| 10 (Participants) | `countActiveParticipants` | Random message arrays with varied aliases |
| 11 (Authority color) | `getAuthorityColor` | `fc.integer({min: 1, max: 100})` |
| 12 (Delta color) | `getDeltaCategoryColor` | `fc.constantFrom('challenged', 'updated', 'validated')` |
| 13 (Ordering) | API response | Random card arrays |

### Unit Tests (Vitest)

- **ReportEngine**: Mock Ollama responses, verify report structure, test all fallback paths
- **Room Authority Score**: Specific examples (single participant, all zeros, mixed high/low)
- **Delta Analysis**: Mock AI classification, verify structure matches interface
- **TQI Calculation**: With and without prior reports, edge cases
- **Highlight Reels API**: Route testing with supertest (public access, pagination)
- **Frontend components**: React Testing Library for ReportView and HighlightReels

### Integration Tests

- End-to-end room closure → snapshot → report generation → database persistence
- Socket.IO `new-report` event delivery to connected clients
- Highlight Reels feed updates within 10 seconds of report save
- Database migration verification (existing reports unaffected, new columns nullable)
- Public API access without authentication tokens

### Test Organization

```
packages/backend/__tests__/
  report-engine.test.ts              # Property + unit tests for core logic
  report-engine.integration.test.ts  # Full pipeline with mocked Ollama
  highlights-route.test.ts           # API route tests
  room-authority-score.test.ts       # Focused property tests for formula

packages/frontend/src/components/Knowledge/__tests__/
  ReportView.test.tsx                # Component rendering tests

packages/frontend/src/components/Dashboard/__tests__/
  HighlightReels.test.tsx            # Feed + real-time update tests
```
