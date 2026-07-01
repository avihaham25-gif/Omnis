# מסמך עיצוב: שיח בין רעיונות (Discourse Platform)

## Overview

פלטפורמת "שיח בין רעיונות" היא מערכת דיון אנונימית בזמן אמת המשלבת תיווך AI, מנגנון מוניטין צבעוני, ומפת חום דינמית למיפוי קונצנזוס קולקטיבי. המערכת מעוצבת בסגנון Data-First כהה בהשראת Polymarket, ומאפשרת עד 5 משתתפים בחדר צאט, כאשר כל הודעה עוברת עיבוד AI לפני הצגתה.

### עקרונות עיצוב מרכזיים

- **אנונימיות מוחלטת**: אין אחסון IP, אין לוגים מזהים, כינויים מספריים בלבד
- **תיווך AI מלא**: כל הודעה עוברת סינון, שכתוב פרטים מזהים, והעשרה קונסטרוקטיבית
- **Data-First UI**: ממשק כהה, מינימליסטי, שמדגיש נתונים ומוניטין
- **עדכון בזמן אמת**: מפת חום, סרגלי מוניטין, ואנימציות חיות
- **דמוקרטיזציה**: שינוי כללי הדיון דורש הצבעה של 3+ משתתפים

### החלטות טכנולוגיות

| רכיב | טכנולוגיה | נימוק |
|-------|-----------|--------|
| Frontend | React + TypeScript | מודולריות, קהילה גדולה, תמיכה ב-real-time UI |
| State Management | Zustand | קל משקל, מתאים ל-real-time updates |
| Real-time | WebSocket (Socket.IO) | תקשורת דו-כיוונית, reconnection מובנה |
| Backend | Node.js + Express | אסינכרוני, מתאים ל-I/O intensive |
| AI Mediation | OpenAI GPT-4 API | יכולת NLU גבוהה, שכתוב טקסט |
| Database | PostgreSQL | מאגר ידע מובנה, queries מורכבים |
| Cache/Realtime | Redis | Pub/Sub, session management, rate limiting |
| Visualization | D3.js | מפת חום מותאמת אישית, אנימציות |
| Styling | Tailwind CSS | Dark mode מובנה, utility-first |

---

## Architecture

### דיאגרמת ארכיטקטורה כללית

```mermaid
graph TB
    subgraph Client ["Frontend (React SPA)"]
        UI[UI Layer - Dark Mode]
        HM[Heatmap Component - D3.js]
        CR[Chat Room Component]
        REP[Reputation Display]
        WS_C[WebSocket Client]
    end

    subgraph Gateway ["API Gateway"]
        REST[REST API - Express]
        WS_S[WebSocket Server - Socket.IO]
        AUTH[Anonymous Session Manager]
    end

    subgraph Services ["Backend Services"]
        AIM[AI Mediator Service]
        CHAT[Chat Room Manager]
        VOTE[Voting Service]
        REPUTE[Reputation Engine]
        SUMMARY[Summary Generator]
        HEATMAP[Heatmap Aggregator]
        SUGGEST[AI Suggestion Service]
    end

    subgraph Data ["Data Layer"]
        PG[(PostgreSQL)]
        REDIS[(Redis)]
        AI_API[OpenAI API]
    end

    UI --> WS_C
    HM --> WS_C
    CR --> WS_C
    REP --> WS_C

    WS_C <--> WS_S
    UI --> REST

    WS_S --> AUTH
    REST --> AUTH
    
    AUTH --> CHAT
    AUTH --> VOTE
    AUTH --> REPUTE
    
    CHAT --> AIM
    CHAT --> SUMMARY
    AIM --> AI_API
    SUGGEST --> AI_API
    
    SUMMARY --> HEATMAP
    SUMMARY --> PG
    
    REPUTE --> REDIS
    REPUTE --> PG
    CHAT --> REDIS
    HEATMAP --> PG
    HEATMAP --> REDIS
```

### דיאגרמת זרימה - שליחת הודעה

