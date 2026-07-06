# Implementation Plan: Heatmap Evolution

## Overview

This plan implements the heatmap evolution feature in logical phases — shared types and data layer first, then the tile grid layout, followed by filters, visual effects (wave texture, saturation, favorites), timeline slider, and finally real-time WebSocket integration. Each phase is independently testable. TypeScript is the implementation language across frontend (React) and backend (Node/Express).

## Tasks

- [x] 1. Shared types, data models, and backend infrastructure
  - [x] 1.1 Define shared TypeScript interfaces for the tile-based heatmap
    - Add `SubTopicTile`, `SuperTopicSection`, `HeatmapTileState`, `TimeSnapshot`, and `TimelineRange` interfaces to `packages/shared/src/types.ts`
    - Remove or deprecate the old `SubTopicBubble` interface
    - _Requirements: 1.1, 1.2, 1.3, 5.3_

  - [x] 1.2 Create database migration for timeline snapshots
    - Create `packages/backend/src/db/migrations/003_heatmap_timeline.sql`
    - Add `heatmap_snapshots` table with `id`, `snapshot_time`, `data` (JSONB), `created_at`
    - Add index on `snapshot_time DESC`
    - Add `opinion_change_count` and `last_opinion_change` columns to `sub_topics` table
    - _Requirements: 5.3, 1.4_

  - [x] 1.3 Extend heatmap-aggregator service with timeline snapshot methods
    - Add `getTimelineSnapshot(timestamp: number)` method to return the closest snapshot to a given epoch-ms
    - Add `saveTimelineSnapshot()` method to persist current heatmap state
    - Add `getTimelineRange()` method to return earliest/latest snapshot metadata
    - _Requirements: 5.2, 5.3_

  - [x] 1.4 Add timeline API endpoints to the heatmap route
    - Add `GET /api/heatmap/timeline/range` returning `TimelineRange`
    - Add `GET /api/heatmap/timeline/:timestamp` returning the closest `TimeSnapshot`
    - Modify `GET /api/heatmap` response shape to return `HeatmapTileState` (with `superTopics` array)
    - _Requirements: 5.1, 5.2_

  - [ ]* 1.5 Write unit tests for heatmap-aggregator timeline methods
    - Test `getTimelineSnapshot` returns closest snapshot to given timestamp
    - Test `saveTimelineSnapshot` persists valid state
    - Test `getTimelineRange` returns correct earliest/latest
    - _Requirements: 5.2, 5.3_

- [x] 2. Checkpoint - Backend infrastructure
  - Ensure all tests pass, ask the user if questions arise.

