# Requirements Document

## Introduction

שדרוג מפת החום של Omnis ממודל בועות עגולות לדשבורד סטטיסטי מבוסס אריחים מלבניים. השדרוג כולל מערכת פילטרים מתקדמת (קונצנזוס, פופולריות, הזזת עמדה), ציר זמן היסטורי, מנגנון מועדפים, ומבנה היררכי של נושאי-על (Super Topics). מפת החום נשארת תצוגה פסיבית בלבד — היא משקפת דינמיקה מחדרי הצאט ומאגר הידע ואינה מאפשרת עריכה ישירה של תתי-נושאים.

## Glossary

- **מפת_החום (Heatmap)**: דף ייעודי (/heatmap) המציג דשבורד סטטיסטי של נושאים כאריחים מלבניים עם נתוני פעילות וקונצנזוס בזמן אמת
- **אריח (Tile)**: רכיב ויזואלי מלבני המייצג תת-נושא, המציג את שם הנושא, כותרת משנה דינמית, ועוצמת צבע לפי רמת קונצנזוס
- **כותרת_משנה_דינמית (Dynamic_Subtitle)**: טקסט המשתנה בהתאם למצב הנושא — "העדכון הכי חם" לנושאים עם שינוי עמדה מהיר, או "הקונצנזוס החדש" לנושאים עם הסכמה יציבה חדשה
- **טקסטורת_גל (Wave_Texture)**: דפוס ויזואלי (כגון Wave Pattern) המופיע על אריחים עם שינויי דעות מהירים כדי לייצג "דופק דיון"
- **פילטר_קונצנזוס (Consensus_Filter)**: מסנן המאפשר הצגת נושאים לפי רמת הסכמה — קונצנזוס חזק או קיטוב (הסכמה חלשה)
- **פילטר_פופולריות (Popularity_Filter)**: מסנן המאפשר הצגת נושאים לפי כמות חדרי צאט פתוחים וכמות משתתפים כוללת
- **פילטר_הזזת_עמדה (Position_Shift_Filter)**: שלד עתידי למסנן המודד פער בין מסמך הנחות מוצא ראשוני לסיכום סופי של דיון
- **ציר_זמן (Timeline_Slider)**: רכיב ממשק (Slider) המאפשר צפייה בהיסטוריית מפת החום לאורך זמן — מעברים מקיטוב לקונצנזוס ולהיפך
- **נקודת_זמן (Time_Snapshot)**: תמונת מצב של נתוני מפת החום ברגע נתון, הנשמרת לצורך הצגה בציר הזמן
- **מועדפים (Favorites)**: מנגנון סימון נושאים בכוכב המאפשר הבלטה ויזואלית ושמירה בין סשנים — ללא שימוש בצבעים (צבעים שמורים לקונצנזוס)
- **נושא_על (Super_Topic)**: קטגוריה ראשית המשמשת כנקודת עיגון במפה (11 קטגוריות קבועות)
- **תת_נושא (Sub_Topic)**: נושא ספציפי הנוצר אוטומטית מדינמיקת האתר, מוצג כאריח בתוך נושא-על
- **המערכת (System)**: פלטפורמת Omnis על כל רכיביה — פרונטאנד, בקאנד, ובסיסי נתונים

## Requirements

### Requirement 1: Tile-Based Visual Layout

**User Story:** As a visitor, I want to see topics displayed as rectangular tiles in a statistical dashboard layout, so that I can quickly scan and compare topic activity at a glance.

#### Acceptance Criteria

1. THE מפת_החום SHALL display each תת_נושא as a rectangular אריח instead of a circular bubble.
2. THE אריח SHALL display the topic name as its primary text label.
3. THE אריח SHALL display a כותרת_משנה_דינמית below the topic name — showing "העדכון הכי חם" when the topic has rapid opinion changes within the last 24 hours, or "הקונצנזוס החדש" when the topic has reached stable new consensus.
4. WHEN a תת_נושא has experienced more than 3 opinion-direction changes within the last 6 hours, THE אריח SHALL display a טקסטורת_גל overlay to indicate active discussion pulse.
5. THE אריח SHALL use color intensity (saturation) to represent the consensus level — high saturation for strong consensus and low saturation for polarization.
6. THE מפת_החום SHALL arrange tiles in a responsive grid layout that adapts to viewport width without page reload.

