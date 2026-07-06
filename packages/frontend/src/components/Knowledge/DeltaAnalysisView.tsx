export interface AssumptionDelta {
  assumption: string;
  category: 'challenged' | 'updated' | 'validated';
  explanation: string | null;
}

export interface DeltaAnalysis {
  assumptions: AssumptionDelta[];
}

interface DeltaAnalysisViewProps {
  deltaAnalysis: DeltaAnalysis;
}

/**
 * Returns the Tailwind color classes for a delta analysis category tag.
 *
 * Exported for property-based testing (Property 12).
 *
 * Validates: Requirements 9.5
 */
export function getDeltaCategoryColor(category: 'challenged' | 'updated' | 'validated'): string {
  switch (category) {
    case 'validated':
      return 'bg-green-500/20 text-green-400';
    case 'updated':
      return 'bg-orange-500/20 text-orange-400';
    case 'challenged':
      return 'bg-red-500/20 text-red-400';
  }
}

/** Hebrew label for each delta category */
function getCategoryLabel(category: 'challenged' | 'updated' | 'validated'): string {
  switch (category) {
    case 'validated':
      return 'אומתה';
    case 'updated':
      return 'עודכנה';
    case 'challenged':
      return 'אותגרה';
  }
}

/**
 * DeltaAnalysisView — displays the delta analysis comparing discussion conclusions
 * to initial assumptions.
 *
 * Each assumption is shown with a colored category tag:
 * - Green for "אומתה" (validated)
 * - Orange for "עודכנה" (updated)
 * - Red for "אותגרה" (challenged)
 *
 * Explanation text is shown for challenged/updated assumptions.
 * Designed for dark mode with RTL Hebrew text.
 *
 * Validates: Requirements 9.5
 */
export function DeltaAnalysisView({ deltaAnalysis }: DeltaAnalysisViewProps) {
  const { assumptions } = deltaAnalysis;

  if (assumptions.length === 0) {
    return (
      <div className="text-sm text-accent-dim" role="status">
        אין ניתוח דלתא זמין
      </div>
    );
  }

  return (
    <div className="space-y-4" dir="rtl" aria-label="ניתוח דלתא">
      {assumptions.map((item, idx) => (
        <div key={idx} className="p-3 rounded-lg bg-surface-light/10">
          <div className="flex items-center gap-2 mb-1">
            <span
              className={`text-xs px-2 py-0.5 rounded-full font-medium ${getDeltaCategoryColor(item.category)}`}
            >
              {getCategoryLabel(item.category)}
            </span>
          </div>
          <p className="text-sm text-accent font-medium leading-relaxed">
            {item.assumption}
          </p>
          {item.explanation && (item.category === 'challenged' || item.category === 'updated') && (
            <p className="text-xs text-accent-muted mt-2 leading-relaxed">
              {item.explanation}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
