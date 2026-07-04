import type { SuperTopicSection as SuperTopicSectionType } from '@omnis/shared';
import { HeatmapTile } from './HeatmapTile';

interface SuperTopicSectionProps {
  section: SuperTopicSectionType;
  favoriteIds: Set<string>;
  onToggleFavorite: (subTopicId: string) => void;
}

/**
 * Renders a super-topic header + responsive grid of HeatmapTile components.
 */
export function SuperTopicSection({ section, favoriteIds, onToggleFavorite }: SuperTopicSectionProps) {
  if (section.subTopics.length === 0) return null;

  return (
    <div className="mb-6">
      {/* Section header */}
      <h2 className="text-sm font-semibold text-slate-300 mb-3 border-b border-blue-500/10 pb-2">
        {section.name}
      </h2>

      {/* Responsive tile grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
        {section.subTopics.map((tile) => (
          <HeatmapTile
            key={tile.id}
            tile={tile}
            isFavorite={favoriteIds.has(tile.id)}
            onToggleFavorite={onToggleFavorite}
          />
        ))}
      </div>
    </div>
  );
}