---

### Requirement 2: Consensus Filter

**User Story:** As a visitor, I want to filter the heatmap by consensus strength, so that I can focus on polarized topics with active debate or topics with clear agreement.

#### Acceptance Criteria

1. THE מפת_החום SHALL provide a פילטר_קונצנזוס control that allows selecting between "strong consensus" (consensus level above 70%), "weak consensus / polarized" (consensus level below 40%), or "all" (no filter applied).
2. WHEN a user selects "strong consensus" in the פילטר_קונצנזוס, THE מפת_החום SHALL display only tiles with consensus level above 70%.
3. WHEN a user selects "weak consensus / polarized" in the פילטר_קונצנזוס, THE מפת_החום SHALL display only tiles with consensus level below 40%.
4. WHEN a user changes the פילטר_קונצנזוס selection, THE מפת_החום SHALL update the displayed tiles without triggering a full page reload.

---

### Requirement 3: Popularity Filter

**User Story:** As a visitor, I want to filter topics by their popularity (number of open chat rooms and total participants), so that I can find the most actively discussed topics.

#### Acceptance Criteria

1. THE מפת_החום SHALL provide a פילטר_פופולריות control with a range slider for minimum number of open chat rooms (0 to maximum available) and a range slider for minimum total participants.
2. WHEN a user adjusts the open-rooms slider in the פילטר_פופולריות, THE מפת_החום SHALL display only tiles where the number of open chat rooms meets or exceeds the selected minimum.
3. WHEN a user adjusts the total-participants slider in the פילטר_פופולריות, THE מפת_החום SHALL display only tiles where the total participant count meets or exceeds the selected minimum.
4. WHEN a user changes any פילטר_פופולריות value, THE מפת_החום SHALL update the displayed tiles without triggering a full page reload.

---

### Requirement 4: Position Shift Filter (Skeleton)

**User Story:** As a product owner, I want a scaffolded position-shift filter in the UI, so that it can be activated later when sufficient data exists to measure the gap between initial assumptions and final discussion outcomes.

#### Acceptance Criteria

1. THE מפת_החום SHALL display a פילטר_הזזת_עמדה control in the filter panel with a disabled/inactive state and a tooltip explaining "מסנן זה יופעל כשיצטברו מספיק נתונים".
2. THE פילטר_הזזת_עמדה SHALL include a placeholder UI element (slider or dropdown) that is visually grayed out and non-interactive.
3. THE המערכת SHALL store the פילטר_הזזת_עמדה component code in a modular structure that allows future activation without refactoring the filter panel.

---

### Requirement 5: Historical Timeline Slider

**User Story:** As a visitor, I want to view the heatmap state at different points in time, so that I can observe how topics transitioned between polarization and consensus over time.

#### Acceptance Criteria

1. THE מפת_החום SHALL provide a ציר_זמן control (horizontal slider) that spans from the earliest available נקודת_זמן to the current time.
2. WHEN a user drags the ציר_זמן to a specific point, THE מפת_החום SHALL display the tile layout reflecting the consensus levels, activity counts, and dynamic subtitles as they were at that נקודת_זמן.
3. THE המערכת SHALL store periodic time snapshots (נקודת_זמן) of heatmap state at intervals of no more than 1 hour.
4. WHILE the ציר_זמן is positioned at a historical point, THE מפת_החום SHALL display an indicator label showing the selected date and time.
5. WHEN the user releases the ציר_זמן at the rightmost position (current time), THE מפת_החום SHALL resume displaying live real-time data.

---

### Requirement 6: Favorites (Star) Mechanism

**User Story:** As a user, I want to mark topics as favorites with a star icon, so that they appear more prominently and I can quickly find topics I care about across sessions.

#### Acceptance Criteria

