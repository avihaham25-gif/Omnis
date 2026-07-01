import { getSocket } from '../../services/socket-manager';
import { useSessionStore } from '../../stores/session-store';

interface VotePanelProps {
  voteId: string;
  status: string;
}

/**
 * VotePanel — displays active vote with approve/reject buttons.
 * Shows real-time vote status from the store.
 */
export function VotePanel({ voteId, status }: VotePanelProps) {
  const currentRoomId = useSessionStore((s) => s.currentRoomId);

  const handleVote = (inFavor: boolean) => {
    const socket = getSocket();
    if (!socket || !currentRoomId) return;
    socket.emit('cast-vote', { roomId: currentRoomId, voteId, inFavor });
  };

  if (status === 'approved') {
    return (
      <div className="px-4 py-2 bg-consensus-high/10 border-b border-consensus-high/20 text-sm text-consensus-high">
        ✓ ההצעה אושרה — הפרומפט עודכן
      </div>
    );
  }

  if (status === 'rejected') {
    return (
      <div className="px-4 py-2 bg-consensus-low/10 border-b border-consensus-low/20 text-sm text-consensus-low">
        ✗ ההצעה נדחתה
      </div>
    );
  }

  return (
    <div className="px-4 py-2 bg-status-voting/10 border-b border-status-voting/20 flex items-center justify-between">
      <span className="text-sm text-accent-muted">הצעה לשינוי הפרומפט — הצביעו</span>
      <div className="flex gap-2">
        <button
          onClick={() => handleVote(true)}
          className="px-3 py-1 text-xs bg-consensus-high/20 text-consensus-high rounded hover:bg-consensus-high/30 transition-colors"
          aria-label="הצבעה בעד"
        >
          בעד
        </button>
        <button
          onClick={() => handleVote(false)}
          className="px-3 py-1 text-xs bg-consensus-low/20 text-consensus-low rounded hover:bg-consensus-low/30 transition-colors"
          aria-label="הצבעה נגד"
        >
          נגד
        </button>
      </div>
    </div>
  );
}
