# Implementation Plan: שיח בין רעיונות (Discourse Platform)

## Overview

תוכנית בנייה הדרגתית של הפלטפורמה — מהתשתית ועד האינטגרציה הסופית. כל משימה היא אטומית (ננו-משימה) וניתנת לביצוע עצמאי. סדר העדיפויות: תשתית ← מודלים ← לוגיקה עסקית ← תקשורת ← ממשק משתמש ← אינטגרציה.

## Tasks

- [x] 1. הקמת תשתית הפרויקט (Project Setup)
  - [x] 1.1 אתחול Monorepo ותלויות Backend
    - יצירת מבנה תיקיות: `packages/backend`, `packages/frontend`, `packages/shared`
    - אתחול `package.json` ראשי עם workspaces
    - התקנת תלויות backend: express, socket.io, pg, redis, openai, uuid, zod
    - הגדרת `tsconfig.json` משותף ו-backend-specific
    - _Requirements: 11.1 (תשתית למערכת)_

  - [x] 1.2 אתחול תלויות Frontend
    - התקנת תלויות frontend: react, react-dom, zustand, tailwindcss, d3, socket.io-client
    - הגדרת Vite + TypeScript + Tailwind CSS (dark mode class strategy)
    - הגדרת `tsconfig.json` ל-frontend
    - _Requirements: 11.1, 11.2_

  - [x] 1.3 הגדרת תשתית בדיקות
    - התקנת vitest, fast-check, @testing-library/react, supertest, playwright
    - יצירת `vitest.config.ts` עם הגדרות coverage
    - יצירת תיקיות `__tests__` בכל package
    - _Requirements: Testing Strategy_

  - [x] 1.4 הגדרת Shared Types & Interfaces
    - יצירת קובץ `packages/shared/src/types.ts` עם כל ה-interfaces מהעיצוב
    - הגדרת `SessionToken`, `NumericAlias`, `SystemPrompt`, `PromptClause`
    - הגדרת `Room`, `JoinResult`, `RawMessage`, `ProcessedMessage`
    - הגדרת `ReputationProfile`, `ReputationStar`, `SummaryReport`
    - הגדרת `HeatmapState`, `SuperTopicNode`, `SubTopicBubble`
    - export של כל הטיפוסים מ-index
    - _Requirements: 1.1, 2.1, 3.1, 5.1, 6.1, 7.2, 9.1_

  - [x] 1.5 הגדרת סכמת PostgreSQL (Migrations)
    - יצירת migration ראשוני עם טבלאות: `super_topics`, `sub_topics`, `chat_rooms`, `summary_reports`, `reputation`, `consensus_stats`
    - הגדרת אינדקסים ו-foreign keys
    - יצירת seed data לנושאי-על ותתי-נושאים לדוגמה
    - _Requirements: 8.1, 9.1_

  - [x] 1.6 הגדרת Redis Schemas & Connection
    - יצירת מודול `redis-client.ts` עם connection pool
    - הגדרת key patterns: `room:*`, `tabs:*`, `session:*`, `heatmap:*`, `vote:*`, `aliases:*`
    - יצירת utility functions ל-serialize/deserialize
    - _Requirements: 1.1, 2.3, 9.1_

- [x] 2. Checkpoint - תשתית
  - ודאו שכל הקבצים נוצרו, TypeScript מתקמפל ללא שגיאות, והבדיקות הבסיסיות רצות.

- [x] 3. Anonymous Session Manager — ליבה
  - [x] 3.1 מימוש createSession
    - יצירת `packages/backend/src/services/session-manager.ts`
    - מימוש `createSession()`: יצירת UUID v4 token, שמירה ב-Redis ללא IP
    - הגדרת TTL לסשן (24 שעות)
    - _Requirements: 1.2, 1.3_

  - [x] 3.2 מימוש validateSession
    - מימוש `validateSession(token)`: בדיקת קיום ב-Redis, עדכון lastActivity
    - החזרת `boolean` — true אם הסשן תקף
    - _Requirements: 1.2_

  - [x] 3.3 מימוש assignAlias ו-getAlias
    - מימוש `assignAlias(sessionToken, roomId)`: הקצאת מספר 1-5 ייחודי בחדר
    - שמירה ב-Redis Hash `aliases:{roomId}`
    - מימוש `getAlias(sessionToken, roomId)`: החזרת הכינוי הקיים או null
    - _Requirements: 1.1, 1.4_

  - [ ]* 3.4 בדיקת מאפיין: ייחודיות כינויים מספריים
    - **Property 1: ייחודיות כינויים מספריים בחדר**
    - בדיקת fast-check: לכל סדרת פעולות join, כל הכינויים ייחודיים ובטווח 1-5
    - **Validates: Requirements 1.1**

  - [ ]* 3.5 בדיקות יחידה ל-Session Manager
    - בדיקת יצירת session ללא IP
    - בדיקת session expired
    - בדיקת session recovery (preserveAlias)
    - _Requirements: 1.2, 1.3, 1.5_

