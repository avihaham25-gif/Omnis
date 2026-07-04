import { create } from 'zustand';

interface FilterState {
  consensus: 'all' | 'strong' | 'polarized';
  minOpenRooms: number;
  minParticipants: number;
  
  setConsensus: (value: 'all' | 'strong' | 'polarized') => void;
  setMinOpenRooms: (value: number) => void;
  setMinParticipants: (value: number) => void;
  resetFilters: () => void;
}

export const useFilterStore = create<FilterState>((set) => ({
  consensus: 'all',
  minOpenRooms: 0,
  minParticipants: 0,
  
  setConsensus: (value) => set({ consensus: value }),
  setMinOpenRooms: (value) => set({ minOpenRooms: value }),
  setMinParticipants: (value) => set({ minParticipants: value }),
  resetFilters: () => set({ consensus: 'all', minOpenRooms: 0, minParticipants: 0 }),
}));
