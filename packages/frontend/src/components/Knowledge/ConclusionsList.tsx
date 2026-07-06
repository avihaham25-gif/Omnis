interface ConclusionsListProps {
  conclusions: string[];
}

/**
 * ConclusionsList — displays the 5 analytical conclusions from a discussion report.
 *
 * Each conclusion is rendered as a bullet point with bold font and clear spacing.
 * Designed for RTL Hebrew text in dark mode.
 *
 * Validates: Requirements 9.4
 */
export function ConclusionsList({ conclusions }: ConclusionsListProps) {
  if (conclusions.length === 0) {
    return (
      <div className="text-sm text-accent-dim" role="status">
        אין מסקנות זמינות
      </div>
    );
  }

  return (
    <ul className="space-y-3 list-disc list-inside" dir="rtl" aria-label="מסקנות הדיון">
      {conclusions.map((conclusion, idx) => (
        <li key={idx} className="text-sm font-semibold text-accent leading-relaxed">
          {conclusion}
        </li>
      ))}
    </ul>
  );
}
