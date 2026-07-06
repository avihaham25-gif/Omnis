interface TruthQualityBadgeProps {
  score: number; // 1-10
  note: string | null;
}

/**
 * TruthQualityBadge — displays the Truth Quality Index (מדד איכות אמת)
 * as a numeric score (1-10) with a color-coded visual indicator.
 *
 * Color mapping:
 *  - High (8-10): green
 *  - Medium (4-7): orange
 *  - Low (1-3): red
 *
 * When `note` is provided (e.g., "אין נתוני הצלבה זמינים"), it is displayed
 * as supplementary text below the score.
 */
export function TruthQualityBadge({ score, note }: TruthQualityBadgeProps) {
  const colorClass = getTruthQualityColor(score);

  return (
    <div dir="rtl" className="flex flex-col items-start gap-1">
      <span className="text-xs text-accent-dim">מדד איכות אמת</span>

      <div className="flex items-center gap-2">
        {/* Shield icon with color-coded background */}
        <div
          className={`flex items-center justify-center w-9 h-9 rounded-full ${colorClass.bg}`}
          aria-label={`מדד איכות אמת: ${score} מתוך 10`}
        >
          <svg
            className={`w-5 h-5 ${colorClass.icon}`}
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3zm0 14.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1-4.5h-2V7h2v5z" />
          </svg>
        </div>

        {/* Numeric score */}
        <span className={`text-xl font-bold ${colorClass.text}`}>
          {score}<span className="text-sm font-normal text-accent-dim">/10</span>
        </span>
      </div>

      {/* Truth quality note (e.g., "אין נתוני הצלבה זמינים") */}
      {note && (
        <p className="text-xs text-accent-muted mt-0.5">{note}</p>
      )}
    </div>
  );
}

/**
 * Returns Tailwind color classes based on truth quality score level.
 * Exported for property-based testing.
 */
export function getTruthQualityColor(score: number): {
  text: string;
  bg: string;
  icon: string;
} {
  if (score >= 8) {
    return {
      text: 'text-consensus-high',
      bg: 'bg-consensus-high/20',
      icon: 'text-consensus-high',
    };
  }
  if (score >= 4) {
    return {
      text: 'text-consensus-medium',
      bg: 'bg-consensus-medium/20',
      icon: 'text-consensus-medium',
    };
  }
  return {
    text: 'text-consensus-low',
    bg: 'bg-consensus-low/20',
    icon: 'text-consensus-low',
  };
}
