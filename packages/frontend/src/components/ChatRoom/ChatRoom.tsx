import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRoomStore } from '../../stores/room-store';
import { useSessionStore } from '../../stores/session-store';
import { StatusBar } from '../StatusBar';
import { MessageList } from './MessageList';
import { MessageInput } from './MessageInput';
import { VotePanel } from './VotePanel';
import { SystemPromptDisplay } from './SystemPromptDisplay';

/**
 * ChatRoom Container — assembles all chat room sub-components.
 * Shows SystemPrompt on first entry, then the chat interface.
 * Reads from useRoomStore for messages, participants, votes.
 * Reads from useSessionStore for current user's alias.
 */
export function ChatRoom() {
  const navigate = useNavigate();
  const { participants, messages, systemPrompt, activeVote, myAlias } = useRoomStore();
  const currentRoomId = useSessionStore((s) => s.currentRoomId);
  const [hasAgreedToPrompt, setHasAgreedToPrompt] = useState(false);

  const handleClose = () => {
    navigate('/rooms');
  };

  if (!currentRoomId) {
    return (
      <div className="flex items-center justify-center h-full text-accent-muted">
        בחר חדר דיון להצטרפות
      </div>
    );
  }

  // Show system prompt agreement screen if prompt exists and user hasn't agreed yet
  if (systemPrompt && systemPrompt.clauses.length > 0 && !hasAgreedToPrompt) {
    return (
      <SystemPromptDisplay
        prompt={systemPrompt}
        onAgree={() => setHasAgreedToPrompt(true)}
        onDecline={() => {
          // Navigate back — user declined the room's rules
          window.history.back();
        }}
      />
    );
  }

  return (
    <div className="relative flex flex-col h-[calc(100vh-theme(spacing.header)-3rem)] bg-charcoal">
      <button
        type="button"
        onClick={handleClose}
        className="absolute top-3 left-3 z-20 flex items-center justify-center w-9 h-9 rounded-lg text-lg font-medium text-slate-300 transition-colors hover:text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/50"
        style={{
          backgroundColor: 'rgba(15, 22, 41, 0.85)',
          border: '1px solid rgba(59, 130, 246, 0.2)',
        }}
        aria-label="סגור חדר דיון"
      >
        ✕
      </button>

      {/* Status Bar — participants and reputation */}
      <StatusBar
        participants={participants.map((alias) => ({
          alias,
          stars: [],
        }))}
        currentAlias={myAlias ?? undefined}
      />

      {/* System prompt summary (collapsed) */}
      {systemPrompt && systemPrompt.clauses.length > 0 && (
        <div className="px-4 py-2 bg-surface/30 border-b border-charcoal-50/20 text-xs text-accent-dim">
          📋 נושא: {systemPrompt.clauses[0].content.slice(0, 60)}
          {systemPrompt.clauses[0].content.length > 60 ? '...' : ''}
        </div>
      )}

      {/* Active Vote Panel */}
      {activeVote && <VotePanel voteId={activeVote.voteId} status={activeVote.status} />}

      {/* Messages Area */}
      <MessageList messages={messages} myAlias={myAlias} />

      {/* Message Input */}
      <MessageInput roomId={currentRoomId} />
    </div>
  );
}
