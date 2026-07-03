# Design Document: Homepage Redesign

## Architecture Overview

Transform the existing single-zone `AppLayout.tsx` into a professional 3-zone layout inspired by real-time trading platforms.

## Component Architecture

### Modified Files
- `AppLayout.tsx` → New 3-zone layout (Header fixed top, Sidebar left fixed, Main center scrollable)

### New Components (Phase 2)
- `components/Layout/Header.tsx` — Brand "Omnis" + subtitle + category banners
- `components/Layout/ChatSidebar.tsx` — Floating panel, up to 5 chat tabs from Zustand room-store
- `components/Dashboard/TopicDashboard.tsx` — CSS Grid of TopicCards
- `components/Dashboard/TopicCard.tsx` — Single card with topic name, consensus, activity
- `pages/DrilldownPage.tsx` — Category detail page with filtered heatmap + API data

### New Services (Phase 3)
- `services/news-api.ts` — Client for backend news proxy
- `services/finance-api.ts` — Client for backend finance proxy

### Backend Additions (Phase 3)
- `routes/news.ts` — Proxy endpoint for NewsAPI/GNews
- `routes/finance.ts` — Proxy endpoint for financial data

## Theme: Deep Navy

Extend Tailwind with `navy` color scale:
- `navy-900`: #0a0e1a (deepest background)
- `navy-800`: #0f1629 (header/sidebar surface)
- `navy-700`: #1a2744 (card surface)
- `navy-600`: #243656 (elevated elements)
- `navy-500`: #2e4268 (hover states)
- Border glow: rgba(59, 130, 246, 0.1)

## Layout Zones

```
┌────────────────────────────────────────────────────┐
│                  HEADER (fixed top)                  │
│  [Omnis brand]  [Category Banners]  [+ צ'אט חדש]  │
├──────────┬─────────────────────────────────────────┤
│          │                                          │
│ SIDEBAR  │           MAIN DASHBOARD                 │
│ (fixed)  │           (scrollable)                   │
│ 280px    │           <Outlet /> + TopicGrid         │
│          │                                          │
└──────────┴─────────────────────────────────────────┘
```

## Data Flow

1. Layout skeleton renders with hardcoded categories and empty sidebar
2. Zustand heatmap-store populates TopicCards with live data
3. Zustand room-store populates ChatSidebar tabs
4. News/Finance APIs enrich TopicCards (additive, graceful fallback)

## Correctness Properties

1. All existing routes continue to render correctly within the Main zone
2. CreateRoom modal functionality is preserved
3. Layout remains accessible with proper ARIA landmarks
4. Theme extends (not replaces) existing Tailwind config
