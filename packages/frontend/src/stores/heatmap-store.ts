import { create } from 'zustand';
import type { HeatmapState, SubTopicBubble } from '@omnis/shared';

interface HeatmapStoreState {
  heatmapState: HeatmapState | null;
  selectedSuperTopic: string | null;
  hoveredSubTopic: string | null;
  isLoading: boolean;

  // Actions
  setHeatmapState: (state: HeatmapState) => void;
  setSelectedSuperTopic: (id: string | null) => void;
  setHoveredSubTopic: (id: string | null) => void;
  setLoading: (loading: boolean) => void;
  updateBubble: (subTopicId: string, updates: Partial<SubTopicBubble>) => void;
  triggerPulse: (subTopicId: string) => void;
}

export const useHeatmapStore = create<HeatmapStoreState>((set) => ({
  heatmapState: null,
  selectedSuperTopic: null,
  hoveredSubTopic: null,
  isLoading: false,

  setHeatmapState: (heatmapState) => set({ heatmapState }),
  setSelectedSuperTopic: (id) => set({ selectedSuperTopic: id }),
  setHoveredSubTopic: (id) => set({ hoveredSubTopic: id }),
  setLoading: (loading) => set({ isLoading: loading }),
  updateBubble: (subTopicId, updates) =>
    set((state) => {
      if (!state.heatmapState) return {};
      return {
        heatmapState: {
          superTopics: state.heatmapState.superTopics.map((st) => ({
            ...st,
            subTopics: st.subTopics.map((sub) =>
              sub.id === subTopicId ? { ...sub, ...updates } : sub
            ),
          })),
        },
      };
    }),
  triggerPulse: (subTopicId) =>
    set((state) => {
      if (!state.heatmapState) return {};
      return {
        heatmapState: {
          superTopics: state.heatmapState.superTopics.map((st) => ({
            ...st,
            subTopics: st.subTopics.map((sub) =>
              sub.id === subTopicId ? { ...sub, isPulsing: true } : sub
            ),
          })),
        },
      };
    }),
}));
