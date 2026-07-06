/**
 * ReportView — Full analytical report display component.
 *
 * Tabbed layout:
 * - דוח אנליטי (Analytical Report): metadata, conclusions, delta, references
 * - הנחות יסוד (Baseline Assumptions): user-captured starting points from room creation
 *
 * Styled with Dark Mode theme matching the Omnis design system.
 * Content is in Hebrew with RTL support.
 *
 * Requirements: 9.1, 9.6
 */

import { useState } from 'react';
import { AuthorityScoreBar } from './AuthorityScoreBar';
import { TruthQualityBadge } from './TruthQualityBadge';
import { BaselineAssumptionsPanel } from './BaselineAssumptionsPanel';

// ─── Types (mirroring backend AnalyticalReport interface) ───

export interface DeltaAnalysis {
  assumptions: AssumptionDelta[];
}

export interface AssumptionDelta {
  assumption: string;
  category: 'challenged' | 'updated' | 'validated';
  explanation: string | null;
}

export interface ReportReference {
  reportId: string;
  title: string;
  link: string;
}

export interface AnalyticalReport {
  id: string;
  chatRoomId: string;
  subTopicId: string;
  superTopicId: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  participantCount: number;
  roomAuthorityScore: number; // 1-100
  conclusions: string[]; // exactly 5
  truthQualityIndex: number; // 1-10
  truthQualityNote: string | null;
  deltaAnalysis: DeltaAnalysis;
  references: ReportReference[];
  consensusLevel: number;
  systemPromptLink: string;
  createdAt: string;
  subTopicName?: string;

  // Knowledge Base Upgrade — extended fields
  authorityRating?: number | null;    // 1-10
  discussionRating?: number | null;   // 1-10
  sourceLinks?: string[];             // validated URLs
  assumptionsDocumentLink?: string | null;
}

// ─── Color Helpers ───

/**
 * Returns the Tailwind color class for a Room Authority Score.
 * Green for ≥70, orange for 40-69, red for 1-39.
 */
export function getAuthorityScoreColor(score: number): string {
  if (score >= 70) return 'text-consensus-high';
  if (score >= 40) return 'text-consensus-medium';
  return 'text-consensus-low';
}

/**
 * Returns the Tailwind background color class for a Room Authority Score bar.
 */
export function getAuthorityBarColor(score: number): string {
  if (score >= 70) return 'bg-consensus-high';
  if (score >= 40) return 'bg-consensus-medium';
  return 'bg-consensus-low';
}

/**
 * Returns the tag color classes for a delta analysis category.
 * Green for 'validated', orange for 'updated', red for 'challenged'.
 */
export function getDeltaCategoryColor(category: AssumptionDelta['category']): string {
  switch (category) {
    case 'validated':
      return 'bg-consensus-high/20 text-consensus-high';
    case 'updated':
      return 'bg-consensus-medium/20 text-consensus-medium';
    case 'challenged':
      return 'bg-consensus-low/20 text-consensus-low';
  }
}

/**
 * Returns the Hebrew label for a delta analysis category.
 */
function getDeltaCategoryLabel(category: AssumptionDelta['category']): string {
  switch (category) {
    case 'validated':
      return 'אומתה';
    case 'updated':
      return 'עודכנה';
    case 'challenged':
      return 'אותגרה';
  }
}

// ─── Rating Helpers (1-10 scale) ───

/**
 * Returns color classes for a 1-10 rating score.
 * High (8-10): green, Medium (4-7): orange, Low (1-3): red.
 */
export function getRatingColor(score: number): {
  bar: string;
  text: string;
} {
  if (score >= 8) return { bar: 'bg-consensus-high', text: 'text-consensus-high' };
  if (score >= 4) return { bar: 'bg-consensus-medium', text: 'text-consensus-medium' };
  return { bar: 'bg-consensus-low', text: 'text-consensus-low' };
}

// ─── Sub-section Components ───

interface ReportViewProps {
  report: AnalyticalReport;
}

type ReportTab = 'analytical' | 'baseline';

/**
 * ReportView — main container component for a full analytical report.
 * Renders tabbed sections with Dark Mode styling.
 */
