import type { HeatmapTileState } from '@omnis/shared';
import { SuperTopicSection } from './SuperTopicSection';

interface TileGridProps {
  data: HeatmapTileState;
  favoriteIds: Set<string>;
  onToggleFavorite: (subTopicId: string) => void;
}

/**
 * Renders the full tile grid — a list of SuperTopicSection components.
 * Each section manages its own sub-grid of tiles.
 */
export function TileGrid({ data, favoriteIds, onToggleFavorite }: TileGridProps) {
  return (
    <div className="space-y-2">
      {data.superTopics.map((section) => (
        <SuperTopicSection
          key={section.id}
          section={section}
          favoriteIds={favoriteIds}
          onToggleFavorite={onToggleFavorite}
        />
      ))}
    </div>
  );
}
