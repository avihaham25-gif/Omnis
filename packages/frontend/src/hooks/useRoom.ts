import { useEffect } from 'react';
import { useSessionStore } from '../stores/session-store';
import { useRoomStore } from '../stores/room-store';
import { useSidebarStore } from '../stores/sidebar-store';
import { joinChatRoom, getSocket } from '../services/socket-manager';
import { api } from '../services/api';
import type { NumericAlias, SystemPrompt } from '@omnis/shared';

type RoomStateResponse = {
  systemPrompt?: SystemPrompt;
  participants?: NumericAlias[];
  status?: string;
  baselineAssumptionsId?: string | null;
  superTopicName?: string;
  subTopicName?: string;
  super_topic_name?: string;
  sub_topic_name?: string;
};

function extractTopicNames(state: RoomStateResponse): { superTopicName: string; subTopicName: string } {
  return {
    superTopicName: (state.superTopicName ?? state.super_topic_name ?? '').trim(),
    subTopicName: (state.subTopicName ?? state.sub_topic_name ?? '').trim(),
  };
}

function applyRoomState(
  roomState: RoomStateResponse,
  actions: {
    setSystemPrompt: (prompt: SystemPrompt) => void;
    setParticipants: (participants: NumericAlias[]) => void;
    setRoomStatus: (status: 'active' | 'voting' | 'closing' | null) => void;
    setBaselineAssumptionsId: (id: string | null) => void;
    setTopicNames: (superTopicName: string, subTopicName: string) => void;
  },
): void {
  if (roomState.systemPrompt) actions.setSystemPrompt(roomState.systemPrompt);
  if (roomState.participants) actions.setParticipants(roomState.participants);
  if (roomState.status) actions.setRoomStatus(roomState.status as 'active' | 'voting' | 'closing');
  if (roomState.baselineAssumptionsId) {
    actions.setBaselineAssumptionsId(roomState.baselineAssumptionsId);
  }

  const { superTopicName, subTopicName } = extractTopicNames(roomState);
  if (superTopicName || subTopicName) {
    actions.setTopicNames(superTopicName, subTopicName);
  }
}

/**
 * Manages the full join → leave lifecycle for a specific chat room.
 * - Sets currentRoomId immediately for UI display.
 * - Fetches room state (system prompt, participants) from REST API.
 * - Emits `join-room` via WebSocket; sets alias on success.
 * - Retries join if socket connects late.
 * - Emits `leave-room` on unmount only when the room is not kept in the sidebar.
 */
export function useRoom(roomId: string) {
  const { setCurrentRoom } = useSessionStore();
  const {
    setMyAlias,
    setSystemPrompt,
    setParticipants,
    setRoomStatus,
    setBaselineAssumptionsId,
    setTopicNames,
    resetRoom,
  } = useRoomStore();

  useEffect(() => {
    if (!roomId) return;

    setCurrentRoom(roomId);

    const sidebarMessages = useSidebarStore.getState().chatMessages[roomId];
    if (sidebarMessages?.length) {
      useRoomStore.getState().setMessages(sidebarMessages);
    }
    const sidebarAlias = useSidebarStore.getState().chatAliases[roomId];
    if (sidebarAlias != null) {
      useRoomStore.getState().setMyAlias(sidebarAlias);
    }

    const sidebarChat = useSidebarStore.getState().chats.find((c) => c.roomId === roomId);
    if (sidebarChat?.subTopicName || sidebarChat?.superTopicName) {
      setTopicNames(sidebarChat.superTopicName ?? '', sidebarChat.subTopicName ?? '');
    }

    const roomActions = {
      setSystemPrompt,
      setParticipants,
      setRoomStatus,
      setBaselineAssumptionsId,
      setTopicNames,
    };

    api.getRoomState(roomId)
      .then((state: unknown) => {
        applyRoomState(state as RoomStateResponse, roomActions);
      })
      .catch(() => {
        // Room state not available — keep sidebar topic names when present
      });

    joinChatRoom(roomId, (result) => {
      if (result.success && result.alias != null) {
        setMyAlias(result.alias);
        if (useSidebarStore.getState().chats.some((c) => c.roomId === roomId)) {
          useSidebarStore.getState().setAlias(roomId, result.alias);
        }
      }
    });

    return () => {
      const stillInSidebar = useSidebarStore.getState().chats.some((c) => c.roomId === roomId);
      if (!stillInSidebar) {
        const socket = getSocket();
        if (socket?.connected) {
          socket.emit('leave-room', { roomId });
        }
      }
      resetRoom();
      setCurrentRoom(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);
}

/** Exported for ChatRoom header fallback fetch. */
export { extractTopicNames, applyRoomState };
export type { RoomStateResponse };