export function ReportView({ report }: ReportViewProps) {
  const [activeTab, setActiveTab] = useState<ReportTab>('analytical');

  const startDate = new Date(report.startTime).toLocaleDateString('he-IL', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const endDate = new Date(report.endTime).toLocaleTimeString('he-IL', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-navy-900 text-gray-100 p-4 md:p-8 space-y-6"
    >
      {/* Report Title Area */}
      <header className="text-center space-y-2">
        <h1 className="text-2xl md:text-3xl font-bold text-accent-bright">
          {report.subTopicName || 'דוח אנליטי'}
        </h1>
        <p className="text-sm text-accent-dim">
          {startDate} • {report.durationMinutes} דקות
        </p>
      </header>

      {/* Tab navigation */}
      <nav
        className="flex justify-center gap-2"
        role="tablist"
        aria-label="תצוגת דוח"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'analytical'}
          className={`tab-btn ${activeTab === 'analytical' ? 'active' : ''}`}
          onClick={() => setActiveTab('analytical')}
        >
          דוח אנליטי
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'baseline'}
          className={`tab-btn ${activeTab === 'baseline' ? 'active' : ''}`}
          onClick={() => setActiveTab('baseline')}
          disabled={!report.chatRoomId && !report.assumptionsDocumentLink}
        >
          הנחות יסוד
        </button>
      </nav>

      <div className="max-w-3xl mx-auto w-full space-y-6">
        {activeTab === 'analytical' ? (
          <AnalyticalReportContent report={report} endDate={endDate} />
        ) : (
          <BaselineAssumptionsPanel
            key={`${report.id}-${report.chatRoomId ?? ''}-${report.assumptionsDocumentLink ?? ''}`}
            chatRoomId={report.chatRoomId || null}
            assumptionsDocumentLink={report.assumptionsDocumentLink ?? null}
          />
        )}
      </div>
    </div>
  );
}

