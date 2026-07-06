import { useState, useRef, useCallback } from 'react';
import { joinChatRoom, sendChatMessage } from '../../services/socket-manager';
import type { NumericAlias } from '@omnis/shared';

interface MessageInputProps {
  roomId: string;
  disabled?: boolean;
  /** Whether the user already has an alias in this room */
  isJoined?: boolean;
  /** Called when join succeeds so parent stores can update alias state */
  onJoined?: (alias: NumericAlias) => void;
}

/**
 * MessageInput — text input for sending messages.
 * Ensures socket connectivity and room membership before sending.
 */
export function MessageInput({ roomId, disabled, isJoined = false, onJoined }: MessageInputProps) {
  const [text, setText] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const refocus = () => {
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const dispatchMessage = useCallback(
    (messageContent: string, allowRejoin = true) => {
      setSendError(null);
      setIsProcessing(true);

      sendChatMessage(roomId, messageContent, {
        onProcessing: (status) => {
          if (status === 'complete' || status === 'error') {
            setIsProcessing(false);
            refocus();
          }
        },
        onFiltered: () => {
          setIsProcessing(false);
          setSendError('ההודעה נחסמה על ידי המערכת');
          refocus();
        },
        onError: (message) => {
          if (message === 'Not a participant in this room' && allowRejoin) {
            joinChatRoom(roomId, (result) => {
              if (result.success && result.alias != null) {
                onJoined?.(result.alias);
                dispatchMessage(messageContent, false);
              } else {
                setIsProcessing(false);
                setSendError('לא ניתן להצטרף לחדר');
                refocus();
              }
            });
            return;
          }
          setIsProcessing(false);
          if (message === 'timeout') {
            setSendError('התגובה מהשרת אורכת יותר מדי — נסה שוב');
          } else if (message !== 'אין חיבור לשרת') {
            setSendError('שליחת ההודעה נכשלה');
          } else {
            setSendError(message);
          }
          refocus();
        },
      });
    },
    [roomId, onJoined],
  );

  const handleSend = () => {
    if (!text.trim() || isProcessing || disabled) return;

    const messageContent = text.trim();
    setText('');
    refocus();

    if (isJoined) {
      dispatchMessage(messageContent);
      return;
    }

    setIsProcessing(true);
    joinChatRoom(roomId, (result) => {
      if (result.success && result.alias != null) {
        onJoined?.(result.alias);
        dispatchMessage(messageContent);
      } else {
        setIsProcessing(false);
        setSendError('לא ניתן להצטרף לחדר');
        refocus();
      }
    });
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
      {sendError && (
        <div className="text-xs text-consensus-low mb-2">{sendError}</div>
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
          type="button"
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
