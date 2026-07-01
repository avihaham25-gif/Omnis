interface ParticipantRating {
  alias: number;
  subTopicStars: number;
}

interface ReportSummary {
  id: string;
  sub_topic_id: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  participant_count: number;
  participant_ratings: ParticipantRating[];
  conclusions: string[];
  consensus_level: number;
}

interface SummaryReportCardProps {
  report: ReportSummary;
  isExpanded: boolean;
  onToggle: () => void;
}

/**
 * SummaryReportCard — dark mode card showing one discussion summary.
 *
 * DRILL-DOWN DESIGN:
 * Shows thematic data only: sub-topic, duration, participant count,
 * aggregate star distribution, and conclusions.
 *
 * PRIVACY:
 * - Shows participant COUNT, never identities
 * - Shows star-level DISTRIBUTION (how many had N stars), not who
 * - No session tokens or alias-to-identity mappings shown
 * - Conclusions are thematic (from AI Mediator processing)
 */
export function SummaryReportCard({ report, isExpanded, onToggle }: SummaryReportCardProps) {
  const startDate = new Date(report.start_time).toLocaleDateString('he-IL');
  const consensusPercent = Math.round(report.consensus_level * 100);

  // Star distribution: count participants by star level (aggregate only — no aliases exposed)
  const starDistribution = [1, 2, 3, 4, 5]
    .map(stars => ({
      stars,
      count: report.participant_ratings.filter(
        r => Math.round(r.subTopicStars) === stars,
      ).length,
    }))
    .filter(d => d.count > 0);

  return (
    <article className="card p-4 transition-all duration-200" role="article">
      {/* Header — click to expand/collapse */}
      <div
        className="flex items-start justify-between cursor-pointer"
        onClick={onToggle}
        role="button"
        aria-expanded={isExpanded}
        aria-label={`דוח מתאריך ${startDate}`}
      >
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs px-2 py-0.5 bg-surface-light rounded text-accent-muted">
              {startDate}
            </span>
            <span className="text-xs text-accent-dim">{report.duration_minutes} דק׳</span>
          </div>
          <p className="text-sm font-medium text-accent">
            {report.participant_count} משתתפים
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Consensus indicator */}
          <div className="flex flex-col items-end">
            <span className="text-xs text-accent-dim">הסכמה</span>
            <span
              className={`text-sm font-semibold ${
                consensusPercent >= 70
                  ? 'text-consensus-high'
                  : consensusPercent >= 40
                  ? 'text-accent'
                  : 'text-consensus-low'
              }`}
            >
              {consensusPercent}%
            </span>
          </div>
          <span className="text-accent-dim text-xs">{isExpanded ? '▲' : '▼'}</span>
        </div>
      </div>

      {/* Expanded content */}
      {isExpanded && (
        <div className="mt-4 space-y-4">
          {/* Star distribution (aggregate only — no aliases exposed) */}
          {starDistribution.length > 0 && (
            <div>
              <p className="text-xs text-accent-dim mb-2">רמת משתתפים:</p>
              <div className="flex gap-3 flex-wrap">
                {starDistribution.map(({ stars, count }) => (
                  <div key={stars} className="text-xs text-accent-muted">
                    {'⭐'.repeat(stars)} × {count}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Conclusions */}
          {report.conclusions.length > 0 && (
            <div>
              <p className="text-xs text-accent-dim mb-2">מסקנות:</p>
              <ul className="space-y-1.5">
                {report.conclusions.map((conclusion, idx) => (
                  <li key={idx} className="flex gap-2 text-sm text-accent-muted">
                    <span className="text-accent-dim">{idx + 1}.</span>
                    <span>{conclusion}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