function AnalyticalReportContent({
  report,
  endDate,
}: {
  report: AnalyticalReport;
  endDate: string;
}) {
  return (
    <>
      {/* Section 1: Metadata */}
      <section
        className="bg-gray-800 rounded-xl p-5 md:p-6 shadow-card space-y-4"
        aria-label="מטא-דאטה טכנית"
      >
        <h2 className="text-lg font-semibold text-accent-bright border-b border-charcoal-50/20 pb-2">
          מטא-דאטה טכנית
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <MetadataItem label="משתתפים" value={String(report.participantCount)} />
          <MetadataItem label="משך הדיון" value={`${report.durationMinutes} דק׳`} />
          <MetadataItem label="שעת סיום" value={endDate} />
          <MetadataItem label="קונצנזוס" value={`${report.consensusLevel}%`} />
        </div>

        {/* Room Authority Score — visual progress bar with color coding */}
        <div className="pt-3 border-t border-charcoal-50/20">
          <AuthorityScoreBar score={report.roomAuthorityScore} />
        </div>

        {/* Truth Quality Index — Requirements: 9.3 */}
        <div className="pt-3 border-t border-charcoal-50/20">
          <TruthQualityBadge
            score={report.truthQualityIndex}
            note={report.truthQualityNote}
          />
        </div>
      </section>

      {/* Section 1b: Authority & Discussion Ratings */}
      {(report.authorityRating != null || report.discussionRating != null) && (
        <section
          className="bg-gray-800 rounded-xl p-5 md:p-6 shadow-card space-y-4"
          aria-label="דירוגים"
        >
          <h2 className="text-lg font-semibold text-accent-bright border-b border-charcoal-50/20 pb-2">
            דירוגים
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {report.authorityRating != null && (
              <RatingBar label="דירוג סמכות" score={report.authorityRating} />
            )}
            {report.discussionRating != null && (
              <RatingBar label="דירוג דיון" score={report.discussionRating} />
            )}
          </div>
        </section>
      )}

      {/* Section 2: Conclusions */}
      <section
        className="bg-gray-800 rounded-xl p-5 md:p-6 shadow-card space-y-4"
        aria-label="מסקנות"
      >
        <h2 className="text-lg font-semibold text-accent-bright border-b border-charcoal-50/20 pb-2">
          מסקנות עיקריות
        </h2>
        <ul className="space-y-4" role="list">
          {report.conclusions.map((conclusion, idx) => (
            <li key={idx} className="flex gap-3 items-start">
              <span className="shrink-0 w-6 h-6 rounded-full bg-surface-light flex items-center justify-center text-xs font-bold text-accent-bright">
                {idx + 1}
              </span>
              <p className="text-sm md:text-base font-bold text-accent leading-relaxed">
                {conclusion}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {/* Section 3: Delta Analysis */}
      <section
        className="bg-gray-800 rounded-xl p-5 md:p-6 shadow-card space-y-4"
        aria-label="ניתוח דלתא"
      >
        <h2 className="text-lg font-semibold text-accent-bright border-b border-charcoal-50/20 pb-2">
          ניתוח דלתא — סטייה מהנחות היסוד
        </h2>
        {report.deltaAnalysis.assumptions.length === 0 ? (
          <p className="text-sm text-accent-dim">אין הנחות יסוד לניתוח.</p>
        ) : (
          <div className="space-y-3">
            {report.deltaAnalysis.assumptions.map((delta, idx) => (
              <div
                key={idx}
                className="bg-surface rounded-lg p-4 space-y-2"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${getDeltaCategoryColor(delta.category)}`}
                  >
                    {getDeltaCategoryLabel(delta.category)}
                  </span>
                  <p className="text-sm font-medium text-accent">{delta.assumption}</p>
                </div>
                {delta.explanation && (
                  <p className="text-xs text-accent-muted leading-relaxed pr-4">
                    {delta.explanation}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
        {report.systemPromptLink && (
          <a
            href={report.systemPromptLink}
            className="inline-block text-xs text-accent-dim hover:text-accent-muted underline mt-2"
          >
            צפייה במסמך הנחות היסוד המקורי
          </a>
        )}
      </section>

      {/* Section 4: References */}
      <section
        className="bg-gray-800 rounded-xl p-5 md:p-6 shadow-card space-y-4"
        aria-label="הפניות"
      >
        <h2 className="text-lg font-semibold text-accent-bright border-b border-charcoal-50/20 pb-2">
          הפניות למאגר הידע
        </h2>
        {report.references.length === 0 ? (
          <p className="text-sm text-accent-dim">
            אין הפניות זמינות — זהו הדיון הראשון בנושא זה.
          </p>
        ) : (
          <ul className="space-y-2">
            {report.references.map((ref) => (
              <li key={ref.reportId}>
                <a
                  href={ref.link}
                  className="flex items-center gap-2 text-sm text-accent-muted hover:text-accent transition-colors group"
                >
                  <span className="text-accent-dim group-hover:text-accent">📄</span>
                  <span className="underline decoration-charcoal-50/40 group-hover:decoration-accent-muted">
                    {ref.title}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Section 5: Source Links (external) */}
      {report.sourceLinks && report.sourceLinks.length > 0 && (
        <section
          className="bg-gray-800 rounded-xl p-5 md:p-6 shadow-card space-y-4"
          aria-label="מקורות חיצוניים"
        >
          <h2 className="text-lg font-semibold text-accent-bright border-b border-charcoal-50/20 pb-2">
            מקורות חיצוניים
          </h2>
          <ul className="space-y-2">
            {report.sourceLinks.map((url, idx) => (
              <li key={idx}>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-sm text-accent-muted hover:text-accent transition-colors group"
                >
                  <span className="text-accent-dim group-hover:text-accent">🔗</span>
                  <span className="underline decoration-charcoal-50/40 group-hover:decoration-accent-muted break-all">
                    {url}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

// ─── Helper Components ───

function MetadataItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="text-center">
      <p className="text-xs text-accent-dim">{label}</p>
      <p className="text-base font-semibold text-accent-bright">{value}</p>
    </div>
  );
}

/**
 * RatingBar — displays a 1-10 rating as a filled progress bar with label.
 * Color coding: green (8-10), orange (4-7), red (1-3).
 */
function RatingBar({ label, score }: { label: string; score: number }) {
  const clamped = Math.max(1, Math.min(10, Math.round(score)));
  const { bar, text } = getRatingColor(clamped);
  const widthPercent = (clamped / 10) * 100;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-sm text-accent-muted">{label}</span>
        <span className={`text-lg font-bold ${text}`}>
          {clamped}
          <span className="text-xs text-accent-dim font-normal mr-1">/10</span>
        </span>
      </div>
      <div
        className="w-full h-3 rounded-full bg-charcoal-50 overflow-hidden"
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={1}
        aria-valuemax={10}
        aria-label={`${label}: ${clamped} מתוך 10`}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${bar}`}
          style={{ width: `${widthPercent}%` }}
        />
      </div>
    </div>
  );
}