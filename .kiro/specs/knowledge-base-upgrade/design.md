# Design Document — Knowledge Base Upgrade

## Overview

שדרוג ארכיטקטורת "מאגר הידע" בפלטפורמת Omnis. העיצוב מכסה ארבעה תחומים עיקריים:

1. **שינוי שם**: החלפת "מאגר ידע" ב-"מאגר הידע" בכל הקוד (frontend + backend).
2. **הרחבת מודל נתונים**: הוספת שדות `authority_rating`, `discussion_rating`, `source_links`, `assumptions_document_link` לטבלת `summary_reports`.
3. **שירות לוקליזציה**: פרסור כותרת `Accept-Language` לזיהוי שפת המשתמש והכוונת הנחיות AI.
4. **API היררכי**: ארגון מחדש של `GET /api/reports` למבנה `super_topic > sub_topic > reports` עם חיפוש, סינון ופגינציה.

הפרויקט פועל כ-monorepo עם `packages/backend` (Node.js, Express, PostgreSQL, Redis, Ollama) ו-`packages/frontend` (React, TypeScript, Vite). ניהול בדיקות עם Vitest + fast-check.

---

## Architecture

```mermaid
graph TD
    subgraph Frontend
        KP[KnowledgePage]
        RD[ReportDetailPage]
        KC[Knowledge Components]
    end

    subgraph Backend API
        KR["/api/reports — Knowledge Router"]
        LS[LocalizationService]
        SG[SummaryGenerator]
    end

    subgraph Data Layer
        PG[(PostgreSQL)]
        RD2[(Redis Cache)]
    end

    subgraph AI
        OL[Ollama llama3]
    end

    KP --> KR
    RD --> KR
    KR --> PG
    KR --> RD2
    SG --> LS
    SG --> OL
    SG --> PG
    LS -.-> |Accept-Language| KR
```

### שינויים ארכיטקטוניים עיקריים

| תחום | קובץ/רכיב | סוג שינוי |
|------|-----------|-----------|
| שם | Frontend components, Backend routes/logs | Replace text |
| מודל נתונים | migration 006, summary-generator.ts | ADD columns + compute logic |
| לוקליזציה | services/localization.ts (חדש) | New service |
| API | routes/knowledge.ts | Rewrite — hierarchical response |
| Frontend | KnowledgePage, ReportDetailPage | Adapt to new API structure |

---

## Components and Interfaces

### 1. LocalizationService (חדש)

**קובץ**: `packages/backend/src/services/localization.ts`

```typescript
interface LocalizationService {
  /**
   * Parses Accept-Language header and returns the best supported language code.
   * Falls back to "he" if header is missing, invalid, or unsupported.
   */
  detectLanguage(acceptLanguageHeader: string | undefined): SupportedLanguage;
}

type SupportedLanguage = 'he' | 'en' | 'ar' | 'ru' | 'fr' | 'es' | 'de';

interface ParsedLanguageEntry {
  code: string;      // primary subtag only (e.g. "en")
  quality: number;   // q-value 0-1, default 1.0
}
```

**אלגוריתם**:
1. אם הכותרת חסרה/ריקה → החזר `"he"`
2. פרסר את הכותרת לפי RFC 7231: פיצול לפי פסיק, חילוץ primary subtag ו-q-value
3. מיין לפי q-value יורד (tie-break: סדר הופעה בכותרת)
4. בחר את השפה הראשונה הנמצאת ברשימת השפות הנתמכות
5. אם אף שפה לא נתמכת → החזר `"he"`

### 2. Knowledge API Router (שדרוג)

**קובץ**: `packages/backend/src/routes/knowledge.ts`

```typescript
// GET /api/reports — Hierarchical listing
interface HierarchicalResponse {
  superTopics: SuperTopicGroup[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

interface SuperTopicGroup {
  id: string;
  name: string;
  subTopics: SubTopicGroup[];
}

interface SubTopicGroup {
  id: string;
  name: string;
  reports: ReportSummary[];
}

// GET /api/reports/search — Search endpoint
interface SearchParams {
  query: string;
  superTopicId?: string;  // optional filter
  page?: number;
}

// GET /api/reports/:id — Single report (extended fields)
interface ReportDetail extends ReportSummary {
  authority_rating: number;       // 1-10
  discussion_rating: number;      // 1-10
  source_links: string[];         // valid URLs
  assumptions_document_link: string | null;
}
```