- [x] 3. Zustand stores and pure logic functions
  - [x] 3.1 Create the filter-store with consensus and popularity state
    - Create `src/stores/filter-store.ts` with `FilterState` interface
    - Implement `setConsensus`, `setMinOpenRooms`, `setMinParticipants`, `resetFilters` actions
    - _Requirements: 2.1, 3.1_

  - [x] 3.2 Create the timeline-store with live/historical state management
    - Create `src/stores/timeline-store.ts` with `TimelineState` interface
    - Implement `setSelectedTimestamp`, `setLive`, `setTimelineRange`, `setSnapshotData` actions
    - Derive `isLive` as `selectedTimestamp === null` or slider at max position
    - _Requirements: 5.1, 5.5_

  - [x] 3.3 Create the favorites-store with localStorage persistence
    - Create `src/stores/favorites-store.ts` with `FavoritesState` interface
    - Implement `toggleFavorite`, `isFavorite`, `loadFromStorage` using `omnis_heatmap_favorites` localStorage key
    - Handle localStorage unavailability gracefully (in-memory fallback)
    - _Requirements: 6.1, 6.3, 6.4, 6.5_

  - [x] 3.4 Implement pure filter logic function `applyFilters`
    - Create `src/components/Heatmap/utils/filter-logic.ts`
    - Implement `applyFilters(state: HeatmapTileState, filters: FilterState): HeatmapTileState`
    - Consensus filter: `'strong'` keeps tiles with `consensusLevel > 0.7`, `'polarized'` keeps tiles with `consensusLevel < 0.4`, `'all'` passes through
    - Popularity filter: keeps tiles where `openRooms >= minOpenRooms` AND `activeUsers >= minParticipants`
    - Remove empty super-topic sections from output
    - _Requirements: 2.2, 2.3, 3.2, 3.3_

  - [x] 3.5 Implement tile logic helper functions
    - Create `src/components/Heatmap/utils/tile-logic.ts`
    - Implement `determineDynamicSubtitle(tile: SubTopicTile): 'hot_update' | 'new_consensus' | null` — `'hot_update'` when `opinionChangeCount > 3` (last 24h), `'new_consensus'` when `consensusLevel > 0.7` with no changes in 6h, `null` otherwise; `'hot_update'` takes priority
    - Implement `shouldShowWaveTexture(opinionChangeCount: number): boolean` — returns `true` if count > 3
    - Implement `computeSaturation(consensusLevel: number): number` — monotonic mapping from [0,1] to [0,1]
    - Implement `getTileProminence(tile: SubTopicTile): 'min' | 'normal' | 'elevated'` — returns `'min'` when `activeUsers === 0 && openRooms === 0`
    - _Requirements: 1.3, 1.4, 1.5, 8.5_

  - [ ]* 3.6 Write property tests for filter logic (Properties 4, 5, 6)
    - **Property 4: Consensus Filter Correctness** — For any array of `SubTopicTile` with arbitrary consensus levels, `'strong'` only passes tiles with `consensusLevel > 0.7`, `'polarized'` only passes tiles with `consensusLevel < 0.4`, `'all'` is identity
    - **Property 5: Popularity Filter Correctness** — For any tiles and non-negative thresholds, output tiles satisfy both `openRooms >= minOpenRooms` AND `activeUsers >= minParticipants`; no valid tile excluded
    - **Property 6: Combined Filter Composition** — Applying all filters simultaneously equals applying them sequentially in any order
    - **Validates: Requirements 2.2, 2.3, 3.2, 3.3**
    - Test file: `packages/frontend/__tests__/heatmap-filters.prop.test.ts`

  - [ ]* 3.7 Write property tests for tile logic (Properties 1, 2, 3, 10)
    - **Property 1: Dynamic Subtitle Determination** — `'hot_update'` when `opinionChangeCount > 3` (24h), `'new_consensus'` when `consensusLevel > 0.7` with no changes in 6h, `null` otherwise; `'hot_update'` has priority
    - **Property 2: Wave Texture Threshold** — wave shown if and only if `opinionChangeCount > 3`
    - **Property 3: Consensus-to-Saturation Monotonicity** — if `consensusLevel(A) > consensusLevel(B)` then `saturation(A) >= saturation(B)`, and saturation always in [0,1]
    - **Property 10: Zero-Activity Visual Demotion** — tiles with `activeUsers === 0 && openRooms === 0` get minimum prominence; others get strictly greater
    - **Validates: Requirements 1.3, 1.4, 1.5, 8.5**
    - Test file: `packages/frontend/__tests__/heatmap-tile-logic.prop.test.ts`

  - [ ]* 3.8 Write property tests for favorites (Properties 7, 8)
    - **Property 7: Favorites Persistence Roundtrip** — `deserialize(serialize(ids)) ≡ ids` for any set of sub-topic ID strings
    - **Property 8: Favorites Toggle Idempotence** — `toggle(toggle(state, id), id) ≡ state` for any ID and initial state
    - **Validates: Requirements 6.3, 6.4, 6.5**
    - Test file: `packages/frontend/__tests__/heatmap-favorites.prop.test.ts`

  - [ ]* 3.9 Write property test for timeline gating (Property 9)
    - **Property 9: Timeline Live-State Derivation and WebSocket Gating** — `isLive` is `true` iff position equals max-position; when not live, WebSocket updates are no-ops on display state
    - **Validates: Requirements 5.5, 10.4**
    - Test file: `packages/frontend/__tests__/heatmap-timeline.prop.test.ts`

