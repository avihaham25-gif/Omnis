import { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import { useHeatmapStore } from '../../stores/heatmap-store';
import { BubbleTooltip } from './BubbleTooltip';
import type { SubTopicBubble } from '@omnis/shared';

const SUPER_TOPIC_COLORS = [
  '#e53e3e', // geopolitics
  '#3182ce', // medicine
  '#38a169', // economics
  '#805ad5', // technology
  '#dd6b20', // society
];

type BubbleNode = SubTopicBubble & {
  superTopicIdx: number;
  // d3 simulation adds these at runtime
  x?: number;
  y?: number;
};

/**
 * HeatmapCanvas — D3.js bubble visualization of discussion activity.
 *
 * Layout: force-directed bubble chart; each super_topic is a cluster.
 * Bubble size    = activity volume (activeUsers + openRooms → `size` field).
 * Bubble opacity = consensus level (bright = agreement, dim = polarized).
 * Pulsing bubbles receive the `pulsing` CSS class for ring animation.
 *
 * Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 10.1, 10.2, 10.3
 */
export function HeatmapCanvas() {
  const svgRef = useRef<SVGSVGElement>(null);
  const {
    heatmapState,
    selectedSuperTopic,
    setSelectedSuperTopic,
    setHoveredSubTopic,
  } = useHeatmapStore();

  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    subTopicId: string;
  } | null>(null);

  // When zoomed into a super-topic show only its sub-topics; otherwise show all.
  const displayedTopics = selectedSuperTopic
    ? (heatmapState?.superTopics.filter(st => st.id === selectedSuperTopic) ?? [])
    : (heatmapState?.superTopics ?? []);

  // ─── D3 rendering ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!svgRef.current || displayedTopics.length === 0) return;

    const svg = d3.select(svgRef.current);
    const width = svgRef.current.clientWidth || 800;
    const height = svgRef.current.clientHeight || 500;

    svg.selectAll('*').remove();

    // Flatten all sub-topics with their super-topic index for colour assignment.
    const allBubbles: BubbleNode[] = [];
    displayedTopics.forEach((st, stIdx) => {
      st.subTopics.forEach(sub => {
        allBubbles.push({ ...sub, superTopicIdx: stIdx });
      });
    });

    if (allBubbles.length === 0) return;

    // ── Task 20.2 — size = activity, saturation/opacity = consensus ──────────
    const maxSize = d3.max(allBubbles, d => d.size) ?? 1;
    const radiusScale = d3
      .scaleSqrt()
      .domain([0, maxSize])
      .range([10, 60]);

    // Force simulation for a natural bubble-cluster layout.
    const simulation = d3
      .forceSimulation<BubbleNode>(allBubbles)
      .force('charge', d3.forceManyBody().strength(5))
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force(
        'collision',
        d3.forceCollide<BubbleNode>().radius(d => radiusScale(d.size) + 5),
      );

    // ── Bubble circles ────────────────────────────────────────────────────────
    const bubbleGroup = svg.append('g').attr('class', 'bubbles');

    const circles = bubbleGroup
      .selectAll<SVGCircleElement, BubbleNode>('circle.bubble')
      .data(allBubbles, d => d.id)
      .join(
        // Enter: new bubbles fade in (task 20.6 — D3 enter transition).
        enter => enter
          .append('circle')
          .attr('class', d => `bubble${d.isPulsing ? ' pulsing' : ''}`)
          .attr('r', 0)
          .attr('opacity', 0)
          .call(e => e
            .transition().duration(400)
            .attr('r', d => radiusScale(d.size))
            .attr('opacity', d => 0.2 + d.saturation * 0.8),
          ),
        // Update: smoothly transition size and saturation (task 20.6).
        update => update
          .attr('class', d => `bubble${d.isPulsing ? ' pulsing' : ''}`)
          .call(u => u
            .transition().duration(600)
            .attr('r', d => radiusScale(d.size))
            .attr('opacity', d => 0.2 + d.saturation * 0.8)
            .attr('stroke', d => (d.isPulsing ? '#e53e3e' : 'transparent'))
            .attr('stroke-width', d => (d.isPulsing ? 2 : 0)),
          ),
        // Exit: bubbles shrink away.
        exit => exit
          .transition().duration(300)
          .attr('r', 0)
          .attr('opacity', 0)
          .remove(),
      )
      .attr('fill', d => SUPER_TOPIC_COLORS[d.superTopicIdx % SUPER_TOPIC_COLORS.length])
      // isPulsing → visible stroke animated by CSS @keyframes bubblePulse.
      .attr('stroke', d => (d.isPulsing ? '#e53e3e' : 'transparent'))
      .attr('stroke-width', d => (d.isPulsing ? 2 : 0))
      .attr('cursor', 'pointer')
      // Click opens tooltip (task 20.4).
      .on('click', function (event: MouseEvent, d: BubbleNode) {
        event.stopPropagation();
        setTooltip({ x: event.clientX, y: event.clientY, subTopicId: d.id });
        setHoveredSubTopic(d.id);
      })
      .on('mouseover', function (_event: MouseEvent, d: BubbleNode) {
        d3.select(this).attr('opacity', Math.min(1, 0.2 + d.saturation * 0.8 + 0.15));
      })
      .on('mouseout', function (_event: MouseEvent, d: BubbleNode) {
        d3.select(this).attr('opacity', 0.2 + d.saturation * 0.8);
      });

    // ── Labels ────────────────────────────────────────────────────────────────
    const labels = bubbleGroup
      .selectAll<SVGTextElement, BubbleNode>('text.bubble-label')
      .data(allBubbles, d => d.id)
      .join('text')
      .attr('class', 'bubble-label')
      .attr('text-anchor', 'middle')
      .attr('dy', '0.35em')
      .attr('font-size', d => Math.max(8, Math.min(12, radiusScale(d.size) / 3)))
      .attr('fill', '#e2e8f0')
      .attr('pointer-events', 'none')
      .text(d => (d.name.length > 8 ? `${d.name.slice(0, 8)}…` : d.name));

    // ── Simulation tick ───────────────────────────────────────────────────────
    simulation.on('tick', () => {
      circles
        .attr('cx', d => d.x ?? 0)
        .attr('cy', d => d.y ?? 0);
      labels
        .attr('x', d => d.x ?? 0)
        .attr('y', d => d.y ?? 0);
    });

    // ── Click outside → close tooltip ─────────────────────────────────────────
    svg.on('click', () => {
      setTooltip(null);
      setHoveredSubTopic(null);
    });

    // ── Cleanup: prevent memory leaks (D3 event listeners + simulation) ──────
    return () => {
      simulation.stop();
      svg.on('click', null);
    };
  // Re-render whenever the displayed topic set or zoom state changes (task 20.6).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayedTopics, selectedSuperTopic]);

  // ─── Task 20.3 — Zoom-in interaction ────────────────────────────────────────
  const handleSuperTopicClick = (id: string) => {
    setSelectedSuperTopic(id);
    setTooltip(null);
  };

  const handleBack = () => {
    setSelectedSuperTopic(null);
    setTooltip(null);
  };

  // ─── Loading / empty state ───────────────────────────────────────────────────
  if (!heatmapState || heatmapState.superTopics.length === 0) {
    return (
      <div className="flex items-center justify-center h-96 text-accent-dim">
        טוען נתוני מפת חום...
      </div>
    );
  }

  return (
    <div className="relative w-full h-[500px]">
      {/* ── Task 20.3 — back button when zoomed in ── */}
      {selectedSuperTopic && (
        <button
          onClick={handleBack}
          className="absolute top-2 right-2 z-10 text-xs text-accent-muted hover:text-accent px-2 py-1 bg-surface rounded"
          aria-label="חזרה לכל הנושאים"
        >
          ← חזרה לכל הנושאים
        </button>
      )}

      {/* ── Task 20.3 — super-topic filter buttons when NOT zoomed in ── */}
      {!selectedSuperTopic && (
        <div className="absolute top-2 right-2 z-10 flex flex-wrap gap-1">
          {heatmapState.superTopics.map(st => (
            <button
              key={st.id}
              onClick={() => handleSuperTopicClick(st.id)}
              className="text-xs px-2 py-1 bg-surface/70 rounded text-accent-muted hover:text-accent transition-colors"
            >
              {st.name}
            </button>
          ))}
        </div>
      )}

      {/* ── D3 SVG canvas ── */}
      <svg
        ref={svgRef}
        className="w-full h-full"
        role="img"
        aria-label="מפת חום דיונים"
      />

      {/* ── Task 20.4 — bubble tooltip ── */}
      {tooltip && (
        <BubbleTooltip
          subTopicId={tooltip.subTopicId}
          x={tooltip.x}
          y={tooltip.y}
          onClose={() => {
            setTooltip(null);
            setHoveredSubTopic(null);
          }}
        />
      )}
    </div>
  );
}
