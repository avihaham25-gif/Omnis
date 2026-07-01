import { useState, useEffect } from 'react';
import { SummaryReportCard } from '../components/Knowledge/SummaryReportCard';

interface ParticipantRating {
  alias: number;
  subTopicStars: number;
}

interface ReportSummary {
  id: string;
  sub_topic_id: string;
  super_topic_id: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  participant_count: number;
  participant_ratings: ParticipantRating[];
  conclusions: string[];
  consensus_level: number;
  created_at: string;
}

interface PaginatedResponse {
  reports: ReportSummary[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

const PAGE_SIZE = 20;

/**
 * KnowledgeBase Page — browsable archive of discussion summaries.
 *
 * PRIVACY: Reports contain ONLY thematic/aggregate data.
 * No session tokens, no individual user identifiers.
 * Participant info = only count + star-level distribution.
 *
 * Accessible to all visitors (no auth required).
 */
export function KnowledgePage() {
  const [reports, setReports] = useState<ReportSummary[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedSubTopic, setSelectedSubTopic] = useState<string>('');
  const [expandedReport, setExpandedReport] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);

    const url = selectedSubTopic
      ? `/api/reports?page=${page}&subTopicId=${encodeURIComponent(selectedSubTopic)}`
      : `/api/reports?page=${page}`;

    fetch(url)
      .then(r => r.json())
      .then((data: PaginatedResponse) => {
        if (!cancelled) {
          setReports(data.reports);
          setHasMore(data.hasMore);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, selectedSubTopic]);

  const handleFilterChange = (subTopicId: string) => {
    setSelectedSubTopic(subTopicId);
    setPage(1);
  };

  // PAGE_SIZE is fixed at 20 to match backend constraint (req 7.2)
  void PAGE_SIZE;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-accent-bright">מאגר ידע</h1>
        <p className="text-sm text-accent-dim">תמציות דיונים קודמים</p>
      </div>

      {/* Filter by sub-topic */}
      <div className="flex items-center gap-3">
        <label className="text-sm text-accent-muted" htmlFor="subtopic-filter">
          סנן לפי נושא:
        </label>
        <input
          id="subtopic-filter"
          type="text"
          placeholder="מזהה תת-נושא..."
          value={selectedSubTopic}
          onChange={e => handleFilterChange(e.target.value)}
          className="bg-charcoal-50 text-accent text-sm rounded-lg px-3 py-1.5
                     border border-charcoal-50/30 focus:border-accent-dim focus:outline-none
                     placeholder:text-accent-dim"
        />
      </div>

      {/* Loading state */}
      {isLoading && (
        <div className="text-center py-12 text-accent-dim">טוען דוחות...</div>
      )}

      {/* Empty state */}
      {!isLoading && reports.length === 0 && (
        <div className="text-center py-12 text-accent-dim">
          לא נמצאו דוחות.
          {selectedSubTopic && ' נסה לשנות את הסינון.'}
        </div>
      )}

      {/* Reports grid */}
      <div className="grid gap-4 md:grid-cols-2">
        {reports.map(report => (
          <SummaryReportCard
            key={report.id}
            report={report}
            isExpanded={expandedReport === report.id}
            onToggle={() =>
              setExpandedReport(expandedReport === report.id ? null : report.id)
            }
          />
        ))}
      </div>

      {/* Pagination — fixed PAGE_SIZE of 20 */}
      <div className="flex items-center justify-between pt-4">
        <button
          onClick={() => setPage(p => Math.max(1, p - 1))}
          disabled={page <= 1 || isLoading}
          className="px-4 py-2 text-sm text-accent-muted hover:text-accent disabled:opacity-30 disabled:cursor-not-allowed"
          aria-label="עמוד קודם"
        >
          ← קודם
        </button>

        <span className="text-sm text-accent-dim">עמוד {page}</span>

        <button
          onClick={() => setPage(p => p + 1)}
          disabled={!hasMore || isLoading}
          className="px-4 py-2 text-sm text-accent-muted hover:text-accent disabled:opacity-30 disabled:cursor-not-allowed"
          aria-label="עמוד הבא"
        >
          הבא →
        </button>
      </div>
    </div>
  );
}
