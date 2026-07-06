import { useEffect } from 'react';
import {
  useSessionStore,
  getStoredSessionToken,
  setSessionTokenEverywhere,
} from '../stores/session-store';
import { connectSocket } from '../services/socket-manager';
import { api } from '../services/api';

/**
 * Initializes the session on app load.
 * Reuses an existing sessionStorage token when present; otherwise creates one.
 * Connects the WebSocket only after a token is available.
 * Stale tokens are cleared and refreshed by socket-manager on "Invalid session".
 */
export function useSession() {
  useEffect(() => {
    let cancelled = false;

    const initSession = async () => {
      const existing = getStoredSessionToken();

      if (existing) {
        setSessionTokenEverywhere(existing);
        connectSocket();
        return;
      }

      try {
        const { token } = await api.createSession();
        if (cancelled) return;
        setSessionTokenEverywhere(token);
        connectSocket();
      } catch {
        console.error('[Session] Failed to create session');
      }
    };

    void initSession();

    return () => {
      cancelled = true;
    };
  }, []);

  const sessionToken = useSessionStore((s) => s.sessionToken);
  return { sessionToken };
}