- [ ] 4. Checkpoint - Stores and logic
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Tile Grid layout and component structure (Phase: Grid)
  - [x] 5.1 Create the HeatmapPage component with layout orchestration
    - Create `src/components/Heatmap/HeatmapPage.tsx`
    - Wire up heatmap-store, filter-store, timeline-store, and favorites-store
    - Compose FilterPanel, TileGrid, and TimelineSlider in a responsive page layout
    - Register route at `/heatmap` in the app router
    - _Requirements: 9.1, 9.3_

  - [x] 5.2 Create the TileGrid and SuperTopicSection components
    - Create `src/components/Heatmap/TileGrid.tsx` — responsive CSS grid container
    - Create `src/components/Heatmap/SuperTopicSection.tsx` — renders anchor header + tile list for one super-topic
    - Implement responsive column count: 1 column below 640px, 2 columns 640px–1024px, 3+ columns above 1024px
    - Display all 11 fixed super-topic categories as section anchors
    - Hide sections with zero tiles after filtering
    - _Requirements: 1.6, 7.1, 7.2, 7.3, 9.2_

  - [x] 5.3 Create the HeatmapTile component
    - Create `src/components/Heatmap/HeatmapTile.tsx`
    - Display topic name as primary label, dynamic subtitle below
    - Accept `HeatmapTileProps` interface (tile, isFavorite, onToggleFavorite)
    - Apply tile prominence class based on `getTileProminence`
    - Apply CSS transitions for smooth enter/exit on filter changes (opacity + transform)
    - Ensure no create/edit/delete controls are present
    - _Requirements: 1.1, 1.2, 1.3, 8.1, 8.2, 8.3, 8.5_

  - [ ]* 5.4 Write unit tests for TileGrid and HeatmapTile rendering
    - Test that all 11 super-topic sections render with correct headers
    - Test that HeatmapTile displays name and dynamic subtitle
    - Test responsive grid column counts at 320px, 768px, 1280px
    - Test that no create/edit/delete controls exist in rendered output
    - _Requirements: 7.1, 8.1, 8.2, 8.3, 9.2_

- [ ] 6. Filters UI (Phase: Filters)
  - [ ] 6.1 Create the FilterPanel and ConsensusFilter components
    - Create `src/components/Heatmap/FilterPanel.tsx` — container for all filter controls
    - Create `src/components/Heatmap/filters/ConsensusFilter.tsx` — radio group: all / strong consensus / polarized
    - Connect to filter-store; updates trigger re-render of TileGrid without page reload
    - _Requirements: 2.1, 2.4_

  - [ ] 6.2 Create the PopularityFilter component
    - Create `src/components/Heatmap/filters/PopularityFilter.tsx`
    - Implement dual range sliders for minimum open rooms and minimum participants
    - Connect to filter-store; updates trigger re-render without page reload
    - _Requirements: 3.1, 3.4_

  - [ ] 6.3 Create the PositionShiftFilter skeleton component
    - Create `src/components/Heatmap/filters/PositionShiftFilter.tsx`
    - Render a visually grayed-out, disabled slider/dropdown placeholder
    - Show tooltip on hover: "מסנן זה יופעל כשיצטברו מספיק נתונים"
    - Ensure modular code structure for future activation
    - _Requirements: 4.1, 4.2, 4.3_

  - [ ] 6.4 Wire filter state to TileGrid display
    - In HeatmapPage, compute filtered data using `applyFilters` with current filter-store state
    - Pass filtered `HeatmapTileState` to TileGrid
    - Display "אין נושאים התואמים את הפילטרים" message with reset button when filters yield zero tiles
    - Maintain scroll position when filters change
    - _Requirements: 2.2, 2.3, 3.2, 3.3, 9.4_

  - [ ]* 6.5 Write unit tests for filter components
    - Test FilterPanel renders all three filter sections
    - Test ConsensusFilter radio group interaction updates store
    - Test PopularityFilter sliders update store values
    - Test PositionShiftFilter is disabled with correct tooltip text
    - Test zero-results message displays with reset button
    - _Requirements: 2.1, 3.1, 4.1_

- [ ] 7. Checkpoint - Grid and Filters
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 8. Visual effects (Phase: Visual Effects)
  - [ ] 8.1 Implement color saturation rendering with D3
    - In HeatmapTile, use `d3.interpolateHsl` to map `consensusLevel` (0→1) to saturation of the super-topic's base hue
    - High consensus = vivid/saturated; polarized = desaturated
    - Ensure saturation always maps within [0, 1] range
    - _Requirements: 1.5_

  - [ ] 8.2 Create the WaveTexture component with animated SVG pattern
    - Create `src/components/Heatmap/WaveTexture.tsx`
    - Implement SVG `<defs><pattern>` with animated sine-wave `<path>` elements
    - Apply as semi-transparent overlay `<rect>` on tiles where `opinionChangeCount > 3`
    - Animate via `d3.timer()` shifting the path phase
    - _Requirements: 1.4, 10.3_

  - [ ] 8.3 Create the StarIcon component and favorites visual elevation
    - Create `src/components/Heatmap/StarIcon.tsx` — clickable star toggle
    - Connect to favorites-store for toggle behavior
    - Apply visual elevation to favorited tiles: `grid-row: span 2` or CSS scale (1.1×) with glowing border — no color change
    - _Requirements: 6.1, 6.2, 6.5_

  - [ ]* 8.4 Write unit tests for visual effects
    - Test WaveTexture renders SVG pattern only when `opinionChangeCount > 3`
    - Test StarIcon click toggles visual state
    - Test favorited tile has elevated prominence (larger size / border) without color change
    - Test saturation values are correct for boundary consensus levels (0, 0.5, 1.0)
    - _Requirements: 1.4, 1.5, 6.1, 6.2_