- [x] 4. Chat Room Manager — ניהול חדרים
  - [x] 4.1 מימוש createRoom
    - יצירת `packages/backend/src/services/chat-room-manager.ts`
    - מימוש `createRoom(subTopicId, systemPrompt, founders)`: ולידציית prompt (1-5 סעיפים, 1-5 שורות), founders (1-5)
    - שמירת מצב חדר ב-Redis Hash
    - _Requirements: 3.1, 3.2_

  - [x] 4.2 מימוש joinRoom עם אכיפת מגבלות
    - מימוש `joinRoom(roomId, sessionToken)`: בדיקת room_full (max 5), בדיקת tab_limit (max 5 tabs)
    - הקצאת alias דרך Session Manager
    - עדכון Redis: הוספה ל-participants, הוספה ל-tabs:{session}
    - החזרת `JoinResult` עם alias או סיבת דחייה
    - _Requirements: 2.1, 2.2, 2.3, 2.4_

  - [x] 4.3 מימוש leaveRoom וסגירת חדר
    - מימוש `leaveRoom(roomId, sessionToken)`: הסרה מ-participants, הסרה מ-tabs
    - כשהחדר ריק — trigger ל-Summary Generator
    - עדכון status ל-closing
    - _Requirements: 7.1_

  - [x] 4.4 מימוש getActiveRooms ו-getRoomState
    - מימוש `getActiveRooms(sessionToken)`: קבלת רשימת חדרים פעילים מ-Redis Set
    - מימוש `getRoomState(roomId)`: קבלת מצב חדר מלא
    - _Requirements: 2.3_

  - [ ]* 4.5 בדיקת מאפיין: מגבלת קיבולת חדר
    - **Property 2: מגבלת קיבולת חדר**
    - בדיקת fast-check: לכל סדרת join/leave, מספר משתתפים לא עולה על 5
    - **Validates: Requirements 2.1, 2.2**

  - [ ]* 4.6 בדיקת מאפיין: מגבלת חוצצים
    - **Property 3: מגבלת חוצצים למשתמש**
    - בדיקת fast-check: לכל סדרת open/close tabs, מספר חוצצים לא עולה על 5
    - **Validates: Requirements 2.3, 2.4**

  - [ ]* 4.7 בדיקת מאפיין: תיקוף מבנה פרומפט ומייסדים
    - **Property 4: תיקוף מבנה פרומפט ומייסדים**
    - בדיקת fast-check: ולידציה מקבלת 1-5 סעיפים עם 1-5 שורות, ודוחה את השאר
    - בדיקת fast-check: מייסדים 1-5 מתקבלים, מעל 5 נדחים
    - **Validates: Requirements 3.1, 3.2**

  - [ ]* 4.8 בדיקות יחידה ל-Chat Room Manager
    - בדיקת createRoom עם prompt תקין ולא תקין
    - בדיקת joinRoom כשהחדר מלא
    - בדיקת leaveRoom ו-trigger סיכום
    - _Requirements: 2.1, 2.2, 3.1_

- [x] 5. Voting Service — הצבעה דמוקרטית
  - [x] 5.1 מימוש proposeChange
    - יצירת `packages/backend/src/services/voting-service.ts`
    - מימוש `proposeChange(roomId, proposerAlias, newPrompt)`: יצירת vote ב-Redis עם TTL
    - broadcast הודעה לכל המשתתפים בחדר על הצעה חדשה
    - _Requirements: 4.1, 4.4_

  - [x] 5.2 מימוש castVote ו-getVoteStatus
    - מימוש `castVote(voteId, voterAlias, inFavor)`: שמירת הצבעה, בדיקת סף (3+)
    - אם 3+ בעד — אישור ועדכון systemPrompt בחדר
    - אם רוב נגד — דחייה
    - מימוש `getVoteStatus(voteId)`: החזרת מצב ההצבעה
    - broadcast תוצאה לכל המשתתפים
    - _Requirements: 4.2, 4.3_

  - [ ]* 5.3 בדיקת מאפיין: סף הצבעה דמוקרטי
    - **Property 5: סף הצבעה דמוקרטי**
    - בדיקת fast-check: הצעה מאושרת אם"ם 3+ מצביעים בעד
    - בדיקה שהפרומפט משתנה רק בעת אישור
    - **Validates: Requirements 4.2, 4.3**

  - [ ]* 5.4 בדיקות יחידה ל-Voting Service
    - בדיקת הצעה עם 2 קולות (דחייה)
    - בדיקת הצעה עם 3 קולות (אישור)
    - בדיקת הצבעה כפולה מאותו משתתף
    - _Requirements: 4.1, 4.2, 4.3_

- [x] 6. Checkpoint - שירותי ליבה Backend
  - ודאו שכל הבדיקות עוברות. שאלו את המשתמש אם יש שאלות.

