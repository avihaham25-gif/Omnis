# Changelog

## [1.3.0] - 2026-07-06

**Base:** `release/v1.2.0`  
**Branch:** `feature/room-discovery` → merged into `release/v1.2.0`

### Overview

Version 1.3.0 delivers **Room Discovery** — a dedicated UI for finding, filtering, and joining active discussion rooms. The `/rooms` page is no longer a placeholder; users can browse live debates grouped by super-topic, join with one click, and chat in a unified main-window + sidebar experience.

### Added — Room Discovery
- **`GET /api/rooms/discover`** — lists live chat rooms grouped by super-topic (PostgreSQL + Redis verification)
- **`RoomsPage`** — card-based discovery layout with super-topic sections, filter pills, loading skeletons, and empty states
- **`RoomCard` / `TopicSection`** — responsive dark-mode cards with occupancy, status badges, and prompt previews
- Shared types: `DiscoverableRoom`, `RoomDiscoveryGroup`, `RoomDiscoveryResponse`

### Added — Chat Interface Integration
- Prominent **✕** close button on the main chat window (returns to `/rooms`)
- Unified **message routing** via `socket-manager` — main chat and sidebar stay in sync for all participants
- Join CTA renamed to **להצטרפות**; joined rooms show green **אתה בפנים** label on discovery cards
- Sidebar history and alias carry over when opening the full-page chat view

### Changed
- `socket-manager` dispatches `new-message` to both `room-store` (full-page) and `sidebar-store` when applicable
- `useRoom` syncs sidebar messages/alias on full-page entry; removed duplicate listeners in `SidebarChatPanel`

### Future enhancements (deferred)
- Text search and sort across discovery listings
- Heatmap cross-links and deep-links into pre-filtered discovery
- Room preview panel without entering the room
- Real-time discovery list updates via Socket.IO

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