- [ ] 9. Checkpoint - Visual Effects
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 10. Timeline slider (Phase: Timeline)
  - [ ] 10.1 Create the TimelineSlider component
    - Create `src/components/Heatmap/TimelineSlider.tsx`
    - Implement horizontal range input spanning earliest snapshot to current time
    - Display date/time label when positioned at a historical point
    - Hide the slider entirely if fewer than 2 snapshots exist
    - _Requirements: 5.1, 5.4_

  - [ ] 10.2 Wire timeline state to HeatmapPage data flow
    - When `isLive === false`, fetch snapshot via `GET /api/heatmap/timeline/:timestamp` and display `snapshotData` instead of live heatmap-store data
    - When user drags slider to rightmost (max) position, set `isLive = true` and resume live data display
    - Show error message "לא ניתן לטעון נקודת זמן זו" inline if snapshot fetch fails
    - _Requirements: 5.2, 5.5_

  - [ ]* 10.3 Write unit tests for TimelineSlider
    - Test slider renders with correct min/max from timeline range
    - Test date label displays when at historical position
    - Test slider is hidden when fewer than 2 snapshots exist
    - Test returning to rightmost position resumes live mode
    - _Requirements: 5.1, 5.4, 5.5_

- [ ] 11. Real-time WebSocket integration
  - [ ] 11.1 Update useHeatmap hook for tile-based data and timeline gating
    - Modify `src/hooks/useHeatmap.ts` to handle `SubTopicTile`-shaped WebSocket events
    - When `isLive === false`, buffer incoming WebSocket events without applying to display
    - When returning to live, apply buffered updates and resume real-time flow
    - Handle `heatmap-update` event to update tile consensus/activity data
    - Handle `heatmap-pulse` event to set `isPulsing` on the target tile
    - _Requirements: 10.1, 10.2, 10.4_

  - [ ] 11.2 Update backend heatmap-events for opinion-change tracking and wave trigger
    - Modify `packages/backend/src/events/heatmap-events.ts`
    - Emit WebSocket event when consensus breach (>15% shift) detected to trigger wave texture
    - Increment `opinion_change_count` on sub-topic when direction changes
    - Automatically create tile when new sub-topic emerges from chat activity
    - _Requirements: 10.3, 8.4, 7.5_

  - [ ]* 11.3 Write integration tests for WebSocket heatmap events
    - Test `heatmap-update` event updates the correct tile in the store
    - Test `heatmap-pulse` event sets `isPulsing` on correct tile
    - Test updates are buffered when timeline is at historical position
    - Test new sub-topic from chat activity appears as tile after WebSocket event
    - _Requirements: 10.1, 10.2, 10.3, 10.4_

- [ ] 12. Final checkpoint
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation between phases
- Property tests validate universal correctness properties from the design document
- Unit tests validate specific examples and edge cases
- The Grid, Filters, and Visual Effects phases (tasks 5, 6, 8) can be developed and tested independently once the stores and logic layer (task 3) is complete
- `fast-check` is used for property-based testing (already in devDependencies)

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["1.4", "1.5"] },
    { "id": 3, "tasks": ["3.1", "3.2", "3.3"] },
    { "id": 4, "tasks": ["3.4", "3.5"] },
    { "id": 5, "tasks": ["3.6", "3.7", "3.8", "3.9"] },
    { "id": 6, "tasks": ["5.1", "6.1", "6.2", "6.3"] },
    { "id": 7, "tasks": ["5.2", "5.3", "6.4"] },
    { "id": 8, "tasks": ["5.4", "6.5", "8.1", "8.2", "8.3"] },
    { "id": 9, "tasks": ["8.4", "10.1"] },
    { "id": 10, "tasks": ["10.2", "10.3"] },
    { "id": 11, "tasks": ["11.1", "11.2"] },
    { "id": 12, "tasks": ["11.3"] }
  ]
}
```
