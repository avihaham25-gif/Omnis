import { useState, useEffect, useRef, useCallback } from 'react';
import { SummaryReportCard } from '../components/Knowledge/SummaryReportCard';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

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
  assumptions_document_link?: string | null;
}

interface SubTopicGroup {
  id: string;
  name: string;
  reports: ReportSummary[];
}

interface SuperTopicGroup {
  id: string;
  name: string;
  subTopics: SubTopicGroup[];
}

interface HierarchicalResponse {
  superTopics: SuperTopicGroup[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

const PAGE_SIZE = 20;

/**
 * KnowledgeBase Page — browsable archive of discussion summaries.
 *
 * Renders reports in a hierarchical structure:
 * super_topic > sub_topic > report cards
 *
 * PRIVACY: Reports contain ONLY thematic/aggregate data.
 * No session tokens, no individual user identifiers.
 * Participant info = only count + star-level distribution.
 *
 * Accessible to all visitors (no auth required).
 */
export function KnowledgePage() {
  const [superTopics, setSuperTopics] = useState<SuperTopicGroup[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedSuperTopic, setSelectedSuperTopic] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [expandedReport, setExpandedReport] = useState<string | null>(null);
  const [collapsedSuperTopics, setCollapsedSuperTopics] = useState<Set<string>>(new Set());

  // Available super topics for the filter dropdown — hardcoded categories
  const [availableSuperTopics] = useState<{ id: string; name: string }[]>([
    { id: 'מדעי הטבע והחיים', name: 'מדעי הטבע והחיים' },
    { id: 'מתמטיקה ולוגיקה', name: 'מתמטיקה ולוגיקה' },
    { id: 'הנדסה וטכנולוגיה', name: 'הנדסה וטכנולוגיה' },
    { id: 'מדעי הרפואה והבריאות', name: 'מדעי הרפואה והבריאות' },
    { id: 'פסיכולוגיה ומדעי הקוגניציה', name: 'פסיכולוגיה ומדעי הקוגניציה' },
    { id: 'מדעי החברה', name: 'מדעי החברה' },
    { id: 'כלכלה וניהול', name: 'כלכלה וניהול' },
    { id: 'מדעי המדינה וגיאופוליטיקה', name: 'מדעי המדינה וגיאופוליטיקה' },
    { id: 'מדעי הרוח', name: 'מדעי הרוח' },
    { id: 'מדעי הסביבה והקיימות', name: 'מדעי הסביבה והקיימות' },
    { id: 'אומנויות יישומיות ועיצוב', name: 'אומנויות יישומיות ועיצוב' },
  ]);

  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounce search query by 300ms
  const handleSearchChange = useCallback((value: string) => {
    setSearchQuery(value);
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }
    debounceTimer.current = setTimeout(() => {
      setDebouncedQuery(value);
      setPage(1);
    }, 300);
  }, []);

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
  }, []);

  // Fetch reports — uses search endpoint when query is set, otherwise hierarchical listing
  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);

    let url: string;
    if (debouncedQuery.trim()) {
      // Use search endpoint
      const params = new URLSearchParams();
      params.set('query', debouncedQuery.trim());
      if (selectedSuperTopic) params.set('superTopicName', selectedSuperTopic);
      params.set('page', String(page));
      url = `${API_URL}/api/reports/search?${params.toString()}`;
    } else {
      // Use regular hierarchical endpoint
      const params = new URLSearchParams();
      if (selectedSuperTopic) params.set('superTopicName', selectedSuperTopic);
      params.set('page', String(page));
      url = `${API_URL}/api/reports?${params.toString()}`;
    }

    fetch(url)
      .then(r => r.json())
      .then((data: HierarchicalResponse) => {
        if (!cancelled) {
          const topics = (data?.superTopics ?? []).map(st => ({
            ...st,
            subTopics: (st.subTopics ?? []).map(sub => ({
              ...sub,
              reports: sub.reports ?? [],
            })),
          }));
          setSuperTopics(topics);
          setHasMore(data?.hasMore ?? false);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, selectedSuperTopic, debouncedQuery]);

  // Fetch available super topics for filter dropdown on mount
  // (no longer needed — categories are hardcoded above)

  const handleSuperTopicFilter = (superTopicId: string) => {
    setSelectedSuperTopic(superTopicId);
    setPage(1);
  };

  const toggleSuperTopicCollapse = (superTopicId: string) => {
    setCollapsedSuperTopics(prev => {
      const next = new Set(prev);
      if (next.has(superTopicId)) {
        next.delete(superTopicId);
      } else {
        next.add(superTopicId);
      }
      return next;
    });
  };

  // Count total reports across the hierarchical structure
  const totalReportsOnPage = superTopics.reduce(
    (sum, st) => sum + (st.subTopics ?? []).reduce((s, sub) => s + (sub.reports?.length ?? 0), 0),
    0
  );

  // PAGE_SIZE is fixed at 20 to match backend constraint (req 7.2)
  void PAGE_SIZE;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-accent-bright">מאגר הידע</h1>
        <p className="text-sm text-accent-dim">תמציות דיונים קודמים</p>
      </div>

      {/* Search and Filter Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
        {/* Search input */}
        <div className="flex-1">
          <label className="sr-only" htmlFor="search-reports">
            חיפוש דוחות
          </label>
          <input
            id="search-reports"
            type="text"
            placeholder="חיפוש במסקנות ונושאים..."
            value={searchQuery}
            onChange={e => handleSearchChange(e.target.value)}
            className="w-full bg-charcoal-50 text-accent text-sm rounded-lg px-4 py-2
                       border border-charcoal-50/30 focus:border-accent-dim focus:outline-none
                       placeholder:text-accent-dim"
            aria-label="חיפוש דוחות"
          />
        </div>

        {/* Super-topic filter dropdown */}
        <div className="flex items-center gap-2">
          <label className="text-sm text-accent-muted whitespace-nowrap" htmlFor="supertopic-filter">
            סנן לפי נושאים:
          </label>
          <select
            id="supertopic-filter"
            value={selectedSuperTopic}
            onChange={e => handleSuperTopicFilter(e.target.value)}
            className="bg-charcoal-50 text-accent text-sm rounded-lg px-3 py-2
                       border border-charcoal-50/30 focus:border-accent-dim focus:outline-none
                       appearance-none cursor-pointer min-w-[140px]"
            aria-label="סינון לפי נושאים"
          >
            <option value="">הכל</option>
            {availableSuperTopics.map(topic => (
              <option key={topic.id} value={topic.id}>
                {topic.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Loading state */}
      {isLoading && (
        <div className="text-center py-12 text-accent-dim">טוען דוחות...</div>
      )}

      {/* Empty state */}
      {!isLoading && totalReportsOnPage === 0 && (
        <div className="text-center py-12 text-accent-dim">
          לא נמצאו דוחות.
          {(selectedSuperTopic || debouncedQuery) && ' נסה לשנות את הסינון או החיפוש.'}
        </div>
      )}

      {/* Hierarchical content: super_topic > sub_topic > reports */}
      {!isLoading && superTopics.map(superTopic => (
        <section key={superTopic.id} className="space-y-3">
          {/* Super-topic header — collapsible */}
          <div
            className="flex items-center gap-2 cursor-pointer select-none group"
            onClick={() => toggleSuperTopicCollapse(superTopic.id)}
            role="button"
            aria-expanded={!collapsedSuperTopics.has(superTopic.id)}
            aria-label={`נושא-על: ${superTopic.name}`}
          >
            <span className="text-xs text-accent-dim transition-transform duration-200"
              style={{ transform: collapsedSuperTopics.has(superTopic.id) ? 'rotate(-90deg)' : 'rotate(0deg)' }}
            >
              ▼
            </span>
            <h2 className="text-lg font-semibold text-accent-bright group-hover:text-accent transition-colors">
              {superTopic.name}
            </h2>
            <span className="text-xs text-accent-dim">
              ({(superTopic.subTopics ?? []).reduce((s, sub) => s + (sub.reports?.length ?? 0), 0)} דוחות)
            </span>
          </div>

          {/* Sub-topics — shown when super-topic is expanded */}
          {!collapsedSuperTopics.has(superTopic.id) && (
            <div className="space-y-4 pr-4 border-r border-charcoal-50/20">
              {(superTopic.subTopics ?? []).map(subTopic => (
                <div key={subTopic.id} className="space-y-2">
                  {/* Sub-topic header */}
                  <h3 className="text-sm font-medium text-accent-muted flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-accent-dim inline-block" />
                    {subTopic.name}
                    <span className="text-xs text-accent-dim">({(subTopic.reports ?? []).length})</span>
                  </h3>

                  {/* Report cards grid */}
                  <div className="grid gap-3 md:grid-cols-2 pr-3">
                    {(subTopic.reports ?? []).map(report => (
                      <SummaryReportCard
                        key={report.id}
                        report={report}
                        superTopicName={superTopic.name}
                        subTopicName={subTopic.name}
                        isExpanded={expandedReport === report.id}
                        onToggle={() =>
                          setExpandedReport(expandedReport === report.id ? null : report.id)
                        }
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ))}

      {/* Pagination — fixed PAGE_SIZE of 20 */}
      {!isLoading && (totalReportsOnPage > 0 || page > 1) && (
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
      )}
    </div>
  );
}
