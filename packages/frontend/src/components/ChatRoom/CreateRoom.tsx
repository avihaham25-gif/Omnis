import { useState } from 'react';

interface CreateRoomProps {
  subTopicId: string;
  suggestedPrompt?: { clauses: { content: string }[] };
  onSubmit: (prompt: { clauses: { content: string }[] }) => void;
  onCancel: () => void;
}

/**
 * Room Creation Flow — form to create a new discussion room.
 * Allows defining a system prompt (1-5 clauses, 1-5 lines each).
 * Shows AI suggestion if available.
 */
export function CreateRoom({ subTopicId, suggestedPrompt, onSubmit, onCancel }: CreateRoomProps) {
  const [clauses, setClauses] = useState<string[]>(
    suggestedPrompt?.clauses.map((c) => c.content) || ['']
  );

  const handleAddClause = () => {
    if (clauses.length < 5) {
      setClauses([...clauses, '']);
    }
  };

  const handleRemoveClause = (idx: number) => {
    if (clauses.length > 1) {
      setClauses(clauses.filter((_, i) => i !== idx));
    }
  };

  const handleChange = (idx: number, value: string) => {
    const updated = [...clauses];
    updated[idx] = value;
    setClauses(updated);
  };

  const handleSubmit = () => {
    const validClauses = clauses.filter((c) => c.trim().length > 0);
    if (validClauses.length === 0) return;
    onSubmit({ clauses: validClauses.map((content) => ({ content })) });
  };

  const handleUseSuggestion = () => {
    if (suggestedPrompt) {
      setClauses(suggestedPrompt.clauses.map((c) => c.content));
    }
  };

  return (
    <div className="card p-6 max-w-2xl mx-auto">
      <h2 className="text-lg font-semibold text-accent-bright mb-4">יצירת חדר דיון חדש</h2>

      {suggestedPrompt && (
        <div className="mb-4 p-3 bg-surface-light/50 rounded-lg border border-accent-dim/20">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-accent-dim">הצעת AI:</span>
            <button
              onClick={handleUseSuggestion}
              className="text-xs text-accent-muted hover:text-accent transition-colors"
            >
              השתמש בהצעה
            </button>
          </div>
        </div>
      )}

      <div className="space-y-3 mb-4">
        {clauses.map((clause, idx) => (
          <div key={idx} className="flex gap-2 items-start">
            <span className="text-accent-dim text-sm mt-2">{idx + 1}.</span>
            <textarea
              value={clause}
              onChange={(e) => handleChange(idx, e.target.value)}
              placeholder={`סעיף ${idx + 1} — הגדר נקודת מוצא לדיון`}
              rows={2}
              maxLength={500}
              className="flex-1 bg-charcoal-50 text-accent text-sm rounded-lg px-3 py-2
                         border border-charcoal-50/30 resize-none
                         placeholder:text-accent-dim focus:border-accent-dim focus:outline-none"
              aria-label={`סעיף ${idx + 1}`}
            />
            {clauses.length > 1 && (
              <button
                onClick={() => handleRemoveClause(idx)}
                className="text-accent-dim hover:text-consensus-low text-sm mt-2"
                aria-label={`הסר סעיף ${idx + 1}`}
              >
                ✕
              </button>
            )}
          </div>
        ))}
      </div>

      {clauses.length < 5 && (
        <button
          onClick={handleAddClause}
          className="text-xs text-accent-muted hover:text-accent mb-4 transition-colors"
        >
          + הוסף סעיף
        </button>
      )}

      <div className="flex gap-3 justify-end border-t border-charcoal-50/20 pt-4">
        <button onClick={onCancel} className="px-4 py-2 text-sm text-accent-muted hover:text-accent">
          ביטול
        </button>
        <button
          onClick={handleSubmit}
          disabled={clauses.every((c) => !c.trim())}
          className="px-4 py-2 text-sm font-medium bg-surface-light text-accent-bright rounded-lg
                     hover:bg-surface-hover disabled:opacity-30 transition-colors"
        >
          צור חדר
        </button>
      </div>
    </div>
  );
}
