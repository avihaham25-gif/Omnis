import { useReputationStore } from '../../stores/reputation-store';

interface ReputationModalProps {
  onClose: () => void;
}

/**
 * ReputationModal — detailed breakdown shown on star bar click.
 * Semi-transparent modal showing reputation sources.
 *
 * Shows: time spent, likes, votes, prompts approved, per-topic breakdown.
 * Does NOT show: session tokens, hashes, or internal scoring weights.
 */
export function ReputationModal({ onClose }: ReputationModalProps) {
  const profile = useReputationStore((s) => s.profile);
  const breakdown = useReputationStore((s) => s.breakdown);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div className="card max-w-md w-full mx-4 p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-accent-bright">פירוט מוניטין</h2>
          <button
            onClick={onClose}
            className="text-accent-dim hover:text-accent"
            aria-label="סגור"
          >
            ✕
          </button>
        </div>

        {/* Star Bar (large) */}
        {profile && (
          <div className="flex gap-2 justify-center mb-6">
            {profile.stars.map((star, idx) => (
              <div key={idx} className="flex flex-col items-center gap-1">
                <div
                  className="w-6 h-6 rounded-full"
                  style={{
                    backgroundColor: star.color,
                    opacity: 0.3 + star.intensity * 0.7,
                  }}
                />
                <span className="text-[9px] text-accent-dim">{star.domain}</span>
                <span className="text-[10px] text-accent-muted">{Math.round(star.score)}%</span>
              </div>
            ))}
          </div>
        )}

        {/* Breakdown Stats */}
        {breakdown && (
          <div className="space-y-3 text-sm">
            <div className="flex justify-between text-accent-muted">
              <span>⏱ זמן בדיונים</span>
              <span className="text-accent">{breakdown.timeSpent} דקות</span>
            </div>
            <div className="flex justify-between text-accent-muted">
              <span>👍 לייקים שהתקבלו</span>
              <span className="text-accent">{breakdown.likesReceived}</span>
            </div>
            <div className="flex justify-between text-accent-muted">
              <span>🗳️ הצבעות שהתקבלו</span>
              <span className="text-accent">{breakdown.votesReceived}</span>
            </div>
            <div className="flex justify-between text-accent-muted">
              <span>💡 יוזמות שאושרו</span>
              <span className="text-accent">{breakdown.approvedPromptInitiatives}</span>
            </div>
          </div>
        )}

        {!breakdown && (
          <p className="text-sm text-accent-dim text-center">
            עוד אין נתוני מוניטין. השתתף בדיונים כדי לצבור מוניטין.
          </p>
        )}

        <p className="text-[10px] text-accent-dim mt-4 text-center">
          המוניטין מחושב על סמך השתתפות, תרומה ומעורבות בדיונים.
        </p>
      </div>
    </div>
  );
}
