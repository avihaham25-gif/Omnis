import { useEffect } from 'react';
import { useSessionStore } from '../stores/session-store';
import { useRoomStore } from '../stores/room-store';
import { useSidebarStore } from '../stores/sidebar-store';
import { getSocket } from '../services/socket-manager';
import { api } from '../services/api';
import type { NumericAlias, SystemPrompt } from '@omnis/shared';

/**
 * Manages the full join → leave lifecycle for a specific chat room.
 * - Sets currentRoomId immediately for UI display.
 * - Fetches room state (system prompt, participants) from REST API.
 * - Emits `join-room` via WebSocket; sets alias on success.
 * - Retries join if socket connects late.
 * - Emits `leave-room` on unmount and resets all room state.
 */
export function useRoom(roomId: string) {
  const { setCurrentRoom } = useSessionStore();
  const { setMyAlias, setSystemPrompt, setParticipants, setRoomStatus, setBaselineAssumptionsId, resetRoom } =
    useRoomStore();

  useEffect(() => {
    if (!roomId) return;

    // Set currentRoomId immediately so ChatRoom renders the UI
    setCurrentRoom(roomId);

    // Carry over sidebar history when opening the full-page view
    const sidebarMessages = useSidebarStore.getState().chatMessages[roomId];
    if (sidebarMessages?.length) {
      useRoomStore.getState().setMessages(sidebarMessages);
    }
    const sidebarAlias = useSidebarStore.getState().chatAliases[roomId];
    if (sidebarAlias != null) {
      useRoomStore.getState().setMyAlias(sidebarAlias);
    }

    // 1. Fetch room state from REST API (system prompt, participants, status)
    api.getRoomState(roomId)
      .then((state: unknown) => {
        const roomState = state as {
          systemPrompt?: SystemPrompt;
          participants?: NumericAlias[];
          status?: string;
          baselineAssumptionsId?: string | null;
        };
        if (roomState.systemPrompt) setSystemPrompt(roomState.systemPrompt);
        if (roomState.participants) setParticipants(roomState.participants);
        if (roomState.status) setRoomStatus(roomState.status as 'active' | 'voting' | 'closing');
        if (roomState.baselineAssumptionsId) {
          setBaselineAssumptionsId(roomState.baselineAssumptionsId);
        }
      })
      .catch(() => {
        // Room state not available — that's ok, WebSocket will populate
      });

    // 2. Join via WebSocket for real-time events
    const attemptJoin = () => {
      const socket = getSocket();
      if (!socket) {
        const retryTimer = setTimeout(attemptJoin, 500);
        return () => clearTimeout(retryTimer);
      }

      if (!socket.connected) {
        const onConnect = () => {
          joinRoom(socket);
          socket.off('connect', onConnect);
        };
        socket.on('connect', onConnect);
        return () => socket.off('connect', onConnect);
      }

      joinRoom(socket);
      return undefined;
    };

    const joinRoom = (socket: ReturnType<typeof getSocket>) => {
      if (!socket) return;
      console.log('[useRoom] Emitting join-room for:', roomId);
      socket.emit(
        'join-room',
        { roomId },
        (result: { success: boolean; alias?: NumericAlias }) => {
          console.log('[useRoom] join-room response:', result);
          if (result.success && result.alias != null) {
            setMyAlias(result.alias);
            if (useSidebarStore.getState().chats.some((c) => c.roomId === roomId)) {
              useSidebarStore.getState().setAlias(roomId, result.alias);
            }
          }
        }
      );
    };

    const cleanup = attemptJoin();

    return () => {
      if (typeof cleanup === 'function') cleanup();
      const socket = getSocket();
      if (socket?.connected) {
        socket.emit('leave-room', { roomId });
      }
      resetRoom();
      setCurrentRoom(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);
}
