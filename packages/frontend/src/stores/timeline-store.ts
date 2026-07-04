import { create } from 'zustand';
import type { TimelineRange, HeatmapTileState } from '@omnis/shared';

interface TimelineState {
  isLive: boolean;
  selectedTimestamp: number | null;
  timelineRange: TimelineRange | null;
  snapshotData: HeatmapTileState | null;
  
  setSelectedTimestamp: (ts: number | null) => void;
  setLive: (live: boolean) => void;
  setTimelineRange: (range: TimelineRange) => void;
  setSnapshotData: (data: HeatmapTileState | null) => void;
}

export const useTimelineStore = create<TimelineState>((set) => ({
  isLive: true,
  selectedTimestamp: null,
  timelineRange: null,
  snapshotData: null,
  
  setSelectedTimestamp: (ts) => set({ selectedTimestamp: ts, isLive: ts === null }),
  setLive: (live) => set({ isLive: live, selectedTimestamp: live ? null : undefined }),
  setTimelineRange: (range) => set({ timelineRange: range }),
  setSnapshotData: (data) => set({ snapshotData: data }),
}));
