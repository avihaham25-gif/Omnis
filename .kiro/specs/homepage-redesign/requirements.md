# Requirements Document

## Introduction

עיצוב מחדש של דף הבית של פלטפורמת Omnis ("שיח בין רעיונות") לממשק מקצועי בסגנון פלטפורמת מסחר בזמן אמת (בהשראת Polymarket). הדף החדש יכלול שלושה אזורים מרכזיים: סרגל צד שמאלי עם חוצצי צ'אט פעילים, לוח מרכזי עם כרטיסי נושאים דינמיים, וכותרת עליונה עם ניווט וזהות מותגית. בנוסף, הדף ישלב נתונים חיצוניים מ-API של חדשות ומימון כדי להעשיר את כרטיסי הנושאים בנתונים בזמן אמת.

## Glossary

- **Homepage_Layout**: מבנה השלד של דף הבית המורכב משלושה אזורים: Sidebar, Dashboard, Header
- **Chat_Sidebar**: פאנל צף בצד שמאל המציג עד 5 חוצצי צ'אט פעילים, נגיש בכל עת
- **Topic_Dashboard**: אזור מרכזי המציג רשת (Grid) של כרטיסי נושאים בסגנון פלטפורמת מסחר
- **Topic_Card**: כרטיס בודד בלוח המרכזי המציג נתוני נושא בזמן אמת (שם, רמת קונצנזוס, פעילות, נתוני API)
- **Header_Bar**: כותרת עליונה הכוללת ניווט קטגוריות, באנרים, ושם האתר
- **Category_Banner**: רכיב ניווט בכותרת המאפשר מעבר מהיר בין קטגוריות נושאי-על
- **News_API_Service**: שירות המתחבר ל-NewsAPI או GNews לשליפת כותרות חדשות רלוונטיות לנושאים
- **Finance_API_Service**: שירות המתחבר ל-API פיננסי לקבלת נתונים דינמיים עבור נושאי כלכלה
- **Drilldown_Page**: עמוד פנימי שנפתח בלחיצה על קטגוריה, כולל כותרת נושא, מפת חום של תתי-נושאים, ונתוני API דינמיים
- **Deep_Navy_Theme**: ערכת צבעים כהה מבוססת כחול-כהה עמוק עם טקסטורות עדינות

## Requirements

### Requirement 1: Homepage Three-Zone Layout

**User Story:** As a visitor, I want a clear three-zone homepage layout, so that I can quickly access active chats, browse topic cards, and navigate categories without confusion.

#### Acceptance Criteria

1. THE Homepage_Layout SHALL render three distinct zones: Chat_Sidebar on the left, Topic_Dashboard in the center, and Header_Bar at the top.
2. THE Chat_Sidebar SHALL remain visible and accessible at all times regardless of scroll position (position: fixed or sticky behavior).
3. THE Topic_Dashboard SHALL occupy the remaining horizontal space between the Chat_Sidebar and the viewport edge.
4. THE Header_Bar SHALL span the full width of the viewport above both the Chat_Sidebar and Topic_Dashboard.
5. WHEN the viewport width is below 768px, THE Homepage_Layout SHALL collapse the Chat_Sidebar into a toggleable overlay panel.

---

### Requirement 2: Chat Sidebar

**User Story:** As a user, I want a floating sidebar with my active chat tabs, so that I can quickly switch between ongoing discussions without leaving the homepage.

#### Acceptance Criteria

1. THE Chat_Sidebar SHALL display up to 5 active chat tabs as a vertical list of compact cards.
2. WHEN a user clicks a chat tab in the Chat_Sidebar, THE Chat_Sidebar SHALL expand inline to show the chat room messages without navigating away from the homepage.
3. WHEN a user has no active chat rooms, THE Chat_Sidebar SHALL display an empty-state message indicating no active discussions.
4. THE Chat_Sidebar SHALL render as a floating panel with semi-transparent background and subtle border consistent with the Deep_Navy_Theme.
5. WHEN a chat room receives a new message, THE Chat_Sidebar SHALL display a visual notification indicator on the relevant tab.
6. THE Chat_Sidebar SHALL integrate with the existing Zustand room-store to retrieve active room data.

---

### Requirement 3: Topic Dashboard Grid

**User Story:** As a visitor, I want a grid of topic cards showing real-time data, so that I can quickly identify which topics are active and what the current consensus state is.

#### Acceptance Criteria

1. THE Topic_Dashboard SHALL display Topic_Cards in a responsive CSS Grid layout (minimum 2 columns on medium screens, 3-4 columns on large screens).
2. EACH Topic_Card SHALL display: topic name, current consensus percentage, number of active participants, number of open rooms, and a mini activity indicator.
3. THE Topic_Card SHALL use visual intensity (color saturation or brightness) to represent consensus level: high saturation for strong consensus, low saturation for polarization.
4. WHEN heatmap data updates via WebSocket, THE Topic_Dashboard SHALL re-render affected Topic_Cards within 500ms.
5. THE Topic_Dashboard SHALL source its data from the existing Zustand heatmap-store.
6. WHEN a visitor clicks a Topic_Card, THE Homepage_Layout SHALL navigate to the Drilldown_Page for that category.

---

### Requirement 4: Header Bar with Navigation and Branding