```mermaid
sequenceDiagram
    participant U as User (Alias #3)
    participant WS as WebSocket Server
    participant ASM as Anonymous Session Manager
    participant AIM as AI Mediator
    participant AI as OpenAI API
    participant CR as Chat Room
    participant R as Redis Pub/Sub

    U->>WS: sendMessage(roomId, content)
    WS->>ASM: validateSession(sessionToken)
    ASM-->>WS: valid(numericAlias: 3)
    WS->>AIM: processMessage(content, roomContext)
    AIM->>AI: analyze & transform
    AI-->>AIM: processedContent
    
    alt Contains PII/Identifying Info
        AIM->>AI: rewrite completely (generic, neutral)
        AI-->>AIM: rewrittenContent
        AIM-->>CR: displayMessage(alias: 3, rewrittenContent, flag: rewritten)
    else Contains Threats/Offensive
        AIM-->>CR: filterMessage(blocked)
    else Clean Message
        AIM-->>CR: displayMessage(alias: 3, transformedContent)
    end
    
    CR->>R: publish(roomId, message)
    R-->>WS: broadcast to room participants
    WS-->>U: messageDisplayed
```

### דיאגרמת זרימה - סגירת חדר ועדכון מפת חום

```mermaid
sequenceDiagram
    participant U as Last User
    participant CR as Chat Room Manager
    participant SG as Summary Generator
    participant AI as OpenAI API
    participant PG as PostgreSQL
    participant HA as Heatmap Aggregator
    participant R as Redis
    participant HM as Heatmap (All Clients)

    U->>CR: leaveRoom(roomId)
    CR->>CR: checkEmpty(roomId)
    CR->>SG: generateSummary(roomId, messages, participants)
    SG->>AI: summarize(messages, systemPrompt)
    AI-->>SG: summaryReport
    SG->>PG: saveSummaryReport(report)
    SG->>HA: updateTopicStats(subTopic, report)
    HA->>PG: recalculateConsensus(subTopic)
    HA->>R: publish(heatmap-update, subTopic, newStats)
    
    alt Consensus Challenged
        HA->>R: publish(heatmap-pulse, subTopic)
        R-->>HM: pulseEffect(subTopic)
    end
    
    R-->>HM: updateBubble(subTopic, size, saturation)
```

---

## Components and Interfaces

### 1. Anonymous Session Manager

אחראי על ניהול סשנים אנונימיים ללא אחסון מידע מזהה.

```typescript
interface IAnonymousSessionManager {
  // יוצר סשן חדש ללא אחסון IP
  createSession(): SessionToken;
  
  // מאמת סשן קיים
  validateSession(token: SessionToken): boolean;
  
  // מקצה כינוי מספרי ייחודי לחדר
  assignAlias(sessionToken: SessionToken, roomId: string): NumericAlias;
  
  // מחזיר את הכינוי המספרי של משתמש בחדר
  getAlias(sessionToken: SessionToken, roomId: string): NumericAlias | null;
}

type SessionToken = string; // UUID v4, no IP association
type NumericAlias = 1 | 2 | 3 | 4 | 5;
```

### 2. Chat Room Manager

מנהל מחזור חיים של חדרי צאט.

```typescript
interface IChatRoomManager {
  // יצירת חדר חדש עם פרומפט בסיס
  createRoom(subTopicId: string, systemPrompt: SystemPrompt, founders: SessionToken[]): Room;
  
  // כניסה לחדר (מקסימום 5)
  joinRoom(roomId: string, sessionToken: SessionToken): JoinResult;
  
  // יציאה מחדר
  leaveRoom(roomId: string, sessionToken: SessionToken): void;
  
  // בדיקת מגבלת חוצצים
  getActiveRooms(sessionToken: SessionToken): Room[];
  
  // קבלת מצב חדר
  getRoomState(roomId: string): RoomState;
}

interface Room {
  id: string;
  subTopicId: string;
  systemPrompt: SystemPrompt;
  participants: NumericAlias[];
  maxParticipants: 5;
  createdAt: Date;
  founders: SessionToken[];
}

interface SystemPrompt {
  clauses: PromptClause[]; // max 5
}

interface PromptClause {
  content: string; // max 5 lines
}

type JoinResult = 
  | { success: true; alias: NumericAlias }
  | { success: false; reason: 'room_full' | 'tab_limit_reached' | 'prompt_declined' };
```

### 3. AI Mediator Service

מעבד כל הודעה לפני הצגתה.

