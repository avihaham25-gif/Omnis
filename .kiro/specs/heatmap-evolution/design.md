# Design Document: Heatmap Evolution

## Overview

This feature upgrades the Omnis heatmap from a D3.js force-directed bubble chart to a tile-based statistical dashboard. The transition replaces circular bubbles with rectangular tiles arranged in a responsive CSS grid, grouped under 11 fixed super-topic categories. The design adds three layers of interactivity: multi-dimensional filters (consensus, popularity, position-shift skeleton), a historical timeline slider, and a star-based favorites mechanism.

The core architectural change is moving from SVG-only D3 rendering to a hybrid approach: React renders the tile grid and UI chrome while D3 handles per-tile visual effects (color saturation, wave texture overlay). This leverages React's reconciliation for list operations (filtering, reordering) while keeping D3 for data-driven visual math.

### Key Design Decisions

| Decision | Rationale |
|----------|-----------|
| CSS Grid over D3 force layout | Tiles are rectangular; a grid is more accessible, responsive, and performant for this layout |
| React renders tiles, D3 decorates | React handles DOM lifecycle (mount/unmount during filtering); D3 applies saturation and wave SVG overlays |
| Filter state in Zustand (not URL) | Filters are ephemeral viewing preferences; URL params would complicate sharing and create stale links |
| Timeline data fetched on-demand | Storing all snapshots client-side is infeasible; fetch the specific snapshot when the slider changes |
| Favorites in localStorage | Anonymous platform — no user accounts to tie server-side storage to; localStorage is session-persistent |
| Wave texture as inline SVG pattern | CSS-only wave is limited; an SVG `<pattern>` with animated `<path>` gives control over frequency/amplitude |

---

## Architecture

```mermaid
graph TD
    subgraph Frontend
        HP[HeatmapPage] --> FP[FilterPanel]
        HP --> TG[TileGrid]
        HP --> TS[TimelineSlider]
        TG --> TI[HeatmapTile]
        TI --> WT[WaveTexture]
        TI --> SI[StarIcon]
        FP --> CF[ConsensusFilter]
        FP --> PF[PopularityFilter]
        FP --> PSF[PositionShiftFilter]
    end

    subgraph State
        HS[heatmap-store] --> TG
        FS[filter-store] --> TG
        FV[favorites-store] --> TI
        TLS[timeline-store] --> TS
        TLS --> TG
    end

    subgraph Backend
        API[GET /api/heatmap] --> HS
        TAPI[GET /api/heatmap/timeline] --> TLS
        WS[WebSocket heatmap-update] --> HS
        WSP[WebSocket heatmap-pulse] --> HS
    end
```

### Component Tree

```
/heatmap (route)
└── HeatmapPage
    ├── FilterPanel
    │   ├── ConsensusFilter (radio buttons: all / strong / polarized)
    │   ├── PopularityFilter (dual range sliders: rooms, participants)
    │   └── PositionShiftFilter (disabled skeleton)
    ├── TimelineSlider (horizontal range input + date label)
    └── TileGrid
        └── SuperTopicSection (×11)
            └── HeatmapTile (×N per super-topic)
                ├── TileHeader (name + dynamic subtitle)
                ├── WaveTexture (conditional SVG overlay)
                └── StarIcon (favorite toggle)
```

---

## Components and Interfaces

### New Components