- [ ] 7. AI Mediator Service — תיווך הודעות
  - [x] 7.1 מימוש detectPII ו-detectProfessionalInfo
    - יצירת `packages/backend/src/services/ai-mediator.ts`
    - מימוש `detectPII(content)`: קריאה ל-OpenAI לזיהוי שם, כתובת, ת.ז., עיר
    - מימוש `detectProfessionalInfo(content)`: זיהוי מקצוע, תואר, שיוך מקצועי
    - החזרת `PIIDetectionResult` / `ProfessionalInfoResult`
    - _Requirements: 5.2, 5.3_

  - [ ] 7.2 מימוש detectOffensiveContent
    - מימוש `detectOffensiveContent(content)`: זיהוי איומים, hate speech, profanity
    - החזרת `OffensiveDetectionResult` עם severity ו-types
    - _Requirements: 5.5_

  - [x] 7.3 מימוש rewriteMessage (שכתוב מלא)
    - מימוש `rewriteMessage(content, context)`: שכתוב מלא של הודעה עם מידע מזהה
    - יצירת תוכן חדש הקשור לנושא הדיון — ללא שימור הרעיון המקורי
    - שימוש ב-RoomContext (subTopic, discussionPhase) לבניית תוכן רלוונטי
    - _Requirements: 5.4_

  - [x] 7.4 מימוש transformMessage (טרנספורמציה קונסטרוקטיבית)
    - מימוש `transformMessage(content, context)`: שיפור מבני של הודעה נקייה
    - שמירה על הרעיון המהותי + הפיכה לקונסטרוקטיבי
    - _Requirements: 5.6, 5.7_

  - [x] 7.5 מימוש processMessage — הפונקציה המרכזית
    - מימוש `processMessage(input, context)`: orchestration מלא
    - Flow: detectPII → detectProfessional → detectOffensive → transform/rewrite/filter
    - החזרת `ProcessedMessage` עם `processingType` מתאים
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7_

  - [x] 7.6 מימוש Error Handling ל-AI Mediator
    - מימוש `onTimeout`: הכנסת הודעה לתור + הודעת "מעבד..."
    - מימוש `onInvalidResponse`: retry עם exponential backoff (מקסימום 3)
    - מימוש `onRateLimit`: throttling + queue
    - מימוש `onProlongedOutage`: הודעה לחדר
    - _Requirements: Error Handling Strategy_

  - [ ]* 7.7 בדיקת מאפיין: הסרת מידע מזהה
    - **Property 6: הסרת מידע מזהה מהודעות**
    - בדיקת fast-check עם mocked AI: הודעות עם PII → output ללא PII, שכתוב מלא
    - **Validates: Requirements 5.2, 5.3, 5.4**

  - [ ]* 7.8 בדיקת מאפיין: סינון תוכן פוגעני
    - **Property 7: סינון תוכן פוגעני**
    - בדיקת fast-check עם mocked AI: הודעות עם תוכן פוגעני → filtered
    - **Validates: Requirements 5.5**

  - [ ]* 7.9 בדיקות יחידה ל-AI Mediator
    - בדיקת הודעה נקייה → transformed
    - בדיקת הודעה עם שם → rewritten
    - בדיקת הודעה עם איומים → filtered
    - בדיקת timeout → queued message
    - _Requirements: 5.1-5.7_

- [x] 8. Reputation Engine — מנוע מוניטין
  - [x] 8.1 מימוש updateReputation
    - יצירת `packages/backend/src/services/reputation-engine.ts`
    - מימוש `updateReputation(sessionToken, event)`: עדכון ציון לפי סוג אירוע
    - טיפול ב-4 סוגי אירועים: time_spent, like_received, vote_received, prompt_approved
    - עדכון Redis (cache) + PostgreSQL (persistent)
    - _Requirements: 6.6_

  - [x] 8.2 מימוש calculateReputation ו-getSubTopicReputation
    - מימוש `calculateReputation(sessionToken)`: חישוב פרופיל מוניטין מלא עם 5 כוכבים
    - מימוש `getSubTopicReputation(sessionToken, subTopicId)`: ציון ספציפי לתת-נושא
    - מיפוי score → star intensity (0-1)
    - _Requirements: 6.3, 6.4_

  - [x] 8.3 מימוש getReputationBreakdown
    - מימוש `getReputationBreakdown(sessionToken)`: פירוט מלא למודל
    - כולל: timeSpent, likesReceived, votesReceived, approvedPromptInitiatives, bySubTopic
    - _Requirements: 6.5_

  - [ ]* 8.4 בדיקת מאפיין: מאפייני חישוב מוניטין
    - **Property 8: מאפייני חישוב מוניטין**
    - בדיקת fast-check: score תמיד 0-100, monotonically non-decreasing עם events חיוביים
    - בדיקת מיפוי monotonic: score גבוה → intensity גבוה
    - **Validates: Requirements 6.4, 6.6**

  - [ ]* 8.5 בדיקות יחידה ל-Reputation Engine
    - בדיקת חישוב ראשוני (score 0)
    - בדיקת עדכון אחרי like
    - בדיקת פירוט breakdown
    - _Requirements: 6.1-6.6_