```typescript
interface IAIMediatorService {
  // עיבוד הודעה - הפונקציה המרכזית
  processMessage(input: RawMessage, context: RoomContext): ProcessedMessage;
  
  // זיהוי מידע מזהה
  detectPII(content: string): PIIDetectionResult;
  
  // זיהוי מידע מקצועי-מזהה
  detectProfessionalInfo(content: string): ProfessionalInfoResult;
  
  // זיהוי תוכן פוגעני
  detectOffensiveContent(content: string): OffensiveDetectionResult;
  
  // שכתוב הודעה (כשיש מידע מזהה)
  rewriteMessage(content: string, context: RoomContext): string;
  
  // טרנספורמציה קונסטרוקטיבית (כשההודעה נקייה)
  transformMessage(content: string, context: RoomContext): string;
}

interface RawMessage {
  content: string;
  roomId: string;
  senderAlias: NumericAlias;
}

interface ProcessedMessage {
  content: string;
  senderAlias: NumericAlias;
  processingType: 'transformed' | 'rewritten' | 'filtered';
  timestamp: Date;
}

interface RoomContext {
  subTopicId: string;
  systemPrompt: SystemPrompt;
  recentMessages: ProcessedMessage[]; // last N messages for context
  discussionPhase: 'opening' | 'development' | 'convergence';
}

interface PIIDetectionResult {
  hasPII: boolean;
  detectedTypes: ('name' | 'address' | 'id_number' | 'city' | 'other')[];
}

interface ProfessionalInfoResult {
  hasProfessionalInfo: boolean;
  detectedTypes: ('profession' | 'degree' | 'membership' | 'affiliation' | 'other')[];
}

interface OffensiveDetectionResult {
  isOffensive: boolean;
  severity: 'low' | 'medium' | 'high';
  types: ('threat' | 'hate_speech' | 'profanity' | 'harassment')[];
}
```

### 4. Voting Service

מנגנון הצבעה דמוקרטי לשינוי פרומפט.

```typescript
interface IVotingService {
  // הצעת שינוי לפרומפט
  proposeChange(roomId: string, proposerAlias: NumericAlias, newPrompt: SystemPrompt): Vote;
  
  // הצבעה על הצעה
  castVote(voteId: string, voterAlias: NumericAlias, inFavor: boolean): VoteResult;
  
  // בדיקת תוצאות
  getVoteStatus(voteId: string): VoteStatus;
}

interface Vote {
  id: string;
  roomId: string;
  proposedPrompt: SystemPrompt;
  proposerAlias: NumericAlias;
  votes: Map<NumericAlias, boolean>;
  status: 'active' | 'approved' | 'rejected';
  requiredApprovals: 3;
}

type VoteResult = 
  | { status: 'approved'; newPrompt: SystemPrompt }
  | { status: 'rejected' }
  | { status: 'pending'; currentVotes: number };
```

### 5. Reputation Engine

מנוע חישוב מוניטין רב-ממדי.

```typescript
interface IReputationEngine {
  // חישוב מוניטין כולל
  calculateReputation(sessionToken: SessionToken): ReputationProfile;
  
  // חישוב מוניטין ספציפי לתת-נושא
  getSubTopicReputation(sessionToken: SessionToken, subTopicId: string): SubTopicReputation;
  
  // עדכון מוניטין בעקבות אירוע
  updateReputation(sessionToken: SessionToken, event: ReputationEvent): void;
  
  // קבלת פירוט מוניטין למודל (לחיצה על סרגל)
  getReputationBreakdown(sessionToken: SessionToken): ReputationBreakdown;
}

interface ReputationProfile {
  stars: ReputationStar[]; // 5 stars, each for a domain
  overallScore: number; // 0-100
}

interface ReputationStar {
  domain: string; // e.g., "economics", "medicine", "security"
  color: string; // hex color for the domain
  intensity: number; // 0-1 (light=low, dark=high)
  score: number; // 0-100
}

interface ReputationBreakdown {
  timeSpent: number; // minutes in discussions
  likesReceived: number;
  votesReceived: number;
  approvedPromptInitiatives: number;
  bySubTopic: Map<string, SubTopicReputation>;
}

interface SubTopicReputation {
  subTopicId: string;
  score: number;
  starIntensity: number;
}

type ReputationEvent = 
  | { type: 'time_spent'; minutes: number; subTopicId: string }
  | { type: 'like_received'; subTopicId: string }
  | { type: 'vote_received'; subTopicId: string }
  | { type: 'prompt_approved'; subTopicId: string };
```