| Component | File | Responsibility |
|-----------|------|----------------|
| `HeatmapPage` | `src/components/Heatmap/HeatmapPage.tsx` | Orchestrates layout, hooks up stores, passes filtered data to TileGrid |
| `FilterPanel` | `src/components/Heatmap/FilterPanel.tsx` | Container for all filter controls |
| `ConsensusFilter` | `src/components/Heatmap/filters/ConsensusFilter.tsx` | Radio group: all / strong consensus / polarized |
| `PopularityFilter` | `src/components/Heatmap/filters/PopularityFilter.tsx` | Dual range sliders for rooms & participants minimums |
| `PositionShiftFilter` | `src/components/Heatmap/filters/PositionShiftFilter.tsx` | Disabled skeleton with tooltip |
| `TimelineSlider` | `src/components/Heatmap/TimelineSlider.tsx` | Horizontal slider + date label; controls timeline store |
| `TileGrid` | `src/components/Heatmap/TileGrid.tsx` | Responsive CSS grid rendering SuperTopicSections |
| `SuperTopicSection` | `src/components/Heatmap/SuperTopicSection.tsx` | Anchor header + tile list for one super-topic |
| `HeatmapTile` | `src/components/Heatmap/HeatmapTile.tsx` | Individual tile: name, subtitle, color, wave, star |
| `WaveTexture` | `src/components/Heatmap/WaveTexture.tsx` | Animated SVG pattern overlay for rapid-change tiles |
| `StarIcon` | `src/components/Heatmap/StarIcon.tsx` | Clickable star toggle for favorites |

### Modified Files

| File | Changes |
|------|---------|
| `src/stores/heatmap-store.ts` | Extend `SubTopicBubble` → `SubTopicTile` with new fields; add opinion-change tracking |
| `src/hooks/useHeatmap.ts` | Add timeline snapshot fetching; handle pause/resume of WebSocket during historical view |
| `packages/shared/src/types.ts` | Add `SubTopicTile`, `TimeSnapshot`, `HeatmapTileState` interfaces |
| `packages/backend/src/routes/heatmap.ts` | Add `GET /api/heatmap/timeline/:timestamp` endpoint |
| `packages/backend/src/services/heatmap-aggregator.ts` | Add `getTimelineSnapshot()`, `saveTimelineSnapshot()` |
| `packages/backend/src/db/migrations/003_heatmap_timeline.sql` | New table for time snapshots |

### Component Interfaces

```typescript
// HeatmapTile props
interface HeatmapTileProps {
  tile: SubTopicTile;
  isFavorite: boolean;
  onToggleFavorite: (subTopicId: string) => void;
}

// FilterPanel emits no props — reads/writes filter-store directly

// TimelineSlider props
interface TimelineSliderProps {
  minTimestamp: number;  // earliest available snapshot (epoch ms)
  maxTimestamp: number;  // current time (epoch ms)
  currentValue: number;  // selected point
  onChange: (timestamp: number) => void;
  isLive: boolean;       // true when at rightmost position
}
```

---

## Data Models

### Extended Shared Types

```typescript
// packages/shared/src/types.ts — additions

/** Replaces SubTopicBubble for tile-based layout */
export interface SubTopicTile {
  id: string;
  name: string;
  consensusLevel: number;          // 0-1 (saturation mapping)
  activeUsers: number;
  openRooms: number;
  isPulsing: boolean;
  opinionChangeCount: number;      // direction changes in last 6h
  dynamicSubtitle: 'hot_update' | 'new_consensus' | null;
  lastUpdated: string;             // ISO timestamp
}

export interface SuperTopicSection {
  id: string;
  name: string;
  subTopics: SubTopicTile[];
}

export interface HeatmapTileState {
  superTopics: SuperTopicSection[];
}

/** Timeline snapshot stored in DB */
export interface TimeSnapshot {
  id: string;
  timestamp: string;               // ISO timestamp
  data: HeatmapTileState;          // full state at that point
}

/** Timeline metadata (available range) */
export interface TimelineRange {
  earliest: string;                // ISO timestamp
  latest: string;                  // ISO timestamp
  snapshotCount: number;
}
```

### Filter State (Zustand Store)

```typescript
// src/stores/filter-store.ts
interface FilterState {
  consensus: 'all' | 'strong' | 'polarized';
  minOpenRooms: number;
  minParticipants: number;
  
  setConsensus: (value: 'all' | 'strong' | 'polarized') => void;
  setMinOpenRooms: (value: number) => void;
  setMinParticipants: (value: number) => void;
  resetFilters: () => void;
}
```

### Timeline State (Zustand Store)