- [x] 9. Summary Generator — דוחות סיכום
  - [x] 9.1 מימוש generateReport
    - יצירת `packages/backend/src/services/summary-generator.ts`
    - מימוש `generateReport(roomId, messages, participants)`: קריאה ל-OpenAI לסיכום
    - הפקת 5-10 מסקנות ממצות
    - בניית `SummaryReport` מלא עם כל השדות הנדרשים
    - שמירה ב-PostgreSQL (טבלת summary_reports)
    - _Requirements: 7.1, 7.2_

  - [x] 9.2 חישוב דירוג משתתפים ומשך דיון
    - חישוב participantRatings: alias + subTopicStars לכל משתתף
    - חישוב duration (minutes), dateRange
    - ציון רמת משתתפים (כוכבים) בדוח
    - _Requirements: 7.4_

  - [x] 9.3 Trigger עדכון Heatmap אחרי שמירת דוח
    - לאחר שמירת דוח — קריאה ל-Heatmap Aggregator עם הדוח החדש
    - עדכון consensus_stats ב-PostgreSQL
    - _Requirements: 7.3, 8.3_

  - [ ]* 9.4 בדיקת מאפיין: שלמות דוח סיכום
    - **Property 9: שלמות דוח סיכום**
    - בדיקת fast-check: כל דוח מכיל את כל השדות הנדרשים, 5-10 מסקנות
    - **Validates: Requirements 7.2, 7.4**

  - [ ]* 9.5 בדיקות יחידה ל-Summary Generator
    - בדיקת הפקת דוח עם 5 מסקנות
    - בדיקת הפקת דוח עם 10 מסקנות
    - בדיקת שמירה ב-DB ו-trigger heatmap
    - _Requirements: 7.1-7.4_

- [x] 10. Heatmap Aggregator — אגרגציית מפת חום
  - [x] 10.1 מימוש getHeatmapState
    - יצירת `packages/backend/src/services/heatmap-aggregator.ts`
    - מימוש `getHeatmapState()`: קריאה מ-PostgreSQL של כל super_topics + sub_topics
    - בניית `HeatmapState` עם size, saturation, isPulsing לכל בועה
    - _Requirements: 9.1, 9.2, 9.3_

  - [x] 10.2 מימוש updateFromReport
    - מימוש `updateFromReport(report)`: עדכון consensus_level של תת-נושא
    - חישוב saturation חדש (0=קיטוב, 1=קונצנזוס)
    - עדכון size (active users + open rooms)
    - שמירה ב-Redis (heatmap:{subTopicId}) ו-PostgreSQL
    - _Requirements: 9.4, 8.3_

  - [x] 10.3 מימוש זיהוי שבירת קונצנזוס (Pulse)
    - חישוב |C - R| (הפרש בין קונצנזוס ישן לדוח חדש)
    - אם חוצה סף significance → הפעלת isPulsing=true
    - publish event ב-Redis Pub/Sub: `heatmap-pulse`
    - _Requirements: 9.5, 13.4_

  - [x] 10.4 מימוש getSubTopicDetails ו-findMaxDisagreementRoom
    - מימוש `getSubTopicDetails(subTopicId)`: consensusPercentage, highRatedActiveUsers, maxDisagreementRoomId
    - מימוש `findMaxDisagreementRoom(subTopicId)`: מציאת חדר עם פער דעות מקסימלי
    - _Requirements: 10.2, 10.3_

  - [ ]* 10.5 בדיקת מאפיין: נכונות חישוב קונצנזוס
    - **Property 10: נכונות חישוב קונצנזוס**
    - בדיקת fast-check: ערך קונצנזוס תמיד 0-100, משקף הסכמה weighted
    - **Validates: Requirements 8.3**

  - [ ]* 10.6 בדיקת מאפיין: מונוטוניות מיפוי מפת חום
    - **Property 11: מונוטוניות מיפוי מפת חום**
    - בדיקת fast-check: activity גבוה → size גבוה, consensus גבוה → saturation גבוה
    - **Validates: Requirements 9.2, 9.3**

  - [ ]* 10.7 בדיקת מאפיין: זיהוי שבירת קונצנזוס
    - **Property 12: זיהוי שבירת קונצנזוס והפעלת הבהוב**
    - בדיקת fast-check: |C - R| > threshold → pulse triggered
    - **Validates: Requirements 9.5, 13.4**

  - [ ]* 10.8 בדיקת מאפיין: בחירת חדר עם פער דעות מקסימלי
    - **Property 13: בחירת חדר עם פער דעות מקסימלי**
    - בדיקת fast-check: תמיד נבחר החדר עם ה-gap הגדול ביותר
    - **Validates: Requirements 10.3**

  - [ ]* 10.9 בדיקות יחידה ל-Heatmap Aggregator
    - בדיקת getHeatmapState ריק
    - בדיקת updateFromReport ועדכון saturation
    - בדיקת pulse trigger כשקונצנזוס נשבר
    - _Requirements: 9.1-9.5_

- [x] 11. AI Suggestion Service — הצעות חכמות
  - [x] 11.1 מימוש suggestPrompt
    - יצירת `packages/backend/src/services/ai-suggestion.ts`
    - מימוש `suggestPrompt(subTopicId)`: קריאה ל-OpenAI עם נתוני consensus היסטוריים
    - אם יש מספיק דאטה → הצעה מבוססת historical_data עם confidence
    - אם אין מספיק דאטה → הצעה generic_principles
    - _Requirements: 14.1, 14.2, 14.4_

  - [ ]* 11.2 בדיקות יחידה ל-AI Suggestion
    - בדיקת הצעה עם דאטה היסטורי (mocked)
    - בדיקת הצעה ללא דאטה → generic
    - בדיקת מבנה prompt תקין (1-5 סעיפים)
    - _Requirements: 14.1-14.4_

