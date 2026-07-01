import type { NumericAlias, ReputationStar } from '@omnis/shared';

interface Participant {
  alias: NumericAlias;
  stars: ReputationStar[];
}

interface StatusBarProps {
  participants: Participant[];
  currentAlias?: NumericAlias;
}

/**
 * Status Bar Component — displayed in chat room header.
 * Shows all participants with their reputation star bars.
 *
 * Design: Polymarket-style, minimal, data-first.
 * Each participant shows their numeric alias and a 5-color star bar
 * where each segment represents a knowledge domain.
 *
 * PRIVACY: Only shows alias numbers and aggregate reputation levels.
 * No identifying information displayed.
 */
export function StatusBar({ participants, currentAlias }: StatusBarProps) {
  return (
    <div
      className="flex items-center gap-4 px-4 py-2 bg-surface/50 border-b border-charcoal-50/20"
      role="status"
      aria-label="משתתפי החדר"
    >
      {/* Participant slots (up to 5) */}
      <div className="flex items-center gap-6">
        {participants.slice(0, 5).map((participant) => (
          <ParticipantSlot
            key={participant.alias}
            participant={participant}
            isCurrentUser={participant.alias === currentAlias}
          />
        ))}

        {/* Empty slots for remaining capacity */}
        {Array.from({ length: Math.max(0, 5 - participants.length) }, (_, i) => (
          <EmptySlot key={`empty-${i}`} />
        ))}
      </div>
    </div>
  );
}

/**
 * Individual participant display with alias number and star bar.
 */
function ParticipantSlot({
  participant,
  isCurrentUser,
}: {
  participant: Participant;
  isCurrentUser: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center gap-1 ${isCurrentUser ? 'ring-1 ring-accent-dim/30 rounded-lg p-1' : ''}`}
    >
      {/* Numeric Alias */}
      <span
        className={`text-xs font-medium ${isCurrentUser ? 'text-accent-bright' : 'text-accent-muted'}`}
      >
        #{participant.alias}
      </span>

      {/* Star Bar — 5 colored segments */}
      <div className="flex gap-0.5" aria-label={`מוניטין משתתף ${participant.alias}`}>
        {participant.stars.map((star, idx) => (
          <div
            key={idx}
            className="reputation-star"
            style={{
              backgroundColor: star.color,
              opacity: 0.3 + star.intensity * 0.7, // 0.3 (min) to 1.0 (max)
            }}
            title={`${star.domain}: ${Math.round(star.intensity * 100)}%`}
            aria-label={`${star.domain} ${Math.round(star.intensity * 100)}%`}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Empty participant slot — shows available room capacity.
 */
function EmptySlot() {
  return (
    <div className="flex flex-col items-center gap-1 opacity-20">
      <span className="text-xs font-medium text-accent-dim">—</span>
      <div className="flex gap-0.5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="reputation-star bg-accent-dim/20" />
        ))}
      </div>
    </div>
  );
}