```typescript
// src/stores/timeline-store.ts
interface TimelineState {
  isLive: boolean;                   // true = showing real-time data
  selectedTimestamp: number | null;   // epoch ms when not live
  timelineRange: TimelineRange | null;
  snapshotData: HeatmapTileState | null;  // cached fetched snapshot
  
  setSelectedTimestamp: (ts: number | null) => void;
  setLive: (live: boolean) => void;
  setTimelineRange: (range: TimelineRange) => void;
  setSnapshotData: (data: HeatmapTileState | null) => void;
}
```

### Favorites State (Zustand + localStorage)

```typescript
// src/stores/favorites-store.ts
interface FavoritesState {
  favoriteIds: Set<string>;          // sub-topic IDs
  
  toggleFavorite: (subTopicId: string) => void;
  isFavorite: (subTopicId: string) => boolean;
  loadFromStorage: () => void;
}
```

### Database Schema Addition

```sql
-- 003_heatmap_timeline.sql

-- Periodic snapshots of heatmap state for timeline feature
CREATE TABLE heatmap_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    snapshot_time TIMESTAMP WITH TIME ZONE NOT NULL,
    data JSONB NOT NULL,  -- serialized HeatmapTileState
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_heatmap_snapshots_time ON heatmap_snapshots(snapshot_time DESC);

-- Track opinion direction changes per sub-topic (for wave texture trigger)
ALTER TABLE sub_topics ADD COLUMN opinion_change_count INTEGER DEFAULT 0;
ALTER TABLE sub_topics ADD COLUMN last_opinion_change TIMESTAMP WITH TIME ZONE;
```

### API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/heatmap` | Returns current `HeatmapTileState` (modified response shape) |
| `GET` | `/api/heatmap/timeline/range` | Returns `TimelineRange` metadata |
| `GET` | `/api/heatmap/timeline/:timestamp` | Returns `TimeSnapshot` closest to the given epoch-ms |
| `GET` | `/api/heatmap/:subTopicId` | Existing — sub-topic hover details |

### D3.js Tile Rendering Approach

D3 is used per-tile rather than for the overall layout:

1. **Color saturation** — `d3.interpolateHsl` maps `consensusLevel` (0→1) to saturation of the tile's base hue (from the super-topic color). High consensus = vivid; polarized = desaturated.

2. **Wave texture** — An SVG `<defs><pattern>` containing animated sine-wave `<path>` elements. Applied as a semi-transparent overlay `<rect>` on tiles where `opinionChangeCount > 3`. The wave animates via `d3.timer()` shifting the path phase.

3. **Tile size for favorites** — Favorited tiles get `grid-row: span 2` or a CSS scale transform (1.1×) with a glowing border — no color change.

4. **Transition on filter change** — When tiles enter/exit due to filtering, use CSS `transition` on `opacity` and `transform` for smooth appearance/disappearance.

### Filter Logic (Pure Functions)

Filtering is computed as a derived selector in the component layer:

```typescript
function applyFilters(
  state: HeatmapTileState,
  filters: FilterState
): HeatmapTileState {
  return {
    superTopics: state.superTopics.map(st => ({
      ...st,
      subTopics: st.subTopics.filter(tile => {
        // Consensus filter
        if (filters.consensus === 'strong' && tile.consensusLevel <= 0.7) return false;
        if (filters.consensus === 'polarized' && tile.consensusLevel >= 0.4) return false;
        
        // Popularity filters
        if (tile.openRooms < filters.minOpenRooms) return false;
        if (tile.activeUsers < filters.minParticipants) return false;
        
        return true;
      }),
    })).filter(st => st.subTopics.length > 0), // hide empty sections
  };
}
```

### WebSocket Behavior with Timeline

When the timeline slider is at a historical position:
- The `useHeatmap` hook checks `timelineStore.isLive`
- If `isLive === false`, incoming WebSocket events are **buffered but not applied** to the displayed state
- When the user returns to live (drags slider to rightmost), buffered updates are applied and real-time resumes
- The `snapshotData` from `timeline-store` is used as the display source instead of `heatmap-store`

### Favorites Persistence