### 6. Summary Generator

מפיק דוחות סיכום אוטומטיים.

```typescript
interface ISummaryGenerator {
  // הפקת דוח סיכום כשחדר נסגר
  generateReport(roomId: string, messages: ProcessedMessage[], participants: ParticipantInfo[]): SummaryReport;
}

interface SummaryReport {
  id: string;
  superTopicId: string;
  subTopicId: string;
  dateRange: { start: Date; end: Date };
  duration: number; // minutes
  participantCount: number;
  participantRatings: ParticipantRating[];
  conclusions: string[]; // 5-10 conclusions
  systemPromptLink: string;
  consensusLevel: number; // 0-100
  createdAt: Date;
}

interface ParticipantRating {
  alias: NumericAlias;
  subTopicStars: number; // reputation in relevant sub-topic
}

interface ParticipantInfo {
  alias: NumericAlias;
  reputation: SubTopicReputation;
}
```

### 7. Heatmap Aggregator

מנגנון אגרגציה ועדכון מפת החום.

```typescript
interface IHeatmapAggregator {
  // קבלת מצב מפת החום הנוכחי
  getHeatmapState(): HeatmapState;
  
  // עדכון לאחר דוח סיכום
  updateFromReport(report: SummaryReport): void;
  
  // קבלת פרטי תת-נושא (hover)
  getSubTopicDetails(subTopicId: string): SubTopicHoverInfo;
  
  // מציאת חדר עם פער דעות מקסימלי
  findMaxDisagreementRoom(subTopicId: string): string | null;
}

interface HeatmapState {
  superTopics: SuperTopicNode[];
}

interface SuperTopicNode {
  id: string;
  name: string;
  subTopics: SubTopicBubble[];
}

interface SubTopicBubble {
  id: string;
  name: string;
  size: number; // activity volume (active users + open rooms)
  saturation: number; // 0-1 (0=polarized, 1=consensus)
  isPulsing: boolean; // consensus challenged
  activeUsers: number;
  openRooms: number;
}

interface SubTopicHoverInfo {
  consensusPercentage: number;
  highRatedActiveUsers: number; // users with 5 stars in this topic
  maxDisagreementRoomId: string | null;
}
```

### 8. AI Suggestion Service

מציע פרומפטים מבוססי דאטה.

```typescript
interface IAISuggestionService {
  // הצעת פרומפט לחדר חדש
  suggestPrompt(subTopicId: string): SuggestedPrompt;
}

interface SuggestedPrompt {
  prompt: SystemPrompt;
  basedOn: 'historical_data' | 'generic_principles';
  confidence: number; // 0-1
  reasoning: string;
}
```

---

## Data Models

### סכמת בסיס הנתונים (PostgreSQL)

```mermaid
erDiagram
    SUPER_TOPIC {
        uuid id PK
        varchar name
        varchar color
        timestamp created_at
    }
    
    SUB_TOPIC {
        uuid id PK
        uuid super_topic_id FK
        varchar name
        float consensus_level
        int active_users
        int open_rooms
        boolean is_pulsing
        timestamp last_updated
    }
    
    CHAT_ROOM {
        uuid id PK
        uuid sub_topic_id FK
        jsonb system_prompt
        int participant_count
        varchar status
        timestamp created_at
        timestamp closed_at
    }
    
    SUMMARY_REPORT {
        uuid id PK
        uuid chat_room_id FK
        uuid sub_topic_id FK
        uuid super_topic_id FK
        timestamp start_time
        timestamp end_time
        int duration_minutes
        int participant_count
        jsonb participant_ratings
        jsonb conclusions
        float consensus_level
        varchar system_prompt_link
        timestamp created_at
    }
    
    REPUTATION {
        uuid id PK
        varchar session_hash
        uuid sub_topic_id FK
        float score
        int time_spent_minutes
        int likes_received
        int votes_received
        int prompts_approved
        timestamp last_updated
    }
    
    CONSENSUS_STATS {
        uuid id PK
        uuid sub_topic_id FK
        float agreement_percentage
        int total_reports
        jsonb position_distribution
        timestamp last_updated
    }

    SUPER_TOPIC ||--o{ SUB_TOPIC : contains
    SUB_TOPIC ||--o{ CHAT_ROOM : hosts
    SUB_TOPIC ||--o{ SUMMARY_REPORT : accumulates
    SUB_TOPIC ||--o{ REPUTATION : tracks
    SUB_TOPIC ||--o{ CONSENSUS_STATS : measures
    CHAT_ROOM ||--o| SUMMARY_REPORT : generates
```