- [x] 12. Checkpoint - כל שירותי Backend
  - ודאו שכל הבדיקות עוברות, כל השירותים מתקמפלים. שאלו את המשתמש אם יש שאלות.

- [x] 13. WebSocket & REST API Layer
  - [x] 13.1 הקמת Express Server + Socket.IO
    - יצירת `packages/backend/src/server.ts`: Express app + HTTP server + Socket.IO
    - הגדרת CORS, middleware בסיסי
    - חיבור ל-Redis ו-PostgreSQL
    - _Requirements: 11.1 (תשתית)_

  - [x] 13.2 REST API — Session & Room Endpoints
    - `POST /api/session` — createSession (ללא IP)
    - `POST /api/rooms` — createRoom
    - `GET /api/rooms/:id` — getRoomState
    - `GET /api/rooms/active` — getActiveRooms
    - middleware: validateSession על כל route
    - _Requirements: 1.1, 2.1, 3.1_

  - [x] 13.3 REST API — Heatmap & Knowledge Base Endpoints
    - `GET /api/heatmap` — getHeatmapState (ללא auth — נגיש לכל גולש)
    - `GET /api/heatmap/:subTopicId` — getSubTopicDetails
    - `GET /api/reports` — רשימת דוחות סיכום (ללא auth)
    - `GET /api/reports/:id` — דוח ספציפי
    - `GET /api/consensus/:subTopicId` — סטטיסטיקות קונצנזוס
    - _Requirements: 8.1, 8.4, 9.1_

  - [x] 13.4 REST API — Reputation & Suggestions
    - `GET /api/reputation` — getReputationBreakdown (דורש session)
    - `GET /api/reputation/:subTopicId` — getSubTopicReputation
    - `GET /api/suggest/:subTopicId` — suggestPrompt
    - _Requirements: 6.2, 6.5, 14.1_

  - [x] 13.5 WebSocket Events — Chat Room
    - Event `join-room`: הצטרפות + broadcast participant list
    - Event `leave-room`: עזיבה + broadcast
    - Event `send-message`: עיבוד דרך AI Mediator → broadcast processed message
    - Event `message-processing`: הודעת "מעבד..." למשתמש ששלח
    - _Requirements: 5.1, 1.4, 2.2_

  - [x] 13.6 WebSocket Events — Voting & Reputation
    - Event `propose-change`: יצירת הצבעה + broadcast להצעה
    - Event `cast-vote`: הצבעה + broadcast תוצאה
    - Event `reputation-update`: broadcast עדכון מוניטין למשתמש הרלוונטי
    - Event `like-message`: שליחת like + עדכון reputation
    - _Requirements: 4.1, 4.2, 6.6_

  - [x] 13.7 WebSocket Events — Heatmap Real-time
    - Redis Pub/Sub listener: `heatmap-update` → broadcast לכל הלקוחות
    - Redis Pub/Sub listener: `heatmap-pulse` → broadcast pulse event
    - _Requirements: 9.4, 9.5, 13.2_

  - [ ]* 13.8 בדיקות יחידה ל-API Layer
    - Supertest: בדיקת session creation
    - Supertest: בדיקת room creation + join
    - Supertest: בדיקת heatmap endpoint (ללא auth)
    - Socket.IO mock: בדיקת send-message flow
    - _Requirements: 1.1, 2.1, 8.4_

- [x] 14. Checkpoint - Backend מלא
  - ודאו שכל ה-endpoints עובדים, WebSocket events מתקבלים, בדיקות עוברות. שאלו את המשתמש אם יש שאלות.

- [x] 15. Frontend — Dark Mode Shell & Layout
  - [x] 15.1 הגדרת Tailwind Dark Theme ו-Global Styles
    - הגדרת Tailwind config: colors (charcoal bg, gray-white text, accent neutrals)
    - הגדרת font-family: Inter / Roboto (sans-serif)
    - הגדרת dark mode כ-class strategy (class="dark" על html)
    - _Requirements: 11.1, 11.2_

  - [x] 15.2 מימוש App Layout Component
    - יצירת `packages/frontend/src/App.tsx`: layout ראשי
    - הפרדה ויזואלית: header (status bar) + main content area
    - Routing: home (heatmap), room/:id (chat), reports (knowledge base)
    - _Requirements: 11.5, 12.1_

  - [x] 15.3 מימוש Status Bar Component (Header)
    - יצירת `packages/frontend/src/components/StatusBar.tsx`
    - תצוגת 5 כינויים מספריים + סרגלי מוניטין
    - Tab bar: עד 5 חוצצים, flat design
    - _Requirements: 12.1, 12.3, 12.4_

  - [x] 15.4 מימוש Tab Manager Component
    - יצירת `packages/frontend/src/components/TabManager.tsx`
    - ניווט מהיר בין עד 5 צאטים פעילים
    - עיצוב flat + active indicator
    - הצגת שגיאה בניסיון פתיחת חוצץ שישי
    - _Requirements: 2.3, 2.4, 12.3_

