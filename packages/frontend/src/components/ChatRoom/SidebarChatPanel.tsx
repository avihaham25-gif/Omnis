import { useEffect, useRef } from 'react';
import { useSidebarStore } from '../../stores/sidebar-store';
import { useSessionStore } from '../../stores/session-store';
import { getSocket } from '../../services/socket-manager';
import { api } from '../../services/api';
import { MessageBubble } from './MessageBubble';
import { MessageInput } from './MessageInput';
import type { NumericAlias, ProcessedMessage } from '@omnis/shared';

interface SidebarChatPanelProps {
  roomId: string;
}

/**
 * Compact chat panel rendered inside the sidebar (280px width).
 * 
 * KEY DIFFERENCE from the full-page ChatRoom:
 * - Uses per-room message storage in sidebar-store (not the global room-store)
 * - Does NOT call resetRoom() on tab switch — messages persist per-room
 * - Manages its own WebSocket join/leave lifecycle independently
 */
export function SidebarChatPanel({ roomId }: SidebarChatPanelProps) {
  const messages = useSidebarStore((s) => s.chatMessages[roomId] || []);
  const myAlias = useSidebarStore((s) => s.chatAliases[roomId]);
  const { addMessage, setAlias } = useSidebarStore();
  const bottomRef = useRef<HTMLDivElement>(null);
  const joinedRef = useRef<string | null>(null);

  // Join room and listen for messages — per-room, independent lifecycle
  useEffect(() => {
    if (!roomId || joinedRef.current === roomId) return;

    const attemptJoin = () => {
      const socket = getSocket();
      if (!socket?.connected) {
        const timer = setTimeout(attemptJoin, 500);
        return () => clearTimeout(timer);
      }

      // Join room
      socket.emit(
        'join-room',
        { roomId },
        (result: { success: boolean; alias?: NumericAlias }) => {
          if (result.success && result.alias != null) {
            setAlias(roomId, result.alias);
            joinedRef.current = roomId;
          }
        }
      );

      // Listen for new messages — only accept messages for THIS room
      const handleNewMessage = (msg: ProcessedMessage & { roomId?: string }) => {
        if (msg.roomId && msg.roomId !== roomId) return; // not for this room
        addMessage(roomId, msg);
      };
      socket.on('new-message', handleNewMessage);

      return () => {
        socket.off('new-message', handleNewMessage);
      };
    };

    // Fetch existing room state
    api.getRoomState(roomId).catch(() => {});

    const cleanup = attemptJoin();

    return () => {
      if (typeof cleanup === 'function') cleanup();
      // Leave room on unmount (panel removed from sidebar entirely)
      const socket = getSocket();
      if (socket?.connected && joinedRef.current === roomId) {
        socket.emit('leave-room', { roomId });
        joinedRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  return (
    <div className="flex flex-col h-full">
      {/* Messages area — scrollable */}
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
      {/* Input */}
      <MessageInput roomId={roomId} />
    </div>
  );
}
