# Changelog

## [1.3.0] - In Progress

**Base:** `release/v1.2.0`  
**Branch:** `feature/room-discovery`

### Overview

Version 1.3.0 introduces **Room Discovery** — a dedicated UI for finding, filtering, and joining active discussion rooms. Today, the `/rooms` page is a placeholder and users must rely on the heatmap or sidebar to discover live debates. This release closes that gap with a first-class discovery experience wired to real backend room state.

### Roadmap — Room Discovery UI

#### Phase 1: Active Rooms Listing *(In Progress)*
- Replace the placeholder `/rooms` page with a live list of open chat rooms
- Consume `GET /api/rooms/active` and surface room metadata (sub-topic, participant count, activity signals)
- Card-based layout consistent with the Omnis dark-mode design system (RTL / Hebrew)
- One-click navigation to `/rooms/:id` to join a discussion

#### Phase 2: Search & Filtering
- Filter rooms by super-topic and sub-topic
- Text search across topic names
- Sort by recency, participant count, and consensus level

#### Phase 3: Heatmap Integration
- Cross-link discovery cards with heatmap tiles (topic context without leaving the flow)
- Highlight rooms that correspond to "hot" heatmap cells
- Deep-link from heatmap tooltip → Room Discovery pre-filtered view

#### Phase 4: Empty & Loading States
- Skeleton loaders and graceful empty states when no rooms are active
- Clear call-to-action to create a new room via the existing Create Room flow

### Planned (not yet started)
- Room preview panel (recent message count, consensus snapshot) without entering the room
- Favorites / pinned topics integration with heatmap favorites store
- Real-time list updates via Socket.IO when rooms open or close

---

## [1.2.0] - 2026-07-04

### Added
- **Heatmap Evolution**: D3-based hierarchical Treemap replacing flat CSS Grid
  - Proportional tile sizing based on `activeUsers + openRooms`
  - Super-topic containers with nested sub-topic rectangles
  - Dynamic subtitle indicators: 🔥 (hot update) + 📜✓ scroll SVG (new consensus)
  - Tooltip on hover for each indicator
  - Responsive width (measures container, adapts to resize)
- **Heatmap Spec**: Full requirements, design, and tasks documentation
  - 10 correctness properties defined
  - Component architecture documented
  - Zustand stores: filter-store, timeline-store, favorites-store
  - Pure logic: `applyFilters()`, `determineDynamicSubtitle()`, `shouldShowWaveTexture()`, `computeSaturation()`, `getTileProminence()`
- **Backend Timeline Infrastructure**:
  - `heatmap_snapshots` PostgreSQL table + migration
  - `GET /api/heatmap/timeline/range` endpoint
  - `GET /api/heatmap/timeline/:timestamp` endpoint
  - `getTimelineSnapshot()`, `saveTimelineSnapshot()`, `getTimelineRange()` service methods
- **Trends Engagement Filter**: Server-side filter removing zero-engagement tweets
  - Configurable `MIN_ENGAGEMENT_THRESHOLD` constant
  - Safety net: returns unfiltered data if filter removes everything
- **Trends Date Fix**: Middle-dot character (·) cleaned before Date parsing
- **Dashboard Width Optimization**: Safe-zone margin-left preventing sidebar overlap

### Changed
- **Heatmap Color Palette**: Pure blue-only scale (no green/cyan)
  - Consensus 0: near-transparent white (`rgba(255,255,255,0.05)`)
  - Consensus 0.5: medium sky blue
  - Consensus 1.0: bright electric blue (luminous, not dark)
  - All text white with subtle text-shadow for readability
- **Treemap Mock Data**: Expanded from 22 to 50 sub-topics with rich variety
- **Navigation**: Moved from sidebar to header (horizontal)
- **Sidebar**: Chat-only (nav removed), width 320px
- **Time Filter Labels**: "שעה" → "שעה אחרונה", "יום" → "יום אחרון", etc.
- **Apify Dataset**: Updated to `1kglvFrjayL79Gqov` with engagement filter

### Fixed
- **Trends "Invalid Date"**: Fixed Twitter date format with middle-dot separator
- **Trends "0 likes"**: Confirmed data is correct from source (zero-engagement tweets filtered server-side)
- **Dashboard overflow**: `margin-left: 340px` + `max-width: calc(100vw - 360px)` prevents sidebar overlap
- **Focus Modal Esc**: Added keyboard Escape key support to close overlay

## [1.1.0] - 2025-07-15

### Added
- Homepage redesign: 3-zone layout (Header + Chat Sidebar + Dashboard)
- Trends feed from Apify API with topic filtering and sorting
- Chat-in-sidebar with up to 5 concurrent tabs
- Deep Navy theme with extended Tailwind config
- Backend trends proxy with caching
- Ollama AI integration (replacing OpenAI)
- Hardcoded regex filter layer for AI mediator

### Fixed
- Message isolation between sidebar chat tabs
- Hebrew RTL display
- Session token retry on 401
- Frontend focus management after sending messages

## [1.0.0] - 2025-07-01

### Initial Release
- Anonymous discourse platform with AI mediation
- PostgreSQL + Redis + Socket.IO backend
- React + Tailwind + Zustand + D3.js frontend
- Docker Compose deployment
