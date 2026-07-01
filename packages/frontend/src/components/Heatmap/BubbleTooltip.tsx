import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { SubTopicHoverInfo } from '@omnis/shared';

interface BubbleTooltipProps {
  subTopicId: string;
  x: number;
  y: number;
  onClose: () => void;
}

/**
 * Tooltip shown on bubble click in the heatmap.
 *
 * Displays:
 *   • Consensus percentage
 *   • Number of high-rated (5-star) active users
 *   • "Join disagreement room" button → navigates to the most contested room
 *
 * Requirements: 10.2, 10.3, 10.4
 */
export function BubbleTooltip({ subTopicId, x, y, onClose }: BubbleTooltipProps) {
  const navigate = useNavigate();
  const [details, setDetails] = useState<SubTopicHoverInfo | null>(null);

  useEffect(() => {
    let cancelled = false;

    fetch(`/api/heatmap/${subTopicId}`)
      .then(r => r.json())
      .then((data: SubTopicHoverInfo) => {
        if (!cancelled) setDetails(data);
      })
      .catch(() => {
        if (!cancelled) {
          setDetails({
            consensusPercentage: 50,
            highRatedActiveUsers: 0,
            maxDisagreementRoomId: null,
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [subTopicId]);

  const handleJoin = () => {
    if (details?.maxDisagreementRoomId) {
      navigate(`/rooms/${details.maxDisagreementRoomId}`);
    }
    onClose();
  };

  // Keep tooltip inside viewport bounds.
  const safeX = Math.min(x, (typeof window !== 'undefined' ? window.innerWidth : 800) - 200);
  const safeY = Math.min(y - 80, (typeof window !== 'undefined' ? window.innerHeight : 600) - 150);

  return (
    <div
      className="fixed z-50 card p-3 min-w-[180px] text-sm shadow-lg"
      style={{ left: safeX, top: Math.max(8, safeY) }}
      role="tooltip"
      aria-live="polite"
    >
      {!details ? (
        <p className="text-accent-dim text-xs">טוען...</p>
      ) : (
        <>
          <div className="flex justify-between mb-1">
            <span className="text-accent-dim">הסכמה:</span>
            <span className="text-accent font-medium">{details.consensusPercentage}%</span>
          </div>

          <div className="flex justify-between mb-3">
            <span className="text-accent-dim">מומחים פעילים:</span>
            <span className="text-accent">{details.highRatedActiveUsers}</span>
          </div>

          {details.maxDisagreementRoomId && (
            <button
              onClick={handleJoin}
              className="w-full text-xs bg-consensus-low/20 text-consensus-low rounded py-1 hover:bg-consensus-low/30 transition-colors"
            >
              הצטרף לדיון במחלוקת
            </button>
          )}

          <button
            onClick={onClose}
            className="absolute top-1 left-2 text-accent-dim hover:text-accent text-xs"
            aria-label="סגור"
          >
            ✕
          </button>
        </>
      )}
    </div>
  );
}
