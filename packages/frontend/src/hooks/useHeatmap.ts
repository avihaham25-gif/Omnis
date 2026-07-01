import { useEffect } from 'react';
import { useHeatmapStore } from '../stores/heatmap-store';
import { api } from '../services/api';
import { subscribeHeatmap, unsubscribeHeatmap } from '../services/socket-manager';
import type { HeatmapState } from '@omnis/shared';

/**
 * Fetches initial heatmap data then subscribes to real-time updates.
 * Unsubscribes on unmount to avoid unnecessary bandwidth usage when
 * the user navigates away from the Heatmap page.
 *
 * Requirements: 9.1, 9.4, 10.1, 10.2, 10.3
 */
export function useHeatmap() {
  const { setHeatmapState, setLoading } = useHeatmapStore();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    api
      .getHeatmapState()
      .then((data) => {
        if (!cancelled) {
          setHeatmapState(data as HeatmapState);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    // Subscribe to live heatmap-update and heatmap-pulse events
    subscribeHeatmap();

    return () => {
      cancelled = true;
      // Stop receiving updates when user navigates away
      unsubscribeHeatmap();
    };
  }, []);
}