```typescript
const FAVORITES_KEY = 'omnis_heatmap_favorites';

// On store initialization
loadFromStorage: () => {
  const stored = localStorage.getItem(FAVORITES_KEY);
  if (stored) {
    set({ favoriteIds: new Set(JSON.parse(stored)) });
  }
}

// On toggle
toggleFavorite: (id) => {
  set((state) => {
    const next = new Set(state.favoriteIds);
    next.has(id) ? next.delete(id) : next.add(id);
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...next]));
    return { favoriteIds: next };
  });
}
```

---


## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Dynamic Subtitle Determination

*For any* `SubTopicTile`, the `dynamicSubtitle` field SHALL equal `'hot_update'` when `opinionChangeCount > 3` within the last 24 hours, `'new_consensus'` when the topic has reached stable consensus (consensusLevel > 0.7 with no opinion changes in the last 6 hours), and `null` otherwise. These conditions are mutually exclusive — `'hot_update'` takes priority.

**Validates: Requirements 1.3**

### Property 2: Wave Texture Threshold

*For any* `SubTopicTile` with an `opinionChangeCount` value, the wave texture overlay SHALL be displayed if and only if `opinionChangeCount > 3`. For any value ≤ 3, no wave texture is shown; for any value > 3, the wave texture is always shown.

**Validates: Requirements 1.4**

### Property 3: Consensus-to-Saturation Monotonicity

*For any* two `SubTopicTile` instances where tile A has `consensusLevel > tile B's consensusLevel`, the computed color saturation of tile A SHALL be greater than or equal to the saturation of tile B. Additionally, for any consensusLevel in [0, 1], the computed saturation SHALL always be within [0, 1].

**Validates: Requirements 1.5**

### Property 4: Consensus Filter Correctness

*For any* array of `SubTopicTile` objects with arbitrary consensus levels in [0, 1]: when the consensus filter is set to `'strong'`, every tile in the filtered output SHALL have `consensusLevel > 0.7`; when set to `'polarized'`, every tile in the output SHALL have `consensusLevel < 0.4`; when set to `'all'`, the output SHALL contain all input tiles (identity). No tile satisfying the filter condition shall be excluded.

**Validates: Requirements 2.2, 2.3**

### Property 5: Popularity Filter Correctness

*For any* array of `SubTopicTile` objects and any non-negative `minOpenRooms` and `minParticipants` values, every tile in the filtered output SHALL have `openRooms >= minOpenRooms` AND `activeUsers >= minParticipants`. Furthermore, every tile from the input that satisfies both conditions SHALL appear in the output (no false exclusions).

**Validates: Requirements 3.2, 3.3**

### Property 6: Combined Filter Composition

*For any* `HeatmapTileState` and any combination of filter settings, applying all filters simultaneously SHALL yield the same result as applying them sequentially in any order. Filtering is commutative and associative.

**Validates: Requirements 2.2, 2.3, 3.2, 3.3**

### Property 7: Favorites Persistence Roundtrip

*For any* set of sub-topic ID strings, serializing the set to localStorage and deserializing it back SHALL produce a set with identical membership. `∀ ids: deserialize(serialize(ids)) ≡ ids`.

**Validates: Requirements 6.3, 6.4**

### Property 8: Favorites Toggle Idempotence

*For any* sub-topic ID and any initial favorites state, toggling the favorite status twice SHALL restore the original state. `∀ id, state: toggle(toggle(state, id), id) ≡ state`.

**Validates: Requirements 6.5**

### Property 9: Timeline Live-State Derivation and WebSocket Gating

*For any* timeline slider position and max-position value, `isLive` SHALL be `true` if and only if position equals max-position. When `isLive` is `false`, applying a WebSocket update event to the display state SHALL be a no-op (display remains unchanged). When `isLive` is `true`, the update SHALL be applied.

**Validates: Requirements 5.5, 10.4**

### Property 10: Zero-Activity Visual Demotion

*For any* `SubTopicTile` where `activeUsers === 0` AND `openRooms === 0`, the computed visual prominence (tile size class) SHALL be at the minimum tier. For any tile with `activeUsers > 0` OR `openRooms > 0`, the visual prominence SHALL be strictly greater than the minimum tier.