**נתיבים חדשים**:
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/reports` | Hierarchical listing with optional `superTopicId`, `subTopicId`, `page` |
| GET | `/api/reports/search` | Search with `query`, optional `superTopicId`, `page` |
| GET | `/api/reports/:id` | Single report with all extended fields |

### 3. SummaryGenerator (הרחבה)

**קובץ**: `packages/backend/src/services/summary-generator.ts`

שינויים:
- `generateReport()` יקבל פרמטר `acceptLanguage: string | undefined`
- יקרא ל-`LocalizationService.detectLanguage()` לקבלת שפת הפלט
- יעביר את השפה ל-`generateConclusions()` להנחיית ה-AI
- יחשב `authority_rating` מממוצע דירוגי הכוכבים של המשתתפים
- יחשב `discussion_rating` מגיוון דעות, עומק טיעונים וקונצנזוס
- יחלץ URLs מההודעות ויאמת אותם ל-`source_links`
- ישלוף `assumptions_document_link` מהנתונים הרלוונטיים

### 4. URL Utilities (חדש)

**קובץ**: `packages/backend/src/services/url-utils.ts`

```typescript
/**
 * Extracts all valid HTTP/HTTPS URLs from message text.
 */
function extractUrls(messages: ProcessedMessage[]): string[];

/**
 * Validates and filters URL array — keeps only valid http/https URLs.
 */
function filterValidUrls(urls: string[]): string[];

/**
 * Validates a single URL string.
 */
function isValidUrl(url: string): boolean;
```

---

## Data Models

### Migration 006: Knowledge Base Upgrade

**קובץ**: `packages/backend/src/db/migrations/006_knowledge_base_upgrade.sql`

```sql
-- Add new fields to summary_reports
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
```

### שינויי TypeScript Types

```typescript
// @omnis/shared — extended SummaryReport type
interface SummaryReport {
  // existing fields...
  id: string;
  superTopicId: string;
  subTopicId: string;
  dateRange: { start: Date; end: Date };
  duration: number;
  participantCount: number;
  participantRatings: ParticipantRating[];
  conclusions: string[];
  systemPromptLink: string;
  consensusLevel: number;
  createdAt: Date;

  // NEW fields
  authorityRating: number;          // 1-10
  discussionRating: number;         // 1-10
  sourceLinks: string[];            // validated URLs
  assumptionsDocumentLink: string | null;
}
```

### חישוב authority_rating

```
authority_rating = round(average(participant.subTopicStars for each participant) * 2)
```
- `subTopicStars` נע בין 0-5, כפול 2 נותן טווח 0-10
- מינימום 1 (clamp)
- מבוסס על `getSubTopicReputation()` הקיים

### חישוב discussion_rating

היוריסטיקה מבוססת על:
- **גיוון דעות** (30%): כמה עמדות ייחודיות הובעו (ייחודיות senderAlias)
- **עומק טיעונים** (40%): ממוצע אורך הודעות ביחס לסף (100 תווים = מלא)
- **רמת קונצנזוס** (30%): `consensusLevel / 100`

```
diversity = min(uniqueSenders / 5, 1)
depth = min(avgMessageLength / 100, 1)
consensus = consensusLevel / 100
score = round((diversity * 0.3 + depth * 0.4 + consensus * 0.3) * 9 + 1)
```
- תוצאה: 1-10

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Rating validation accepts only 1-10

*For any* integer value, the rating validation function SHALL accept the value if and only if it is between 1 and 10 (inclusive). Values outside this range SHALL be rejected.

**Validates: Requirements 2.1, 2.3, 3.1, 3.3**

### Property 2: Authority rating computation correctness

*For any* non-empty set of participants with sub-topic star ratings (0-5 each), the computed `authority_rating` SHALL equal `clamp(round(average(stars) * 2), 1, 10)`.

**Validates: Requirements 2.2**

### Property 3: Discussion rating computation correctness

*For any* set of processed messages with varying senders and lengths, and any consensus level (0-100), the computed `discussion_rating` SHALL be an integer in range 1-10 following the weighted formula: `round((diversity * 0.3 + depth * 0.4 + consensus * 0.3) * 9 + 1)`.

**Validates: Requirements 3.2**

### Property 4: URL extraction captures all valid URLs from messages

*For any* array of processed messages containing embedded HTTP/HTTPS URLs, the `extractUrls` function SHALL return an array containing every valid URL that appeared in the message text, and no invalid entries.

**Validates: Requirements 4.1, 4.2**

### Property 5: URL filtering preserves valid URLs and removes invalid ones

*For any* array of strings, `filterValidUrls` SHALL return only those strings that start with `http://` or `https://` and form a valid URL, preserving their original order. All valid URLs in the input SHALL appear in the output.

**Validates: Requirements 4.3, 4.4**

### Property 6: Accept-Language parsing and fallback

*For any* Accept-Language header string (including empty, malformed, or absent), `detectLanguage` SHALL return a supported language code. When the header contains valid entries with q-values, it SHALL select the highest q-value entry whose primary subtag is in the supported set. When multiple entries share the highest q-value, it SHALL select the one appearing first. When no supported language is found, it SHALL return "he".

**Validates: Requirements 6.1, 6.2, 6.3, 6.5, 6.6**

### Property 7: Hierarchical grouping correctness

*For any* set of reports with associated super_topics and sub_topics, the hierarchical grouping function SHALL produce output where: (a) every report appears exactly once under its correct super_topic and sub_topic, (b) super_topics are sorted alphabetically by name, (c) sub_topics within each super_topic are sorted alphabetically by name, (d) reports within each sub_topic are sorted by created_at descending, (e) no empty super_topic or sub_topic nodes exist.