### מודלים בזיכרון (Redis)

```typescript
// Active room state (Redis Hash)
interface RedisRoomState {
  key: `room:${string}`; // room:{roomId}
  fields: {
    participants: string; // JSON array of aliases [1,2,3]
    systemPrompt: string; // JSON SystemPrompt
    status: 'active' | 'voting' | 'closing';
    createdAt: string; // ISO date
  };
}

// User active tabs (Redis Set)
interface RedisUserTabs {
  key: `tabs:${string}`; // tabs:{sessionToken}
  members: string[]; // room IDs, max 5
}

// Heatmap live state (Redis Hash)
interface RedisHeatmapState {
  key: `heatmap:${string}`; // heatmap:{subTopicId}
  fields: {
    activeUsers: string; // number
    openRooms: string; // number
    consensus: string; // 0-1 float
    isPulsing: string; // "true" | "false"
    lastUpdated: string; // ISO date
  };
}

// Active vote (Redis Hash with TTL)
interface RedisVoteState {
  key: `vote:${string}`; // vote:{voteId}
  fields: {
    roomId: string;
    proposedPrompt: string; // JSON
    proposerAlias: string;
    votesFor: string; // JSON array of aliases
    votesAgainst: string; // JSON array of aliases
    status: 'active' | 'approved' | 'rejected';
  };
  ttl: number; // expires after vote window
}
```

### מודל Session אנונימי

```typescript
// Session stored in Redis (NO IP, NO user-agent, NO location)
interface AnonymousSession {
  key: `session:${string}`; // session:{token}
  fields: {
    createdAt: string;
    lastActivity: string;
    // NO identifying information stored
  };
  ttl: number; // session expiration
}

// Room-specific alias mapping (Redis Hash)
interface RoomAliasMapping {
  key: `aliases:${string}`; // aliases:{roomId}
  fields: Record<string, string>; // sessionToken -> alias number
}
```

---


## Correctness Properties

*מאפיין (Property) הוא תכונה או התנהגות שצריכה להתקיים לאורך כל הריצות התקינות של המערכת — למעשה, הצהרה פורמלית על מה שהמערכת אמורה לעשות. מאפיינים משמשים כגשר בין מפרטים קריאים לאדם לבין ערבויות נכונות הניתנות לאימות על ידי מכונה.*

### Property 1: ייחודיות כינויים מספריים בחדר

*For any* chat room and any sequence of join operations, all assigned numeric aliases within that room SHALL be unique and within the range 1-5, with no two active participants sharing the same alias.

**Validates: Requirements 1.1**

### Property 2: מגבלת קיבולת חדר

*For any* chat room and any sequence of join/leave operations, the number of active participants SHALL never exceed 5. A join attempt when the room has 5 participants SHALL always be rejected.

**Validates: Requirements 2.1, 2.2**

### Property 3: מגבלת חוצצים למשתמש

*For any* user session and any sequence of tab open/close operations, the number of active tabs SHALL never exceed 5. An attempt to open a 6th tab SHALL always be rejected.

**Validates: Requirements 2.3, 2.4**

### Property 4: תיקוף מבנה פרומפט ומייסדים

*For any* system prompt, validation SHALL accept prompts with 1-5 clauses where each clause has 1-5 lines, and reject all other structures. Additionally, *for any* room creation attempt, the founder group size must be between 1 and 5 (inclusive) for creation to succeed.

**Validates: Requirements 3.1, 3.2**

### Property 5: סף הצבעה דמוקרטי

