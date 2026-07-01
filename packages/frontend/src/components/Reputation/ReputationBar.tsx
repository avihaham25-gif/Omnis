import { useState } from 'react';
import { useReputationStore } from '../../stores/reputation-store';
import { ReputationModal } from './ReputationModal';
import type { ReputationStar } from '@omnis/shared';

interface ReputationBarProps {
  stars?: ReputationStar[];
  clickable?: boolean;
  size?: 'sm' | 'md';
}

/**
 * ReputationBar — displays 5 domain-colored stars.
 *
 * DESIGN PHILOSOPHY:
 * - Subtle, non-intrusive — encourages quality without creating hierarchy
 * - Star brightness indicates expertise level (not "rank")
 * - Positioned ONLY in the header, never next to messages (prevents authority bias)
 * - Clicking opens a detailed breakdown modal
 */
export function ReputationBar({ stars, clickable = true, size = 'sm' }: ReputationBarProps) {
  const [showModal, setShowModal] = useState(false);
  const storeProfile = useReputationStore((s) => s.profile);

  const displayStars = stars || storeProfile?.stars || getDefaultStars();

  return (
    <>
      <button
        onClick={() => clickable && setShowModal(true)}
        className={`flex ${size === 'sm' ? 'gap-0.5' : 'gap-1'} items-center ${clickable ? 'cursor-pointer hover:opacity-80' : 'cursor-default'} transition-opacity`}
        aria-label="סרגל מוניטין — לחץ לפירוט"
        disabled={!clickable}
      >
        {displayStars.map((star, idx) => (
          <Star key={idx} star={star} size={size} />
        ))}
      </button>

      {showModal && <ReputationModal onClose={() => setShowModal(false)} />}
    </>
  );
}

function Star({ star, size }: { star: ReputationStar; size: 'sm' | 'md' }) {
  const sizeClass = size === 'sm' ? 'w-3 h-3' : 'w-4 h-4';

  return (
    <div
      className={`${sizeClass} rounded-full transition-all duration-500 reputation-star-glow`}
      style={{
        backgroundColor: star.color,
        opacity: 0.3 + star.intensity * 0.7,
        filter:
          star.intensity > 0.7
            ? `brightness(${1 + (star.intensity - 0.7) * 0.5})`
            : undefined,
      }}
      title={`${star.domain}: ${Math.round(star.intensity * 100)}%`}
      aria-label={`${star.domain} ${Math.round(star.intensity * 100)} אחוז`}
    />
  );
}

function getDefaultStars(): ReputationStar[] {
  return [
    { domain: 'גיאופוליטיקה', color: '#e53e3e', intensity: 0, score: 0 },
    { domain: 'רפואה', color: '#3182ce', intensity: 0, score: 0 },
    { domain: 'כלכלה', color: '#38a169', intensity: 0, score: 0 },
    { domain: 'טכנולוגיה', color: '#805ad5', intensity: 0, score: 0 },
    { domain: 'חברה', color: '#dd6b20', intensity: 0, score: 0 },
  ];
}
