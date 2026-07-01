import { create } from 'zustand';

interface SessionState {
  sessionToken: string | null;
  activeRooms: string[];
  currentRoomId: string | null;

  // Actions
  setSessionToken: (token: string) => void;
  setCurrentRoom: (roomId: string | null) => void;
  addActiveRoom: (roomId: string) => void;
  removeActiveRoom: (roomId: string) => void;
  clearSession: () => void;
}

export const useSessionStore = create<SessionState>((set) => ({
  sessionToken: null,
  activeRooms: [],
  currentRoomId: null,

  setSessionToken: (token) => set({ sessionToken: token }),
  setCurrentRoom: (roomId) => set({ currentRoomId: roomId }),
  addActiveRoom: (roomId) =>
    set((state) => ({
      activeRooms: state.activeRooms.includes(roomId)
        ? state.activeRooms
        : [...state.activeRooms, roomId].slice(0, 5), // Max 5 concurrent rooms
    })),
  removeActiveRoom: (roomId) =>
    set((state) => ({
      activeRooms: state.activeRooms.filter((id) => id !== roomId),
      currentRoomId: state.currentRoomId === roomId ? null : state.currentRoomId,
    })),
  clearSession: () => set({ sessionToken: null, activeRooms: [], currentRoomId: null }),
}));
