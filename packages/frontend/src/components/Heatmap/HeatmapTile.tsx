import type { SubTopicTile } from '@omnis/shared';
import { computeSaturation, getTileProminence } from './utils/tile-logic';

interface HeatmapTileProps {
  tile: SubTopicTile;
  isFavorite: boolean;
  onToggleFavorite: (subTopicId: string) => void;
}

/**
 * Individual heatmap tile — rectangular card displaying sub-topic info.
 * Background saturation is driven by consensusLevel.
 */
export function HeatmapTile({ tile, isFavorite, onToggleFavorite }: HeatmapTileProps) {
  const saturation = computeSaturation(tile.consensusLevel);
  const prominence = getTileProminence(tile);
  const isZeroActivity = prominence === 'min';

  const bgColor = `hsl(220, ${Math.round(saturation * 100)}%, 25%)`;

  const subtitleText =
    tile.dynamicSubtitle === 'hot_update'
      ? '🔥 עדכון חם'
      : tile.dynamicSubtitle === 'new_consensus'
        ? '✓ קונצנזוס חדש'
        : null;

  return (
    <div
      className={`
        relative rounded-lg p-3 h-[120px] flex flex-col justify-between
        border border-blue-500/10 cursor-pointer
        transition-all duration-200 ease-out
        hover:scale-[1.03] hover:border-blue-400/30
        ${isZeroActivity ? 'opacity-50' : ''}
      `}
      style={{ backgroundColor: bgColor }}
    >
      {/* Top section: name + subtitle */}
      <div className="overflow-hidden">
        <p className="text-[13px] font-medium text-white leading-tight truncate">
          {tile.name}
        </p>
        {subtitleText && (
          <p className="text-[11px] text-slate-300 mt-1 truncate">
            {subtitleText}
          </p>
        )}
      </div>

      {/* Bottom row: stats */}
      <div className="flex items-center justify-between text-[10px] text-slate-400">
        <span>{tile.activeUsers} משתתפים</span>
        <span>{tile.openRooms} חדרים</span>
      </div>
    </div>
  );
}
