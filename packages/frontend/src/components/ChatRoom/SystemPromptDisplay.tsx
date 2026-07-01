import type { SystemPrompt } from '@omnis/shared';

interface SystemPromptDisplayProps {
  prompt: SystemPrompt;
  onAgree: () => void;
  onDecline: () => void;
}

/**
 * SystemPrompt Display — shown when entering a room.
 * User must agree to the discussion rules before joining.
 */
export function SystemPromptDisplay({ prompt, onAgree, onDecline }: SystemPromptDisplayProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/90 backdrop-blur-sm">
      <div className="card max-w-lg w-full mx-4 p-6">
        <h2 className="text-lg font-semibold text-accent-bright mb-4">נקודות מוצא לדיון</h2>

        <div className="space-y-3 mb-6">
          {prompt.clauses.map((clause, idx) => (
            <div key={idx} className="flex gap-2">
              <span className="text-accent-dim text-sm">{idx + 1}.</span>
              <p className="text-sm text-accent leading-relaxed">{clause.content}</p>
            </div>
          ))}
        </div>

        <p className="text-xs text-accent-dim mb-4">
          בלחיצה על &quot;מסכים/ה&quot; את/ה מקבל/ת את כללי הדיון המפורטים למעלה.
        </p>

        <div className="flex gap-3 justify-end">
          <button
            onClick={onDecline}
            className="px-4 py-2 text-sm text-accent-muted hover:text-accent transition-colors"
            aria-label="לא מסכים לכללי הדיון"
          >
            לא מסכים/ה
          </button>
          <button
            onClick={onAgree}
            className="px-4 py-2 text-sm font-medium bg-surface-light text-accent-bright rounded-lg
                       hover:bg-surface-hover transition-colors"
            aria-label="מסכים לכללי הדיון"
          >
            מסכים/ה ומצטרף/ת
          </button>
        </div>
      </div>
    </div>
  );
}
