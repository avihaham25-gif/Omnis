import { useMemo, useRef, useState, useEffect } from 'react';
import * as d3 from 'd3';
import type { HeatmapTileState, SubTopicTile } from '@omnis/shared';
import { getTileProminence } from './utils/tile-logic';

interface TreemapGridProps {
  data: HeatmapTileState;
  height?: number;
}

interface TreemapNode {
  name: string;
  children?: TreemapNode[];
  tile?: SubTopicTile;
  value?: number;
}

export function TreemapGrid({ data, height = 750 }: TreemapGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);

  useEffect(() => {
    const measure = () => {
      if (containerRef.current) {
        setWidth(containerRef.current.clientWidth);
      }
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const root = useMemo(() => {
    // Build hierarchical data for D3
    const hierarchyData: TreemapNode = {
      name: 'root',
      children: data.superTopics.map(st => ({
        name: st.name,
        children: st.subTopics.map(sub => ({
          name: sub.name,
          tile: sub,
          value: Math.max(sub.activeUsers + sub.openRooms, 1), // min 1 for visibility
        })),
      })),
    };

    const hierarchy = d3.hierarchy(hierarchyData)
      .sum(d => d.value || 0)
      .sort((a, b) => (b.value || 0) - (a.value || 0));

    const treemap = d3.treemap<TreemapNode>()
      .size([width, height])
      .paddingOuter(4)
      .paddingInner(2)
      .paddingTop(22) // space for super-topic label
      .round(true);

    return treemap(hierarchy);
  }, [data, width, height]);

  return (
    <div ref={containerRef} className="w-full" style={{ height: `${height}px` }}>
      <div className="relative w-full h-full">
        {/* Super-topic containers (depth 1) */}
        {root.children?.map(superNode => (
          <div
            key={superNode.data.name}
            className="absolute border border-blue-500/15 rounded-md overflow-hidden"
            style={{
              left: superNode.x0,
              top: superNode.y0,
              width: superNode.x1 - superNode.x0,
              height: superNode.y1 - superNode.y0,
              backgroundColor: 'rgba(15, 22, 41, 0.6)',
            }}
          >
            {/* Super-topic label */}
            <div className="absolute top-0 left-0 right-0 px-2 py-1 text-[10px] font-semibold text-slate-400 truncate bg-[rgba(10,14,26,0.7)] z-10">
              {superNode.data.name}
            </div>

            {/* Sub-topic tiles (depth 2) */}
            {superNode.children?.map(leafNode => {
              const tile = leafNode.data.tile;
              if (!tile) return null;
              const prominence = getTileProminence(tile);
              const isZero = prominence === 'min';
              const tileWidth = leafNode.x1 - leafNode.x0;
              const tileHeight = leafNode.y1 - leafNode.y0;

              // Only render if large enough to be visible
              if (tileWidth < 10 || tileHeight < 10) return null;

              // Color scale: Pure blue-only, consensus-driven
              // 0.0 = near-transparent white (almost invisible)
              // 0.3 = faint white/light blue
              // 0.5 = medium sky blue
              // 0.8 = vivid saturated blue
              // 1.0 = bright electric blue (NOT dark navy)
              const consensus = Math.min(Math.max(tile.consensusLevel, 0), 1);

              let bgColor: string;
              let textColor: string;

              if (consensus < 0.15) {
                // Near-zero: almost transparent white
                bgColor = `rgba(255, 255, 255, ${0.05 + consensus * 0.3})`;
                textColor = 'text-slate-400';
              } else if (consensus < 0.35) {
                // Low: faint white → light blue
                const t = (consensus - 0.15) / 0.2;
                const r = Math.round(255 - t * 120); // 255→135
                const g = Math.round(255 - t * 60);  // 255→195
                const b = 255;
                const a = 0.15 + t * 0.35; // 0.15→0.50
                bgColor = `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
                textColor = 'text-white';
              } else if (consensus < 0.6) {
                // Medium: light blue → sky blue
                const t = (consensus - 0.35) / 0.25;
                const r = Math.round(135 - t * 75);  // 135→60
                const g = Math.round(195 - t * 35);  // 195→160
                const b = 255;
                const a = 0.5 + t * 0.3; // 0.50→0.80
                bgColor = `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
                textColor = 'text-white';
              } else if (consensus < 0.8) {
                // High: vivid blue
                const t = (consensus - 0.6) / 0.2;
                const r = Math.round(60 - t * 25);   // 60→35
                const g = Math.round(160 - t * 30);  // 160→130
                const b = 255;
                const a = 0.8 + t * 0.15; // 0.80→0.95
                bgColor = `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
                textColor = 'text-white';
              } else {
                // Very high: bright electric blue (saturated, luminous, NOT dark)
                const t = (consensus - 0.8) / 0.2;
                const r = Math.round(35 + t * 20);   // 35→55
                const g = Math.round(130 + t * 20);  // 130→150
                const b = 255;
                const a = 0.95 + t * 0.05; // 0.95→1.0
                bgColor = `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
                textColor = 'text-white';
              }

              return (
                <div
                  key={tile.id}
                  className={`absolute rounded-sm flex flex-col justify-between p-1.5 overflow-hidden cursor-pointer transition-all hover:brightness-110 hover:z-20 ${isZero ? 'opacity-40' : ''}`}
                  style={{
                    left: leafNode.x0 - superNode.x0,
                    top: leafNode.y0 - superNode.y0,
                    width: tileWidth,
                    height: tileHeight,
                    backgroundColor: bgColor,
                    border: '1px solid rgba(100, 200, 255, 0.12)',
                  }}
                  title={`${tile.name} — ${tile.activeUsers} משתתפים, ${tile.openRooms} חדרים`}
                >
                  {/* Name + subtitle indicator */}
                  <div className="overflow-hidden">
                    <p className={`text-[11px] font-medium leading-tight truncate ${textColor}`} style={{ textShadow: '0 1px 3px rgba(0,0,0,0.6)' }}>
                      {tileWidth > 60 ? tile.name : tile.name.slice(0, 6) + '…'}
                    </p>
                    {tile.dynamicSubtitle === 'new_consensus' && tileHeight > 35 && (
                      <span title="קונצנזוס חדש" className="inline-flex items-center">
                        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="text-emerald-400">
                          <rect x="3" y="1" width="10" height="14" rx="2" stroke="currentColor" strokeWidth="1.2" fill="none"/>
                          <path d="M6 8l1.5 1.5L10 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                      </span>
                    )}
                    {tile.dynamicSubtitle === 'hot_update' && tileHeight > 35 && (
                      <span title="עדכון חם" className="text-sm">🔥</span>
                    )}
                  </div>

                  {/* Stats — only if tile is large enough */}
                  {tileHeight > 50 && tileWidth > 80 && (
                    <div className="text-[9px] text-white/60 truncate">
                      {tile.activeUsers} · {tile.openRooms}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
