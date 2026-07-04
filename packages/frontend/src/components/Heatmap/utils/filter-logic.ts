import type { HeatmapTileState } from '@omnis/shared';

interface FilterState {
  consensus: 'all' | 'strong' | 'polarized';
  minOpenRooms: number;
  minParticipants: number;
}

/**
 * Applies all active filters to the heatmap tile state.
 * Pure function — no side effects.
 *
 * Filter rules:
 * - consensus 'strong': keeps tiles with consensusLevel > 0.7
 * - consensus 'polarized': keeps tiles with consensusLevel < 0.4
 * - consensus 'all': passes all tiles through
 * - minOpenRooms: keeps tiles with openRooms >= threshold
 * - minParticipants: keeps tiles with activeUsers >= threshold
 *
 * Removes super-topic sections with zero remaining tiles.
 */
export function applyFilters(
  state: HeatmapTileState,
  filters: FilterState
): HeatmapTileState {
  return {
    superTopics: state.superTopics
      .map(st => ({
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
      }))
      .filter(st => st.subTopics.length > 0),
  };
}