- [x] 16. Frontend — Zustand State Management
  - [x] 16.1 הגדרת Session Store
    - יצירת `packages/frontend/src/stores/session-store.ts`
    - state: sessionToken, activeRooms, currentRoomId
    - actions: createSession, setCurrentRoom
    - _Requirements: 1.1, 2.3_

  - [x] 16.2 הגדרת Room Store
    - יצירת `packages/frontend/src/stores/room-store.ts`
    - state: participants, messages, systemPrompt, activeVote, roomStatus
    - actions: addMessage, updateParticipants, setVote, updatePrompt
    - _Requirements: 2.1, 4.1, 5.1_

  - [x] 16.3 הגדרת Reputation Store
    - יצירת `packages/frontend/src/stores/reputation-store.ts`
    - state: profile (5 stars), breakdown, selectedStar
    - actions: updateReputation, fetchBreakdown
    - _Requirements: 6.1, 6.5_

  - [x] 16.4 הגדרת Heatmap Store
    - יצירת `packages/frontend/src/stores/heatmap-store.ts`
    - state: heatmapState (superTopics + subTopics), selectedSuperTopic, hoveredSubTopic
    - actions: updateBubble, triggerPulse, zoomIn, zoomOut
    - _Requirements: 9.1, 9.4, 10.1_

  - [x] 16.5 הגדרת WebSocket Manager (Client)
    - יצירת `packages/frontend/src/services/socket-manager.ts`
    - חיבור Socket.IO client עם reconnection (3 ניסיונות)
    - רישום listeners לכל ה-events: message, vote, reputation-update, heatmap-update, heatmap-pulse
    - dispatch actions ל-stores בהתאם ל-events
    - _Requirements: 13.1, 13.2, 9.4_

- [x] 17. Frontend — Chat Room Component
  - [x] 17.1 מימוש ChatRoom Container
    - יצירת `packages/frontend/src/components/ChatRoom/ChatRoom.tsx`
    - layout: header (participants + reputation) + messages area + input bar
    - חיבור ל-room store ו-socket manager
    - _Requirements: 12.1, 12.2_

  - [x] 17.2 מימוש MessageBubble Component
    - יצירת `packages/frontend/src/components/ChatRoom/MessageBubble.tsx`
    - בועות טקסט מינימליסטיות: ללא תמונות פרופיל, ללא שמות
    - תצוגת כינוי מספרי בלבד + timestamp
    - כפתור like
    - _Requirements: 12.2, 1.4_

  - [x] 17.3 מימוש MessageInput Component
    - יצירת `packages/frontend/src/components/ChatRoom/MessageInput.tsx`
    - שדה טקסט + כפתור שליחה
    - תצוגת "מעבד..." בזמן AI processing
    - _Requirements: 5.1_

  - [x] 17.4 מימוש SystemPrompt Display & Agreement
    - יצירת `packages/frontend/src/components/ChatRoom/SystemPromptDisplay.tsx`
    - הצגת פרומפט בסיס בכניסה לחדר
    - כפתורי "מסכים" / "לא מסכים"
    - אם לא מסכים → הצעת חדרים חלופיים
    - _Requirements: 3.3, 3.4_

  - [x] 17.5 מימוש VotePanel Component
    - יצירת `packages/frontend/src/components/ChatRoom/VotePanel.tsx`
    - הצגת הצעת שינוי פרומפט + כפתורי הצבעה
    - תצוגת מצב הצבעה בזמן אמת (כמה בעד/נגד)
    - הודעת אישור/דחייה
    - _Requirements: 4.1, 4.2, 4.3_

  - [x] 17.6 מימוש Room Creation Flow
    - יצירת `packages/frontend/src/components/ChatRoom/CreateRoom.tsx`
    - טופס: בחירת תת-נושא, הגדרת פרומפט (1-5 סעיפים, 1-5 שורות)
    - תצוגת הצעת AI (suggestPrompt) + אפשרות לקבל/לדחות/לערוך
    - ולידציית מבנה prompt בצד client
    - _Requirements: 3.1, 3.2, 14.1, 14.3_

  - [ ]* 17.7 בדיקות יחידה ל-Chat Room Components
    - React Testing Library: בדיקת render של MessageBubble (ללא תמונה/שם)
    - בדיקת SystemPromptDisplay: כפתורי הסכמה/דחייה
    - בדיקת VotePanel: הצגת מצב הצבעה
    - _Requirements: 12.2, 3.3, 4.1_

- [x] 18. Frontend — Reputation Display
  - [x] 18.1 מימוש ReputationBar Component
    - יצירת `packages/frontend/src/components/Reputation/ReputationBar.tsx`
    - 5 כוכבים צבעוניים: כל כוכב בצבע ייחודי לתחום (ירוק=כלכלה, כחול=רפואה, אדום=ביטחון...)
    - intensity: בהיר=נמוך, כהה=גבוה (CSS opacity/brightness)
    - _Requirements: 6.1, 6.3, 6.4_

  - [x] 18.2 מימוש ReputationModal Component
    - יצירת `packages/frontend/src/components/Reputation/ReputationModal.tsx`
    - מודל שקוף למחצה בלחיצה על סרגל
    - פירוט: timeSpent, likes, votes, promptInitiatives, פילוח לפי נושאים
    - _Requirements: 6.5_

  - [x] 18.3 מימוש אנימציית עדכון מוניטין
    - אנימציה עדינה של שינוי brightness/color בכוכב בעת עדכון real-time
    - CSS transition: smooth, לא מסיחה
    - _Requirements: 13.1, 13.3_

