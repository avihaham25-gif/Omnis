import { useEffect, useRef } from 'react';
import { MessageBubble } from './MessageBubble';
import type { ProcessedMessage, NumericAlias } from '@omnis/shared';

interface MessageListProps {
  messages: ProcessedMessage[];
  myAlias: NumericAlias | null;
}

/**
 * MessageList — scrollable container for chat messages.
 * AUTO-SCROLLS to bottom when new messages arrive.
 */
export function MessageList({ messages, myAlias }: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (bottomRef.current && typeof bottomRef.current.scrollIntoView === 'function') {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length]);

  if (messages.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-accent-dim text-sm">
        הדיון עדיין לא התחיל. שלחו את ההודעה הראשונה!
      </div>
    );
  }

  return (
    <div
      className="flex-1 overflow-y-auto px-4 py-3 space-y-3"
      role="log"
      aria-label="הודעות הדיון"
    >
      {messages.map((msg, idx) => (
        <MessageBubble key={idx} message={msg} isOwn={msg.senderAlias === myAlias} />
      ))}
      <div ref={bottomRef} />
    </div>
  );
}
