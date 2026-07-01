import { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';

interface ConsensusStats {
  agreement_percentage: number;
  total_reports: number;
  position_distribution: Record<string, number>;
}

interface ConsensusPieChartProps {
  subTopicId: string;
}

/**
 * ConsensusPieChart — D3 donut chart showing consensus statistics.
 *
 * Displays aggregate agreement vs disagreement percentages for a sub-topic.
 * PRIVACY: Only shows aggregate percentages, never individual contributions.
 */
export function ConsensusPieChart({ subTopicId }: ConsensusPieChartProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [stats, setStats] = useState<ConsensusStats | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/consensus/${encodeURIComponent(subTopicId)}`)
      .then(r => r.json())
      .then((data: ConsensusStats) => {
        if (!cancelled) setStats(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [subTopicId]);

  useEffect(() => {
    if (!svgRef.current || !stats) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    try {
      const size = 120;
      const radius = size / 2;
      const innerRadius = radius * 0.6;

      const agreePct = stats.agreement_percentage;
      const disagreePct = 100 - agreePct;

      type Slice = { label: string; value: number; color: string };

      const data: Slice[] = [
        { label: 'הסכמה', value: agreePct, color: '#38a169' },
        { label: 'מחלוקת', value: disagreePct, color: '#e53e3e' },
      ];

      const pie = d3.pie<Slice>().value(d => d.value).sort(null);
      const arc = d3
        .arc<d3.PieArcDatum<Slice>>()
        .innerRadius(innerRadius)
        .outerRadius(radius - 2);

      const g = svg
        .attr('width', size)
        .attr('height', size)
        .append('g')
        .attr('transform', `translate(${radius},${radius})`);

      g.selectAll('path')
        .data(pie(data))
        .join('path')
        .attr('d', arc)
        .attr('fill', d => d.data.color)
        .attr('opacity', 0.8);

      // Center text: agreement percentage
      g.append('text')
        .attr('text-anchor', 'middle')
        .attr('dy', '0.35em')
        .attr('fill', '#e2e8f0')
        .attr('font-size', '14px')
        .attr('font-weight', '600')
        .text(`${Math.round(agreePct)}%`);
    } catch {
      // D3 rendering is a progressive enhancement; swallow errors in test/SSR
    }

    return () => {
      svg.selectAll('*').remove();
    };
  }, [stats]);

  if (!stats) {
    return (
      <div
        className="w-[120px] h-[120px] bg-surface/30 rounded-full animate-pulse"
        aria-label="טוען נתוני קונצנזוס"
        role="img"
      />
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <svg
        ref={svgRef}
        role="img"
        aria-label={`קונצנזוס: ${Math.round(stats.agreement_percentage)}%`}
      />
      <p className="text-xs text-accent-dim">{stats.total_reports} דוחות</p>
    </div>
  );
}
