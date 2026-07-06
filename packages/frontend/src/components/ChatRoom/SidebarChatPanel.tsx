import { useEffect, useRef } from 'react';
import { useSidebarStore } from '../../stores/sidebar-store';
import { useSessionStore } from '../../stores/session-store';
import { joinChatRoom, getSocket } from '../../services/socket-manager';
import { api } from '../../services/api';
import { MessageBubble } from './MessageBubble';
import { MessageInput } from './MessageInput';
import type { NumericAlias } from '@omnis/shared';

interface SidebarChatPanelProps {
  roomId: string;
}

/**
 * Compact chat panel rendered inside the sidebar (320px width).
 * WebSocket messages are routed centrally via socket-manager.
 */
export function SidebarChatPanel({ roomId }: SidebarChatPanelProps) {
  const messages = useSidebarStore((s) => s.chatMessages[roomId] || []);
  const myAlias = useSidebarStore((s) => s.chatAliases[roomId]);
  const { setAlias } = useSidebarStore();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!roomId) return;

    joinChatRoom(roomId, (result) => {
      if (result.success && result.alias != null) {
        setAlias(roomId, result.alias);
      }
    });

    api.getRoomState(roomId).catch(() => {});

    return () => {
      const onFullPage = useSessionStore.getState().currentRoomId === roomId;
      if (!onFullPage) {
        const socket = getSocket();
        if (socket?.connected) {
          socket.emit('leave-room', { roomId });
        }
      }
    };
  }, [roomId, setAlias]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleJoined = (alias: NumericAlias) => {
    setAlias(roomId, alias);
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-2">
        {messages.length === 0 ? (
          <p className="text-xs text-slate-500 text-center mt-4">אין הודעות עדיין</p>
        ) : (
          messages.map((msg, idx) => (
            <MessageBubble
              key={idx}
              message={msg}
              isOwn={msg.senderAlias === myAlias}
            />
          ))
        )}
        <div ref={bottomRef} />
      </div>
      <MessageInput
        roomId={roomId}
        isJoined={myAlias != null}
        onJoined={handleJoined}
      />
    </div>
  );
}
