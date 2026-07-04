import type { SubTopicTile } from '@omnis/shared';

/**
 * Determines the dynamic subtitle for a tile.
 * Priority: 'hot_update' > 'new_consensus' > null
 *
 * Rules:
 * - 'hot_update': opinionChangeCount > 3 (within last 24h)
 * - 'new_consensus': consensusLevel > 0.7 AND no opinion changes in last 6h
 * - null: otherwise
 */
export function determineDynamicSubtitle(tile: SubTopicTile): 'hot_update' | 'new_consensus' | null {
  // Hot update takes priority
  if (tile.opinionChangeCount > 3) {
    return 'hot_update';
  }

  // New consensus: high consensus with stability
  if (tile.consensusLevel > 0.7) {
    const sixHoursMs = 6 * 60 * 60 * 1000;
    const lastUpdate = tile.lastUpdated ? new Date(tile.lastUpdated).getTime() : 0;
    const now = Date.now();
    // If last update was more than 6h ago (stable), it's a new consensus
    if (!tile.lastUpdated || (now - lastUpdate > sixHoursMs)) {
      return 'new_consensus';
    }
  }

  return null;
}

/**
 * Determines whether the wave texture overlay should be displayed.
 * Wave is shown if and only if opinionChangeCount > 3.
 */
export function shouldShowWaveTexture(opinionChangeCount: number): boolean {
  return opinionChangeCount > 3;
}

/**
 * Computes color saturation from consensus level.
 * Monotonic mapping: higher consensus → higher saturation.
 * Input and output are both in [0, 1].
 */
export function computeSaturation(consensusLevel: number): number {
  // Clamp input to [0, 1]
  const clamped = Math.min(Math.max(consensusLevel, 0), 1);
  // Linear mapping — could be made non-linear (ease) in future
  return clamped;
}

/**
 * Determines the visual prominence tier of a tile.
 * - 'min': zero activity (activeUsers === 0 AND openRooms === 0)
 * - 'elevated': favorites or high activity (handled externally)
 * - 'normal': everything else
 */
export function getTileProminence(tile: SubTopicTile): 'min' | 'normal' | 'elevated' {
  if (tile.activeUsers === 0 && tile.openRooms === 0) {
    return 'min';
  }
  return 'normal';
}
