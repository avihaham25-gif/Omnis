import { useEffect } from 'react';
import { useSessionStore } from '../stores/session-store';
import { useRoomStore } from '../stores/room-store';
import { getSocket } from '../services/socket-manager';
import type { NumericAlias } from '@omnis/shared';

/**
 * Manages the full join → leave lifecycle for a specific chat room.
 * - Emits `join-room` on mount; sets alias + currentRoomId on success.
 * - Emits `leave-room` on unmount and resets all room state.
 *
 * Requirements: 5.1
 */
export function useRoom(roomId: string) {
  const { setCurrentRoom } = useSessionStore();
  const { setMyAlias, resetRoom } = useRoomStore();

  useEffect(() => {
    const socket = getSocket();
    if (!socket || !roomId) return;

    // Join the room — server responds with alias assignment
    socket.emit(
      'join-room',
      { roomId },
      (result: { success: boolean; alias?: NumericAlias }) => {
        if (result.success && result.alias != null) {
          setMyAlias(result.alias);
          setCurrentRoom(roomId);
        }
      }
    );

    return () => {
      // Leave room on unmount (navigate away / tab close)
      socket.emit('leave-room', { roomId });
      resetRoom();
      setCurrentRoom(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);
}
