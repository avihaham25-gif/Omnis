import { useRoomStore } from '../../stores/room-store';
import { useSessionStore } from '../../stores/session-store';
import { StatusBar } from '../StatusBar';
import { MessageList } from './MessageList';
import { MessageInput } from './MessageInput';
import { VotePanel } from './VotePanel';

/**
 * ChatRoom Container — assembles all chat room sub-components.
 * Reads from useRoomStore for messages, participants, votes.
 * Reads from useSessionStore for current user's alias.
 */
export function ChatRoom() {
  const { participants, messages, systemPrompt, activeVote, roomStatus, myAlias } = useRoomStore();
  const currentRoomId = useSessionStore((s) => s.currentRoomId);

  if (!currentRoomId) {
    return (
      <div className="flex items-center justify-center h-full text-accent-muted">
        בחר חדר דיון להצטרפות
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-theme(spacing.header)-3rem)] bg-charcoal">
      {/* Status Bar — participants and reputation */}
      <StatusBar
        participants={participants.map((alias) => ({
          alias,
          stars: [], // Will be populated from reputation store in integration
        }))}
        currentAlias={myAlias ?? undefined}
      />

      {/* Active Vote Panel */}
      {activeVote && <VotePanel voteId={activeVote.voteId} status={activeVote.status} />}

      {/* Messages Area */}
      <MessageList messages={messages} myAlias={myAlias} />

      {/* Message Input */}
      <MessageInput roomId={currentRoomId} />
    </div>
  );
}
