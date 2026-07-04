import { create } from 'zustand';

const FAVORITES_KEY = 'omnis_heatmap_favorites';

interface FavoritesState {
  favoriteIds: Set<string>;
  
  toggleFavorite: (subTopicId: string) => void;
  isFavorite: (subTopicId: string) => boolean;
  loadFromStorage: () => void;
}

export const useFavoritesStore = create<FavoritesState>((set, get) => ({
  favoriteIds: new Set<string>(),
  
  toggleFavorite: (id) => set((state) => {
    const next = new Set(state.favoriteIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify([...next]));
    } catch { /* localStorage unavailable — in-memory only */ }
    return { favoriteIds: next };
  }),
  
  isFavorite: (id) => get().favoriteIds.has(id),
  
  loadFromStorage: () => {
    try {
      const stored = localStorage.getItem(FAVORITES_KEY);
      if (stored) {
        set({ favoriteIds: new Set(JSON.parse(stored)) });
      }
    } catch { /* localStorage unavailable */ }
  },
}));