1. THE אריח SHALL display a star icon that a user can click to toggle favorite status.
2. WHEN a user marks a תת_נושא as a favorite, THE מפת_החום SHALL visually elevate the favorited אריח by increasing its size or adding a distinct border — without changing its color (colors remain reserved for consensus level).
3. WHEN a user revisits the /heatmap page in a new session, THE מפת_החום SHALL display previously favorited topics with their elevated visual prominence.
4. THE המערכת SHALL persist favorite selections across browser sessions using local storage or server-side storage tied to the anonymous session.
5. WHEN a user clicks the star icon on an already-favorited תת_נושא, THE מפת_החום SHALL remove the favorite status and return the אריח to its default visual prominence.

---

### Requirement 7: Super-Topic Content Hierarchy

**User Story:** As a visitor, I want the heatmap organized by fixed super-topic categories displayed as anchor points, so that I can navigate the knowledge landscape by domain.

#### Acceptance Criteria

1. THE מפת_החום SHALL display the following 11 נושא_על categories as fixed anchor sections: מדעי הטבע והחיים, מתמטיקה ולוגיקה, הנדסה וטכנולוגיה, מדעי הרפואה והבריאות, פסיכולוגיה ומדעי הקוגניציה, מדעי החברה, כלכלה וניהול, מדעי המדינה וגיאופוליטיקה, מדעי הרוח, מדעי הסביבה והקיימות, אומנויות יישומיות ועיצוב.
2. THE מפת_החום SHALL group tiles (תת_נושא) visually under their parent נושא_על section.
3. WHEN a user clicks on a נושא_על anchor, THE מפת_החום SHALL scroll to or expand the corresponding section to show all its sub-topic tiles.
4. THE המערכת SHALL not allow users to create, edit, or delete תת_נושא entries directly within the heatmap interface.
5. THE תת_נושא tiles SHALL be created and updated exclusively from chat room activity and knowledge base data.

---

### Requirement 8: Read-Only Reflection Constraint

**User Story:** As a platform architect, I want the heatmap to function strictly as a read-only reflection of system activity, so that data integrity is maintained and topics are driven only by actual discourse.

#### Acceptance Criteria

1. THE מפת_החום SHALL not provide any UI controls for creating new sub-topics.
2. THE מפת_החום SHALL not provide any UI controls for editing existing sub-topic names or metadata.
3. THE מפת_החום SHALL not provide any UI controls for deleting or archiving sub-topics.
4. WHEN new chat room activity generates a previously unseen sub-topic, THE המערכת SHALL automatically create the corresponding אריח in the מפת_החום.
5. WHEN a sub-topic has had zero activity for an extended period, THE המערכת SHALL reduce its visual prominence (smaller tile size) rather than removing it.

---

### Requirement 9: Dedicated Page and Responsive Layout

**User Story:** As a user, I want the heatmap on its own dedicated page that works well on all screen sizes, so that I can explore topics comfortably from any device.

#### Acceptance Criteria

1. THE מפת_החום SHALL be accessible exclusively at the /heatmap route.
2. THE מפת_החום SHALL render a responsive tile grid that adapts column count based on viewport width — single column on mobile (below 640px), 2 columns on tablet (640px–1024px), and 3 or more columns on desktop (above 1024px).
3. WHEN a user applies any filter or interacts with the timeline, THE מפת_החום SHALL update the display without navigating away from /heatmap or triggering a full page reload.
4. THE מפת_החום SHALL maintain scroll position when filters are applied or changed.

---

### Requirement 10: Real-Time Updates via WebSocket

**User Story:** As a visitor viewing the heatmap, I want to see live changes as discussions happen, so that the data I see is always current without manual refresh.

#### Acceptance Criteria

1. WHEN a chat room closes and a summary report is generated, THE המערכת SHALL push updated consensus and activity data to the מפת_החום via WebSocket within 2 seconds.
2. WHEN a new chat room opens under a תת_נושא, THE המערכת SHALL update the corresponding אריח activity count in real-time via WebSocket.
3. WHEN a consensus breach is detected (opinion shift exceeding 15%), THE המערכת SHALL trigger the טקסטורת_גל animation on the relevant אריח via a WebSocket event.
4. WHILE the ציר_זמן is positioned at a historical point, THE המערכת SHALL pause real-time WebSocket updates to the tile display until the user returns to the current-time position.
