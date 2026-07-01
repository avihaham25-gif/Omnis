import { create } from 'zustand';
import type { ReputationProfile, ReputationBreakdown } from '@omnis/shared';

interface ReputationState {
  profile: ReputationProfile | null;
  breakdown: ReputationBreakdown | null;
  selectedDomain: string | null;

  // Actions
  setProfile: (profile: ReputationProfile) => void;
  setBreakdown: (breakdown: ReputationBreakdown) => void;
  setSelectedDomain: (domain: string | null) => void;
  updateStarIntensity: (domain: string, intensity: number) => void;
}

export const useReputationStore = create<ReputationState>((set) => ({
  profile: null,
  breakdown: null,
  selectedDomain: null,

  setProfile: (profile) => set({ profile }),
  setBreakdown: (breakdown) => set({ breakdown }),
  setSelectedDomain: (domain) => set({ selectedDomain: domain }),
  updateStarIntensity: (domain, intensity) =>
    set((state) => {
      if (!state.profile) return {};
      return {
        profile: {
          ...state.profile,
          stars: state.profile.stars.map((star) =>
            star.domain === domain ? { ...star, intensity } : star
          ),
        },
      };
    }),
}));