*For any* prompt change proposal in a room with N participants (1 ≤ N ≤ 5), the proposal SHALL be approved if and only if 3 or more participants vote in favor. The system prompt SHALL change only upon approval.

**Validates: Requirements 4.2, 4.3**

### Property 6: הסרת מידע מזהה מהודעות

*For any* message containing personally identifiable information (name, address, ID number, city) or professional-identifying information (profession, degree, membership, affiliation), the processed output SHALL contain none of the original identifying information, and the output SHALL be a complete rewrite unrelated to the original message content.

**Validates: Requirements 5.2, 5.3, 5.4**

### Property 7: סינון תוכן פוגעני

*For any* message containing threats or offensive language, the AI mediator SHALL filter the message such that offensive content is never displayed to other participants.

**Validates: Requirements 5.5**

### Property 8: מאפייני חישוב מוניטין

*For any* reputation profile, the score SHALL be non-negative and bounded (0-100). *For any* sequence of positive reputation events (time spent, likes received, votes received, prompts approved), the score SHALL be monotonically non-decreasing. The star intensity mapping SHALL be monotonically increasing with score (higher score = darker/more intense color).

**Validates: Requirements 6.4, 6.6**

### Property 9: שלמות דוח סיכום

*For any* generated summary report, it SHALL contain all required fields: super-topic ID, sub-topic ID, date range, duration, participant count, participant ratings, system prompt link, and between 5-10 conclusions (inclusive).

**Validates: Requirements 7.2, 7.4**

### Property 10: נכונות חישוב קונצנזוס

*For any* set of summary reports for a sub-topic, the consensus aggregation function SHALL produce a percentage value between 0 and 100 that correctly reflects the weighted agreement level across all reports.

**Validates: Requirements 8.3**

### Property 11: מונוטוניות מיפוי מפת חום

*For any* two sub-topics, if activity_a > activity_b then bubble_size_a > bubble_size_b (size is monotonically increasing with activity volume). Similarly, if consensus_a > consensus_b then saturation_a > saturation_b (saturation is monotonically increasing with consensus level).

**Validates: Requirements 9.2, 9.3**

### Property 12: זיהוי שבירת קונצנזוס והפעלת הבהוב

*For any* sub-topic with established consensus level C and a new summary report with consensus level R, if |C - R| exceeds a significance threshold, the system SHALL trigger a pulse effect on the relevant bubble.

**Validates: Requirements 9.5, 13.4**

### Property 13: בחירת חדר עם פער דעות מקסימלי

*For any* sub-topic with multiple active rooms, the "join disagreement" function SHALL select the room with the maximum measured opinion gap among all active rooms in that sub-topic.

**Validates: Requirements 10.3**

---

## Error Handling

### אסטרטגיה כללית

המערכת תטפל בשגיאות בשכבות, עם fallbacks מתאימים לכל רמה:

| שכבה | סוג שגיאה | טיפול | Fallback |
|-------|-----------|--------|----------|
| WebSocket | ניתוק | Reconnection אוטומטי (3 ניסיונות) | הודעה למשתמש + polling mode |
| AI Mediator | Timeout/Error | Retry עם exponential backoff | queue הודעה + הודעת "מעבד..." |
| AI Mediator | Rate Limit | Queue + throttle | השהיית הודעות לא-דחופות |
| Database | Connection Lost | Connection pool retry | Read from Redis cache |
| Redis | Connection Lost | Reconnect | Fallback to DB |
| Voting | Conflict | Optimistic locking | Retry with fresh state |
| Room Join | Full Room | Immediate reject | הצעת חדרים חלופיים |
| Tab Limit | Exceeded | Immediate reject | הצגת חדרים פתוחים קיימים |

### טיפול בשגיאות AI Mediator

```typescript
interface AIMediatorErrorHandler {
  // כשה-AI לא מגיב - ההודעה נכנסת לתור
  onTimeout(message: RawMessage): QueuedMessage;
  
  // כשה-AI מחזיר תשובה לא תקינה - ניסיון חוזר
  onInvalidResponse(message: RawMessage, attempt: number): RetryResult;
  
  // כשה-AI עסוק - throttling
  onRateLimit(message: RawMessage): ThrottleResult;
  
  // fallback: אם AI לא זמין לזמן ממושך
  onProlongedOutage(roomId: string): OutageNotification;
}

// הודעת המתנה למשתמש
interface QueuedMessage {
  originalMessage: RawMessage;
  queuePosition: number;
  estimatedWait: number; // seconds
  userNotification: string; // "ההודעה שלך בעיבוד..."
}
```

