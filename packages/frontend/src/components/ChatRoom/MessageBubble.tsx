import type { ProcessedMessage } from '@omnis/shared';

interface MessageBubbleProps {
  message: ProcessedMessage;
  isOwn: boolean;
}

/**
 * MessageBubble — minimalist text bubble.
 * NO profile images, NO names — only numeric alias and content.
 * Aligned right for own messages, left for others (RTL-aware).
 */
export function MessageBubble({ message, isOwn }: MessageBubbleProps) {
  return (
    <div className={`flex ${isOwn ? 'justify-start' : 'justify-end'}`}>
      <div className={`message-bubble ${isOwn ? 'bg-surface' : 'bg-surface-light'}`} dir="auto">
        {/* Alias indicator */}
        <span className="text-[10px] text-accent-dim block mb-0.5">#{message.senderAlias}</span>
        {/* Message content — dir=auto detects Hebrew/English automatically */}
        <p className="text-sm text-accent leading-relaxed whitespace-pre-wrap" dir="auto">{message.content}</p>
      </div>
    </div>
  );
}