- [x] 19. Checkpoint - Frontend Components בסיסיים
  - ודאו שכל הרכיבים מתרנדרים, Dark Mode פועל, בדיקות עוברות. שאלו את המשתמש אם יש שאלות.

- [x] 20. Frontend — Heatmap (D3.js)
  - [x] 20.1 מימוש HeatmapCanvas Component (D3 Base)
    - יצירת `packages/frontend/src/components/Heatmap/HeatmapCanvas.tsx`
    - יצירת SVG canvas עם D3.js
    - רינדור super_topics כאזורים, sub_topics כבועות
    - _Requirements: 9.1_

  - [x] 20.2 מימוש Bubble Rendering (Size + Saturation)
    - כל בועה: size = activity volume (users + rooms)
    - כל בועה: saturation = consensus level (בוהק=הסכמה, דהוי=קיטוב)
    - Color scheme תואם Dark Mode
    - _Requirements: 9.2, 9.3_

  - [x] 20.3 מימוש Zoom-in Interaction
    - לחיצה על super_topic → zoom-in לתתי-נושאים
    - אנימציית transition חלקה
    - כפתור "חזרה" לתצוגה ראשית
    - _Requirements: 10.1_

  - [x] 20.4 מימוש Hover Tooltip
    - hover על sub_topic → tooltip עם: אחוז הסכמה, משתמשי 5 כוכבים פעילים, כפתור "הצטרף"
    - כפתור "הצטרף לדיון בנקודת המחלוקת" → ניווט לחדר מתאים
    - _Requirements: 10.2, 10.3, 10.4_

  - [x] 20.5 מימוש Pulse Animation
    - אפקט הבהוב (pulse) על בועה כשקונצנזוס נשבר
    - CSS animation + D3 transition
    - משך זמן מוגבל (fades out)
    - _Requirements: 9.5, 13.4_

  - [x] 20.6 מימוש Real-time Heatmap Updates
    - האזנה ל-WebSocket events: heatmap-update, heatmap-pulse
    - עדכון D3 bubbles (size, saturation) בצורה מונפשת
    - trigger pulse effect כש-isPulsing=true
    - _Requirements: 9.4, 13.2_

  - [ ]* 20.7 בדיקות יחידה ל-Heatmap
    - בדיקת render בועות עם נתונים
    - בדיקת zoom-in interaction
    - בדיקת pulse animation triggered
    - _Requirements: 9.1-9.5_

- [x] 21. Frontend — Knowledge Base & Consensus Stats
  - [x] 21.1 מימוש KnowledgeBase Page
    - יצירת `packages/frontend/src/pages/KnowledgePage.tsx`
    - רשימת דוחות סיכום (ללא צורך בהרשמה)
    - סינון לפי super_topic / sub_topic
    - _Requirements: 8.1, 8.4_

  - [x] 21.2 מימוש SummaryReportCard Component
    - יצירת `packages/frontend/src/components/Knowledge/SummaryReportCard.tsx`
    - Card עם: נושא, תאריכים, משך, משתתפים, רמת משתתפים, מסקנות
    - עיצוב Dark Mode card (פינות מעוגלות)
    - _Requirements: 7.2, 11.3_

  - [x] 21.3 מימוש ConsensusPieChart Component
    - יצירת `packages/frontend/src/components/Knowledge/ConsensusPieChart.tsx`
    - D3.js pie chart: סטטיסטיקות קונצנזוס לכל תת-נושא
    - עדכון בזמן אמת כשדוח חדש נוסף
    - _Requirements: 8.2, 8.3_

- [x] 22. Checkpoint - Frontend מלא
  - ודאו שכל הדפים מתרנדרים, D3 מציג בועות, Dark Mode תקין. שאלו את המשתמש אם יש שאלות.

