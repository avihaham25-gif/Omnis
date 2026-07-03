import { useEffect } from 'react';
import { useSessionStore } from '../stores/session-store';
import { connectSocket } from '../services/socket-manager';
import { api } from '../services/api';

/**
 * Initializes the session on app load.
 * 1. Checks sessionStorage for an existing token.
 * 2. If none found, creates a new anonymous session via POST /api/session.
 * 3. Stores the token in sessionStorage + Zustand.
 * 4. Connects the WebSocket only AFTER the token is available.
 *
 * PRIVACY: Token is stored in sessionStorage (not localStorage).
 * sessionStorage is cleared when the browser tab closes.
 *
 * Requirements: 1.1, 2.1
 */
export function useSession() {
  const { sessionToken, setSessionToken } = useSessionStore();

  useEffect(() => {
    const initSession = async () => {
      // Always create a fresh session to ensure Redis has it
      // (covers case where Redis was restarted and old token is invalid)
      const existing = sessionStorage.getItem('session_token');
      
      try {
        const { token } = await api.createSession();
        sessionStorage.setItem('session_token', token);
        setSessionToken(token);
        console.log('[Session] Token created:', token.slice(0, 8) + '...');
        connectSocket();
      } catch {
        // Fallback: try to use existing token
        if (existing) {
          setSessionToken(existing);
          connectSocket();
        }
        console.error('[Session] Failed to create session');
      }
    };

    if (!sessionToken) {
      void initSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { sessionToken };
}