**User Story:** As a visitor, I want a header with category navigation and clear branding, so that I can understand the platform's identity and quickly filter topics by category.

#### Acceptance Criteria

1. THE Header_Bar SHALL display the site name "Omnis" in English on the right side with the subtitle "Ideas exchanging, not people" below it.
2. THE Header_Bar SHALL display Category_Banners in the center area allowing one-click navigation to super-topic categories.
3. WHEN a visitor clicks a Category_Banner, THE Homepage_Layout SHALL filter the Topic_Dashboard to show only Topic_Cards belonging to that category.
4. THE Header_Bar SHALL remain fixed at the top of the viewport during scrolling.
5. THE Header_Bar SHALL use the Deep_Navy_Theme with a subtle glass-morphism effect consistent with the existing application header.

---

### Requirement 5: Deep Navy Dark Mode Theme

**User Story:** As a user, I want a professional dark interface with deep navy tones, so that the platform feels like a real-time data platform and is comfortable for extended use.

#### Acceptance Criteria

1. THE Homepage_Layout SHALL use a Deep_Navy_Theme with primary background color in the range of #0a0e1a to #0f1629 (deep navy-black).
2. THE Deep_Navy_Theme SHALL apply subtle dark textures or gradients to background surfaces to add visual depth without cluttering the interface.
3. THE Topic_Card SHALL use slightly elevated surface colors (lighter navy) with card borders providing subtle separation.
4. THE Deep_Navy_Theme SHALL maintain WCAG AA contrast ratios (minimum 4.5:1) for all text elements against their background.
5. THE Deep_Navy_Theme SHALL extend the existing Tailwind CSS configuration without replacing the current charcoal-based color tokens already used in the application.

---

### Requirement 6: News API Integration

**User Story:** As a visitor, I want topic cards enriched with current headlines, so that I can see how real-world events relate to ongoing platform discussions.

#### Acceptance Criteria

1. THE News_API_Service SHALL fetch relevant headlines from NewsAPI or GNews for each super-topic category.
2. WHEN the homepage loads, THE Topic_Dashboard SHALL display up to 2 headline snippets per Topic_Card sourced from the News_API_Service.
3. IF the News_API_Service fails to return data within 3 seconds, THEN THE Topic_Card SHALL render without external headlines and display only platform-native data.
4. THE News_API_Service SHALL cache API responses for a minimum of 5 minutes to avoid excessive external API calls.
5. THE News_API_Service SHALL be implemented as a backend proxy endpoint to avoid exposing API keys on the client.

---

### Requirement 7: Finance API Integration

**User Story:** As a visitor viewing economy-related topics, I want dynamic financial charts, so that I can correlate economic data with the platform's discourse on economic issues.

#### Acceptance Criteria

1. WHEN a Topic_Card belongs to an economy-related category, THE Topic_Card SHALL display a mini line chart showing relevant financial data.
2. THE Finance_API_Service SHALL fetch market data from a public financial API (such as Alpha Vantage or Yahoo Finance) for economy-related sub-topics.
3. IF the Finance_API_Service fails to return data within 3 seconds, THEN THE Topic_Card SHALL render the card without financial chart and display a placeholder indicator.
4. THE mini line chart SHALL be rendered using the existing D3.js library already in the project dependencies.
5. THE Finance_API_Service SHALL cache API responses for a minimum of 15 minutes for non-critical market data.
6. THE Finance_API_Service SHALL be implemented as a backend proxy endpoint to avoid exposing API keys on the client.

---

### Requirement 8: Category Drilldown Page

**User Story:** As a visitor, I want to drill into a category to see its sub-topics as a heatmap with enriched API data, so that I can find the specific discussion that interests me.

#### Acceptance Criteria

1. WHEN a visitor navigates to the Drilldown_Page, THE Drilldown_Page SHALL display the category title prominently at the top.
2. THE Drilldown_Page SHALL render the existing HeatmapCanvas component filtered to show only sub-topics within the selected super-topic.
3. THE Drilldown_Page SHALL display API-sourced dynamic content (news headlines and/or financial charts) relevant to the selected category in a dedicated panel alongside the heatmap.
4. WHEN a visitor clicks a sub-topic bubble on the Drilldown_Page heatmap, THE Drilldown_Page SHALL navigate to the relevant chat room or show room-creation options.
5. THE Drilldown_Page SHALL reuse the existing heatmap-store and HeatmapCanvas components from the current codebase.

---

### Requirement 9: Implementation Priority — Layout First

**User Story:** As a developer, I want to implement the layout skeleton first and then integrate APIs, so that the page structure is solid before adding data dependencies.

#### Acceptance Criteria

1. THE Homepage_Layout SHALL be implementable as a standalone shell (Header_Bar, Chat_Sidebar, Topic_Dashboard zones) with placeholder content before any API integration.
2. THE Chat_Sidebar SHALL be fully functional (tab switching, room display) before API data populates the Topic_Dashboard cards.
3. WHEN the layout skeleton is complete, THE Topic_Dashboard SHALL display Topic_Cards with platform-native data (from heatmap-store) even without external API responses.
4. THE News_API_Service and Finance_API_Service SHALL be additive modules that enhance Topic_Cards without being required for the base page to render.
