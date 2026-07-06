import { create } from 'zustand';

export const SESSION_TOKEN_KEY = 'session_token';

/** Read persisted token (canonical source for HTTP + WebSocket auth). */
export function getStoredSessionToken(): string | null {
  return sessionStorage.getItem(SESSION_TOKEN_KEY);
}

/** Keep sessionStorage and Zustand in sync. */
export function setSessionTokenEverywhere(token: string): void {
  sessionStorage.setItem(SESSION_TOKEN_KEY, token);
  useSessionStore.getState().setSessionToken(token);
}

/** Drop only the auth token — room UI state is preserved. */
export function clearSessionToken(): void {
  sessionStorage.removeItem(SESSION_TOKEN_KEY);
  useSessionStore.setState({ sessionToken: null });
}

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
