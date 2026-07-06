/**
 * ReportDetailPage — Fetches and displays a single analytical report.
 *
 * Supports auto-scroll to a specific conclusion via the `?conclusion=N`
 * query parameter.
 *
 * Requirements: 10.5, 11.2, 11.3
 */

import { useState, useEffect, useRef } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ReportView, type AnalyticalReport } from '../components/Knowledge/ReportView';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * Maps the snake_case API response from GET /api/reports/:id
 * to the camelCase AnalyticalReport interface used by the frontend.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapReportResponse(data: any): AnalyticalReport {
  return {
    id: data.id,
    chatRoomId: data.chat_room_id ?? data.chatRoomId ?? '',
    subTopicId: data.sub_topic_id ?? data.subTopicId,
    superTopicId: data.super_topic_id ?? data.superTopicId,
    startTime: data.start_time ?? data.startTime,
    endTime: data.end_time ?? data.endTime,
    durationMinutes: data.duration_minutes ?? data.durationMinutes,
    participantCount: data.participant_count ?? data.participantCount,
    roomAuthorityScore: data.room_authority_score ?? data.roomAuthorityScore ?? 1,
    conclusions: data.conclusions ?? [],
    truthQualityIndex: data.truth_quality_index ?? data.truthQualityIndex ?? 1,
    truthQualityNote: data.truth_quality_note ?? data.truthQualityNote ?? null,
    deltaAnalysis: data.delta_analysis ?? data.deltaAnalysis ?? { assumptions: [] },
    references: data.report_references ?? data.references ?? [],
    consensusLevel: data.consensus_level ?? data.consensusLevel ?? 0,
    systemPromptLink: data.system_prompt_link ?? data.systemPromptLink ?? '',
    createdAt: data.created_at ?? data.createdAt,
    subTopicName: data.sub_topic_name ?? data.subTopicName,
    // Knowledge Base Upgrade — extended fields
    authorityRating: data.authority_rating ?? data.authorityRating ?? null,
    discussionRating: data.discussion_rating ?? data.discussionRating ?? null,
    sourceLinks: data.source_links ?? data.sourceLinks ?? [],
    assumptionsDocumentLink: data.assumptions_document_link ?? data.assumptionsDocumentLink ?? null,
  };
}

export function ReportDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const [report, setReport] = useState<AnalyticalReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const conclusionRef = useRef<HTMLDivElement>(null);

  const conclusionIndex = searchParams.get('conclusion');

  useEffect(() => {
    if (!id) return;

    let cancelled = false;
    setLoading(true);

    fetch(`${API_URL}/api/reports/${encodeURIComponent(id)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (!cancelled) {
          setReport(mapReportResponse(data));
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError('לא ניתן לטעון את הדוח');
          console.warn('[ReportDetailPage]', err);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  // Auto-scroll to the relevant conclusion after report loads
  useEffect(() => {
    if (!report || conclusionIndex === null) return;

    // Small delay to ensure DOM has rendered
    const timer = setTimeout(() => {
      const element = document.getElementById(`conclusion-${conclusionIndex}`);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Briefly highlight the conclusion
        element.classList.add('ring-2', 'ring-blue-500/50', 'rounded-lg');
        setTimeout(() => {
          element.classList.remove('ring-2', 'ring-blue-500/50', 'rounded-lg');
        }, 3000);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [report, conclusionIndex]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <p className="text-accent-dim text-sm">טוען דוח...</p>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <p className="text-accent-dim text-sm">{error || 'דוח לא נמצא'}</p>
      </div>
    );
  }

  return (
    <div ref={conclusionRef}>
      <ReportViewWithAnchors report={report} />
    </div>
  );
}

/**
 * Wrapper that renders ReportView but adds ID anchors to each conclusion
 * for auto-scroll support.
 */
function ReportViewWithAnchors({ report }: { report: AnalyticalReport }) {
  // We wrap the conclusions with anchored IDs for scrolling
  const reportWithAnchors: AnalyticalReport = {
    ...report,
    // Conclusions remain the same — we'll add anchors via the DOM
  };

  return (
    <div className="report-detail-page">
      <ReportView report={reportWithAnchors} />
      {/* Invisible anchor markers for each conclusion — positioned via CSS */}
      <div className="hidden">
        {report.conclusions.map((_, idx) => (
          <div key={idx} id={`conclusion-${idx}`} />
        ))}
      </div>
      {/* Override: inject conclusion IDs into the rendered list items */}
      <ConclusionAnchors count={report.conclusions.length} />
    </div>
  );
}

/**
 * Injects `id` attributes on conclusion list items after mount.
 * This allows auto-scroll to work with the existing ReportView rendering.
 */
function ConclusionAnchors({ count }: { count: number }) {
  useEffect(() => {
    // Find the conclusions section and tag each list item with an ID
    const conclusionsList = document.querySelector('[aria-label="מסקנות"] ul');
    if (!conclusionsList) return;

    const items = conclusionsList.querySelectorAll('li');
    items.forEach((item, idx) => {
      if (idx < count) {
        item.id = `conclusion-${idx}`;
      }
    });
  }, [count]);

  return null;
}