- [ ] 23. אינטגרציה מלאה — חיבור Frontend ↔ Backend
  - [x] 23.1 חיבור Session Flow
    - Frontend: קריאת `POST /api/session` בטעינה ראשונה
    - שמירת token ב-Zustand store
    - חיבור WebSocket עם session token
    - _Requirements: 1.1, 1.2_

  - [x] 23.2 חיבור Chat Room Flow מלא
    - יצירת חדר → join → send message → receive processed → leave
    - הצגת "מעבד..." בזמן AI processing
    - broadcast הודעות לכל המשתתפים
    - trigger סיכום בעזיבת משתתף אחרון
    - _Requirements: 2.1, 5.1, 7.1_

  - [x] 23.3 חיבור Voting Flow מלא
    - הצעת שינוי פרומפט → הצגת vote panel לכולם → הצבעה → תוצאה
    - עדכון UI בזמן אמת (כמה הצביעו)
    - עדכון systemPrompt בחדר אם אושר
    - _Requirements: 4.1, 4.2, 4.3_

  - [x] 23.4 חיבור Reputation Flow מלא
    - like message → reputation update event → UI animation
    - הצגת breakdown בלחיצה על סרגל
    - סרגל מוניטין בשורת סטטוס (header)
    - _Requirements: 6.1, 6.5, 6.6, 13.1_

  - [x] 23.5 חיבור Heatmap Real-time Flow מלא
    - טעינה ראשונית: `GET /api/heatmap`
    - עדכונים: WebSocket events → D3 transitions
    - Hover → `GET /api/heatmap/:subTopicId` → tooltip
    - "הצטרף" → navigate to room
    - _Requirements: 9.1, 9.4, 10.1, 10.2, 10.3_

  - [ ] 23.6 חיבור Knowledge Base Flow
    - טעינה: `GET /api/reports` → רשימה
    - סינון לפי נושא
    - `GET /api/consensus/:subTopicId` → pie charts
    - נגיש ללא הרשמה
    - _Requirements: 8.1, 8.2, 8.4_

  - [x] 23.7 חיבור AI Suggestion Flow
    - יצירת חדר → `GET /api/suggest/:subTopicId` → הצגת הצעה
    - כפתורי "קבל" / "דחה" / "ערוך"
    - _Requirements: 14.1, 14.3_

  - [ ]* 23.8 בדיקות אינטגרציה — AI Mediator ↔ OpenAI
    - בדיקת שכתוב הודעה עם PII (mocked OpenAI)
    - בדיקת transform הודעה נקייה
    - בדיקת timeout ו-retry
    - _Requirements: 5.1-5.7_

  - [ ]* 23.9 בדיקות אינטגרציה — Summary ↔ Heatmap
    - בדיקת עדכון heatmap אחרי סגירת חדר
    - בדיקת pulse triggered כשקונצנזוס משתנה
    - _Requirements: 7.3, 9.4, 9.5_

  - [ ]* 23.10 בדיקות אינטגרציה — WebSocket ↔ Chat
    - בדיקת broadcast הודעה לכל המשתתפים
    - בדיקת join/leave events
    - בדיקת reconnection
    - _Requirements: 5.1, 2.1_

- [x] 24. Checkpoint סופי — אינטגרציה מלאה
  - ודאו שכל הזרימות פועלות end-to-end, כל הבדיקות עוברות. שאלו את המשתמש אם יש שאלות.

## Notes

- משימות המסומנות ב-`*` הן אופציונליות (בדיקות) וניתן לדלג עליהן ל-MVP מהיר יותר
- כל משימה מפנה לדרישות ספציפיות (Requirements) לעקיבות
- Checkpoints מבטיחים ולידציה הדרגתית
- בדיקות מאפיין (Property-Based Tests) מאמתות מאפייני נכונות אוניברסליים
- בדיקות יחידה מאמתות מקרי קצה ודוגמאות ספציפיות
- הסדר: תשתית → מודלים → לוגיקה → תקשורת → UI → אינטגרציה
- כל ה-frontend ב-TypeScript + React, כל ה-backend ב-TypeScript + Node.js

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3"] },
    { "id": 1, "tasks": ["1.4", "1.5", "1.6"] },
    { "id": 2, "tasks": ["3.1", "3.2"] },
    { "id": 3, "tasks": ["3.3"] },
    { "id": 4, "tasks": ["3.4", "3.5", "4.1"] },
    { "id": 5, "tasks": ["4.2", "4.3", "4.4"] },
    { "id": 6, "tasks": ["4.5", "4.6", "4.7", "4.8", "5.1"] },
    { "id": 7, "tasks": ["5.2"] },
    { "id": 8, "tasks": ["5.3", "5.4", "7.1", "7.2", "8.1"] },
    { "id": 9, "tasks": ["7.3", "7.4", "8.2", "8.3"] },
    { "id": 10, "tasks": ["7.5", "7.6", "8.4", "8.5"] },
    { "id": 11, "tasks": ["7.7", "7.8", "7.9", "9.1"] },
    { "id": 12, "tasks": ["9.2", "9.3", "11.1"] },
    { "id": 13, "tasks": ["9.4", "9.5", "11.2", "10.1"] },
    { "id": 14, "tasks": ["10.2", "10.3", "10.4"] },
    { "id": 15, "tasks": ["10.5", "10.6", "10.7", "10.8", "10.9"] },
    { "id": 16, "tasks": ["13.1"] },
    { "id": 17, "tasks": ["13.2", "13.3", "13.4"] },
    { "id": 18, "tasks": ["13.5", "13.6", "13.7", "13.8"] },
    { "id": 19, "tasks": ["15.1", "15.2"] },
    { "id": 20, "tasks": ["15.3", "15.4", "16.1", "16.2", "16.3", "16.4"] },
    { "id": 21, "tasks": ["16.5", "17.1"] },
    { "id": 22, "tasks": ["17.2", "17.3", "17.4", "17.5", "17.6"] },
    { "id": 23, "tasks": ["17.7", "18.1", "18.2", "18.3"] },
    { "id": 24, "tasks": ["20.1"] },
    { "id": 25, "tasks": ["20.2", "20.3", "20.4", "20.5"] },
    { "id": 26, "tasks": ["20.6", "20.7", "21.1"] },
    { "id": 27, "tasks": ["21.2", "21.3"] },
    { "id": 28, "tasks": ["23.1"] },
    { "id": 29, "tasks": ["23.2", "23.3", "23.4", "23.5"] },
    { "id": 30, "tasks": ["23.6", "23.7"] },
    { "id": 31, "tasks": ["23.8", "23.9", "23.10"] }
  ]
}
```