**Validates: Requirements 7.1, 7.2**

### Property 8: Super-topic filter correctness

*For any* valid super_topic ID and set of reports, filtering by that ID SHALL return only reports whose super_topic_id matches, and SHALL include all such reports.

**Validates: Requirements 7.3**

### Property 9: Sub-topic filter correctness

*For any* valid sub_topic ID and set of reports, filtering by that ID SHALL return only reports whose sub_topic_id matches, wrapped in the correct hierarchical structure containing the parent super_topic.

**Validates: Requirements 7.4**

### Property 10: Pagination correctness

*For any* total report count and page number (≥1) with fixed page size 20, the pagination SHALL return at most 20 reports for the requested page, `hasMore` SHALL be true if and only if there are more reports beyond the current page, and the union of all pages SHALL equal the complete result set without duplicates or gaps.

**Validates: Requirements 7.5**

### Property 11: Search returns only matching results

*For any* non-empty search query and set of reports, every returned report SHALL have its conclusions text or associated sub_topic name contain the query as a case-insensitive substring. No report matching this criterion SHALL be excluded from results.

**Validates: Requirements 8.1, 8.5**

### Property 12: Search respects topic filter

*For any* search query combined with a superTopicId filter, every returned report SHALL both match the search query (case-insensitive substring in conclusions or sub_topic name) AND belong to the specified super_topic.

**Validates: Requirements 8.2**

---

## Error Handling

| שגיאה | תגובה | קוד HTTP |
|--------|--------|----------|
| `superTopicId` / `subTopicId` לא בפורמט UUID | `{ error: "Invalid UUID format" }` | 400 |
| `superTopicId` / `subTopicId` לא קיים | `{ superTopics: [] }` (מבנה ריק) | 200 |
| `authority_rating` מחוץ לטווח 1-10 | שגיאת ולידציה פנימית — לא נשמר | Internal log |
| `discussion_rating` מחוץ לטווח 1-10 | שגיאת ולידציה פנימית — clamp ל-1-10 | — |
| Accept-Language לא ניתן לפרסור | fallback ל-"he" | — |
| שפה לא נתמכת | fallback ל-"he" | — |
| Ollama לא זמין | מסקנות fallback בעברית (קיים) | — |
| URL extraction fails | מערך ריק ב-source_links | — |
| DB query failure | `{ error: "Failed to load reports" }` | 500 |

**UUID Validation**: שימוש ב-regex `/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i` לאימות פרמטרים לפני query.

---

## Testing Strategy

### Unit Tests (example-based)

| רכיב | בדיקות |
|------|--------|
| LocalizationService | Headers שונים, fallbacks, שפות נתמכות/לא נתמכות |
| URL extraction | הודעות עם/בלי URLs, URLs שבורים, mixed content |
| Rating computation | ערכי קצה (0 participants, all 5 stars, mixed) |
| API validation | UUID format check, missing params |
| Hierarchical grouping | Empty data, single topic, multiple topics |
| Rename verification | Grep test for old string absence |

### Property-Based Tests (fast-check)

הפרויקט כבר משתמש ב-`fast-check` (מותקן ב-devDependencies). כל property test ירוץ מינימום 100 iterations.

| Property | Generator Strategy |
|----------|-------------------|
| Rating validation | `fc.integer()` — full integer range |
| Authority rating | `fc.array(fc.integer({min:0, max:5}), {minLength:1, maxLength:5})` |
| Discussion rating | `fc.record({ senders: fc.set(fc.string()), msgLengths: fc.array(fc.nat()), consensus: fc.integer({min:0, max:100}) })` |
| URL extraction | `fc.array(fc.oneof(fc.webUrl(), fc.string()))` mixed in message templates |
| URL filtering | `fc.array(fc.oneof(fc.webUrl(), fc.string({minLength:1})))` |
| Accept-Language | `fc.array(fc.record({ lang: fc.string(), q: fc.float({min:0, max:1}) }))` formatted as header |
| Hierarchical grouping | `fc.array(fc.record({ superTopic: ..., subTopic: ..., createdAt: fc.date() }))` |
| Pagination | `fc.nat()` for total count, `fc.integer({min:1})` for page |
| Search | `fc.string()` for query, `fc.array(...)` for reports |

**Tag format**: `Feature: knowledge-base-upgrade, Property {N}: {title}`

### Integration Tests

| Endpoint | Scenarios |
|----------|-----------|
| `GET /api/reports` | Full hierarchy, filtered by topic, pagination |
| `GET /api/reports/search` | Query matching, combined filters, empty results |
| `GET /api/reports/:id` | All new fields present, 404 for missing ID |

### Regression Tests

- כל ה-unit tests הקיימים (359 backend tests) חייבים לעבור לאחר שינוי השם
- בדיקת frontend (136 tests) חייבת לעבור ללא שגיאות
