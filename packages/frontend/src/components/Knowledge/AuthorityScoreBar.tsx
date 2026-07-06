/**
 * Returns the Tailwind background color class for a given Room Authority Score.
 * Color coding: green for ≥70, orange for 40–69, red for 1–39.
 *
 * Uses project design tokens: consensus-high (#38a169), consensus-medium (#d69e2e),
 * consensus-low (#e53e3e).
 */
export function getAuthorityColor(score: number): string {
  if (score >= 70) return 'bg-consensus-high';
  if (score >= 40) return 'bg-consensus-medium';
  return 'bg-consensus-low';
}

/**
 * Returns the Tailwind text color class for a given Room Authority Score.
 * Green for ≥70, orange for 40–69, red for 1–39.
 */
export function getAuthorityTextColor(score: number): string {
  if (score >= 70) return 'text-consensus-high';
  if (score >= 40) return 'text-consensus-medium';
  return 'text-consensus-low';
}

interface AuthorityScoreBarProps {
  score: number; // 1-100
}

/**
 * AuthorityScoreBar — visual progress bar displaying the Room Authority Score.
 *
 * Renders a horizontal bar (1–100) with color coding based on score level:
 * - Green (≥70): high authority
 * - Orange (40–69): moderate authority
 * - Red (1–39): low authority
 *
 * The numeric score is displayed next to the bar. Styled for Dark Mode.
 *
 * Requirements: 9.2
 */
export function AuthorityScoreBar({ score }: AuthorityScoreBarProps) {
  const clampedScore = Math.max(1, Math.min(100, Math.round(score)));
  const barColorClass = getAuthorityColor(clampedScore);
  const textColorClass = getAuthorityTextColor(clampedScore);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-sm text-accent-muted">ציון סמכות חדר</span>
        <span className={`text-lg font-bold ${textColorClass}`}>
          {clampedScore}
          <span className="text-xs text-accent-dim font-normal mr-1">/100</span>
        </span>
      </div>
      <div
        className="w-full h-3 rounded-full bg-charcoal-50 overflow-hidden"
        role="progressbar"
        aria-valuenow={clampedScore}
        aria-valuemin={1}
        aria-valuemax={100}
        aria-label={`ציון סמכות חדר: ${clampedScore} מתוך 100`}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
          style={{ width: `${clampedScore}%` }}
        />
      </div>
    </div>
  );
}