**Validates: Requirements 8.5**

---

## Error Handling

| Scenario | Handling Strategy |
|----------|-------------------|
| `GET /api/heatmap` fails | Show cached data from Zustand if available; display "שגיאה בטעינת מפת החום" banner with retry button |
| `GET /api/heatmap/timeline/:timestamp` fails | Keep slider position but show "לא ניתן לטעון נקודת זמן זו" inline message; slider remains interactive |
| WebSocket disconnects | Show subtle "מתחבר מחדש..." indicator; auto-reconnect with exponential backoff (handled by existing socket-manager) |
| localStorage unavailable (private browsing) | Favorites store initializes with empty set; toggle still works in-memory for current session; no error shown |
| Timeline range endpoint returns empty (no snapshots yet) | Hide the timeline slider entirely; show it once at least 2 snapshots exist |
| Invalid snapshot data from API | Log warning; skip rendering that snapshot; slider remains usable for other positions |
| Filter combination yields zero tiles | Display "אין נושאים התואמים את הפילטרים" message in the grid area; show reset-filters button |

### Graceful Degradation

- If the timeline API is unavailable, the heatmap functions normally without the slider (live-only mode)
- If WebSocket is unavailable, data is still correct on initial load; just not real-time
- If a super-topic section has zero tiles after filtering, the section header is hidden (not shown empty)

---

## Testing Strategy

### Property-Based Tests (fast-check)

Property-based testing is highly applicable here — the core feature logic involves pure filter functions, threshold-based determinations, state derivations, and serialization roundtrips that operate over large input spaces.

**Library:** `fast-check` (already in devDependencies)
**Configuration:** Minimum 100 iterations per property test
**Tag format:** `Feature: heatmap-evolution, Property {N}: {title}`

Each correctness property above maps to one property-based test:

| Property | Test File | What's Generated |
|----------|-----------|------------------|
| 1: Dynamic Subtitle | `__tests__/heatmap-tile-logic.prop.test.ts` | Random SubTopicTile with varying opinionChangeCount, timestamps |
| 2: Wave Texture | `__tests__/heatmap-tile-logic.prop.test.ts` | Random integers 0–100 for opinionChangeCount |
| 3: Saturation Monotonicity | `__tests__/heatmap-tile-logic.prop.test.ts` | Random pairs of floats in [0, 1] |
| 4: Consensus Filter | `__tests__/heatmap-filters.prop.test.ts` | Random arrays of SubTopicTile with consensusLevel in [0, 1] |
| 5: Popularity Filter | `__tests__/heatmap-filters.prop.test.ts` | Random arrays of tiles + random min thresholds |
| 6: Filter Composition | `__tests__/heatmap-filters.prop.test.ts` | Random full filter state + random tile arrays |
| 7: Favorites Roundtrip | `__tests__/heatmap-favorites.prop.test.ts` | Random arrays of UUID strings |
| 8: Favorites Toggle | `__tests__/heatmap-favorites.prop.test.ts` | Random UUID + random initial Set |
| 9: Timeline Gating | `__tests__/heatmap-timeline.prop.test.ts` | Random positions, max values, and update events |
| 10: Zero-Activity | `__tests__/heatmap-tile-logic.prop.test.ts` | Random SubTopicTile with activity=0 vs activity>0 |

### Unit Tests (example-based)

- FilterPanel renders all three filter sections
- PositionShiftFilter is disabled with correct tooltip text
- TimelineSlider displays date label at non-live position
- SuperTopicSection renders all 11 categories
- HeatmapTile shows star icon; clicking toggles visual state
- No create/edit/delete controls present in rendered page (Requirements 8.1–8.3)
- Responsive grid column count at 320px, 768px, 1280px widths

### Integration Tests

- WebSocket `heatmap-update` event updates the correct tile in the store
- WebSocket `heatmap-pulse` event sets `isPulsing` on correct tile
- `GET /api/heatmap/timeline/:timestamp` returns closest snapshot
- Snapshot creation job produces valid `HeatmapTileState` JSON
- New sub-topic from chat activity appears as a tile after WebSocket event
