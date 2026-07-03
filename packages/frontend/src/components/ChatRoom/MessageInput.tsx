import { useState, useRef } from 'react';
import { getSocket } from '../../services/socket-manager';

interface MessageInputProps {
  roomId: string;
  disabled?: boolean;
}

/**
 * MessageInput — text input for sending messages.
 * Focus is managed via setTimeout to avoid interfering with React's render cycle.
 */
export function MessageInput({ roomId, disabled }: MessageInputProps) {
  const [text, setText] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  /** Safely return focus after DOM has updated */
  const refocus = () => {
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const handleSend = () => {
    if (!text.trim() || isProcessing) return;

    const socket = getSocket();
    if (!socket) {
      console.warn('[MessageInput] Socket not connected');
      return;
    }

    const messageContent = text.trim();

    // Update state
    setIsProcessing(true);
    setText('');

    // Focus after DOM settles (not during render)
    refocus();

    // Listen for processing status
    const handleProcessingStatus = (data: { status: string }) => {
      if (data.status === 'complete' || data.status === 'error') {
        setIsProcessing(false);
        socket.off('message-processing', handleProcessingStatus);
        refocus();
      }
    };
    socket.on('message-processing', handleProcessingStatus);

    // Also handle 'message-filtered' (message was blocked by AI)
    socket.once('message-filtered', () => {
      setIsProcessing(false);
      socket.off('message-processing', handleProcessingStatus);
      refocus();
    });

    // Send the message with browser language
    const lang = navigator.language?.split('-')[0] || 'en';
    socket.emit('send-message', { roomId, content: messageContent, lang });

    // Safety timeout — if no response in 15s, reset processing state
    setTimeout(() => {
      setIsProcessing(false);
      socket.off('message-processing', handleProcessingStatus);
    }, 15000);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="border-t border-charcoal-50/20 px-4 py-3 bg-surface/30">
      {isProcessing && (
        <div className="text-xs text-accent-dim mb-2 animate-pulse">מעבד את ההודעה...</div>
      )}
      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="הקלד הודעה..."
          disabled={disabled || isProcessing}
          className="flex-1 bg-charcoal-50 text-accent rounded-lg px-4 py-2 text-sm
                     placeholder:text-accent-dim border border-charcoal-50/30
                     focus:border-accent-dim focus:outline-none transition-colors"
          aria-label="שדה הודעה"
        />
        <button
          onClick={handleSend}
          disabled={!text.trim() || isProcessing || disabled}
          className="px-4 py-2 text-sm font-medium bg-surface-light text-accent rounded-lg
                     hover:bg-surface-hover disabled:opacity-30 disabled:cursor-not-allowed
                     transition-colors"
          aria-label="שלח הודעה"
        >
          שלח
        </button>
      </div>
    </div>
  );
}