### טיפול בשגיאות אנונימיות

```typescript
// אם session פג תוקף - יצירת session חדש ללא אובדן הקשר
interface SessionRecovery {
  onSessionExpired(roomId: string): NewSessionResult;
  // שימור alias בחדר גם אחרי session recovery
  preserveAlias(roomId: string, oldToken: SessionToken, newToken: SessionToken): void;
}
```

### שגיאות Heatmap

- **נתונים חסרים**: הצגת הבועה עם מידע אחרון ידוע + סמן "לא מעודכן"
- **חיבור נפל**: מפת חום סטטית עם הודעת "מתחבר מחדש..."
- **חישוב קונצנזוס שגוי**: logging + fallback לממוצע פשוט

---

## Testing Strategy

### גישת בדיקות כפולה

המערכת תשתמש בגישה כפולה של בדיקות:

1. **בדיקות יחידה (Unit Tests)** — דוגמאות ספציפיות, מקרי קצה, ותנאי שגיאה
2. **בדיקות מאפיינים (Property-Based Tests)** — מאפיינים אוניברסליים על פני כל הקלטים

### ספריית Property-Based Testing

**ספרייה: fast-check** (TypeScript/JavaScript)
- תצורה: מינימום 100 איטרציות לכל בדיקת מאפיין
- כל בדיקה תתויג בהערה המפנה למאפיין העיצוב

**פורמט תיוג:**
```typescript
// Feature: discourse-platform, Property 1: ייחודיות כינויים מספריים בחדר
```

### מפת כיסוי בדיקות

| Property # | רכיב נבדק | סוג בדיקה | כלי |
|-----------|-----------|-----------|------|
| 1 | Anonymous Session Manager | Property (fast-check) | Vitest |
| 2 | Chat Room Manager | Property (fast-check) | Vitest |
| 3 | Chat Room Manager | Property (fast-check) | Vitest |
| 4 | Chat Room Manager + Validation | Property (fast-check) | Vitest |
| 5 | Voting Service | Property (fast-check) | Vitest |
| 6 | AI Mediator (with mocks) | Property (fast-check) | Vitest |
| 7 | AI Mediator (with mocks) | Property (fast-check) | Vitest |
| 8 | Reputation Engine | Property (fast-check) | Vitest |
| 9 | Summary Generator | Property (fast-check) | Vitest |
| 10 | Heatmap Aggregator | Property (fast-check) | Vitest |
| 11 | Heatmap Aggregator | Property (fast-check) | Vitest |
| 12 | Heatmap Aggregator | Property (fast-check) | Vitest |
| 13 | Heatmap Aggregator | Property (fast-check) | Vitest |

### בדיקות יחידה (Unit Tests)

בדיקות יחידה ימוקדו במקרים ספציפיים שלא מכוסים על ידי PBT:

- **UI Components**: React Testing Library — תיקוף רינדור, dark mode, אנימציות
- **API Endpoints**: Supertest — בדיקת access control, response format
- **WebSocket Events**: Socket.IO client mock — בדיקת real-time flows
- **AI Integration**: Mocked OpenAI responses — בדיקת flow שלם של עיבוד הודעות

### בדיקות אינטגרציה (Integration Tests)

- **AI Mediator ↔ OpenAI**: בדיקת שכתוב עם קלטים מציאותיים (2-3 דוגמאות)
- **Summary Generator ↔ Heatmap**: בדיקת עדכון מפת חום אחרי סגירת חדר
- **Reputation ↔ Database**: בדיקת עדכון ושמירת מוניטין
- **WebSocket ↔ Chat Room**: בדיקת broadcast הודעות בזמן אמת

### בדיקות E2E

- Playwright לזרימות מלאות:
  - יצירת חדר → הצטרפות → שליחת הודעות → סגירה → בדיקת דוח סיכום
  - ניווט במפת חום → hover → הצטרפות לדיון
  - הצבעה על שינוי פרומפט → אישור/דחייה
