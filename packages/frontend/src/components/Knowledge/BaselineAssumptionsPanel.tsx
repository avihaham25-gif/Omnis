import { useEffect, useState, type ReactNode } from 'react';
import {
  assumptionsFilenameFromLink,
  resolveAssumptionsFetchUrl,
} from '../../utils/document-links';
import { api } from '../../services/api';

export interface BaselineAssumptionsDocument {
  roomId: string;
  subTopicId: string;
  capturedAt: string;
  assumptions: string[];
}

export interface BaselineAssumptionsPanelProps {
  chatRoomId?: string | null;
  assumptionsDocumentLink?: string | null;
}

const PANEL_WRAPPER_CLASS = 'max-w-3xl mx-auto w-full';
const CARD_CLASS = 'card p-4 md:p-5 transition-all duration-200';
const DEBUG_PREFIX = '[BaselineAssumptionsPanel]';

function formatCapturedDate(capturedAt: string): string | null {
  if (!capturedAt) return null;
  const date = new Date(capturedAt);
  if (Number.isNaN(date.getTime()) || date.getTime() === 0) return null;
  return date.toLocaleDateString('he-IL', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isBaselineAssumptionsDocument(value: unknown): value is BaselineAssumptionsDocument {
  if (!value || typeof value !== 'object') return false;
  const doc = value as Record<string, unknown>;
  return (
    typeof doc.roomId === 'string' &&
    typeof doc.subTopicId === 'string' &&
    typeof doc.capturedAt === 'string' &&
    Array.isArray(doc.assumptions) &&
    doc.assumptions.every((item) => typeof item === 'string')
  );
}

function BaselineAssumptionsCard({
  children,
  capturedDate,
  assumptionCount,
}: {
  children: ReactNode;
  capturedDate: string | null;
  assumptionCount: number;
}) {
  return (
    <article className={CARD_CLASS} role="article" aria-label="הנחות יסוד לדיון">
      <div className="mb-4 pb-3 border-b border-charcoal-50/20">
        <h2 className="text-lg font-semibold text-accent-bright mb-1">
          נקודות מוצא לדיון
        </h2>
        {capturedDate && (
          <p className="text-xs text-accent-dim">נלכדו ביצירת החדר • {capturedDate}</p>
        )}
        <p className="text-[10px] text-accent-dim/70 mt-1">
          {assumptionCount > 0
            ? `${assumptionCount} הנחות יסוד`
            : 'אין הנחות יסוד שמורות'}
        </p>
      </div>

      {children}

      <p className="text-[10px] text-accent-dim text-center mt-4 pt-3 border-t border-charcoal-50/20">
        מקור: קלט המשתמש בזמן יצירת החדר — ללא עריכה או יצירה אוטומטית
      </p>
    </article>
  );
}

function AssumptionsList({ assumptions }: { assumptions: string[] }) {
  return (
    <ul className="space-y-1.5" role="list">
      {assumptions.map((assumption, idx) => (
        <li key={idx} className="flex gap-2 text-sm text-accent-muted leading-relaxed">
          <span className="text-accent-dim shrink-0">{idx + 1}.</span>
          <span>{assumption}</span>
        </li>
      ))}
    </ul>
  );
}

function EmptyAssumptionsPlaceholder() {
  return (
    <div
      className="rounded-lg bg-charcoal-50/40 border border-charcoal-50/20 px-4 py-8 text-center space-y-2"
      role="status"
    >
      <p className="text-sm font-medium text-accent-muted">אין הנחות יסוד לדוח זה</p>
      <p className="text-xs text-accent-dim">
        לא נשמרו נקודות מוצא בזמן יצירת החדר, או שהמסמך המקורי אינו זמין.
      </p>
    </div>
  );
}

function BaselineAssumptionsSkeleton() {
  return (
    <section
      className={PANEL_WRAPPER_CLASS}
      aria-label="טוען הנחות יסוד"
      role="tabpanel"
    >
      <div className={`${CARD_CLASS} animate-pulse space-y-4`}>
        <div className="space-y-2 pb-3 border-b border-charcoal-50/20">
          <div className="h-5 bg-charcoal-50 rounded w-2/5" />
          <div className="h-3 bg-charcoal-50 rounded w-1/3" />
        </div>
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex gap-2">
            <div className="h-3 w-4 bg-charcoal-50 rounded shrink-0" />
            <div className="flex-1 h-3 bg-charcoal-50 rounded" />
          </div>
        ))}
        <p className="text-xs text-accent-dim text-center pt-2">טוען הנחות יסוד...</p>
      </div>
    </section>
  );
}

export function BaselineAssumptionsPanel({
  chatRoomId,
  assumptionsDocumentLink,
}: BaselineAssumptionsPanelProps) {
  const [status, setStatus] = useState<'loading' | 'error' | 'success'>('loading');
  const [document, setDocument] = useState<BaselineAssumptionsDocument | null>(null);

  useEffect(() => {
    const abortController = new AbortController();
    let requestGeneration = 0;

    console.debug(`${DEBUG_PREFIX} effect start`, {
      chatRoomId,
      assumptionsDocumentLink,
    });

    if (!chatRoomId && !assumptionsDocumentLink) {
      console.error(`${DEBUG_PREFIX} missing chatRoomId and assumptionsDocumentLink`);
      setStatus('error');
      setDocument(null);
      return () => {
        abortController.abort();
      };
    }

    setStatus('loading');
    setDocument(null);

    async function loadAssumptions() {
      const generation = ++requestGeneration;

      let baselineAssumptionsId: string | null = null;

      if (chatRoomId && /^[0-9a-f-]{36}$/i.test(chatRoomId)) {
        baselineAssumptionsId = `${chatRoomId}.json`;
        console.debug(`${DEBUG_PREFIX} resolved filename from chatRoomId`, {
          baselineAssumptionsId,
        });
      }

      if (!baselineAssumptionsId) {
        baselineAssumptionsId = assumptionsFilenameFromLink(assumptionsDocumentLink);
        console.debug(`${DEBUG_PREFIX} resolved filename from document link`, {
          baselineAssumptionsId,
          assumptionsDocumentLink,
        });
      }

      if (!baselineAssumptionsId && chatRoomId) {
        console.debug(`${DEBUG_PREFIX} fetching room state for baselineAssumptionsId`);
        try {
          const roomState = (await api.getRoomState(chatRoomId)) as {
            baselineAssumptionsId?: string | null;
          };
          baselineAssumptionsId = roomState.baselineAssumptionsId ?? null;
          console.debug(`${DEBUG_PREFIX} room state resolved`, { baselineAssumptionsId });
        } catch (roomErr) {
          console.warn(`${DEBUG_PREFIX} getRoomState failed`, roomErr);
        }
      }

      const url = resolveAssumptionsFetchUrl(
        baselineAssumptionsId,
        chatRoomId,
        assumptionsDocumentLink
      );

      console.debug(`${DEBUG_PREFIX} resolved fetch URL`, { url });

      if (!url) {
        console.error(`${DEBUG_PREFIX} no fetch URL could be resolved`);
        if (!abortController.signal.aborted && generation === requestGeneration) {
          setStatus('error');
        }
        return;
      }

      try {
        const res = await fetch(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: abortController.signal,
        });

        const contentType = res.headers.get('content-type') ?? '';
        const responseHeaders = Object.fromEntries(res.headers.entries());

        console.debug(`${DEBUG_PREFIX} response received`, {
          url,
          status: res.status,
          contentType,
          responseHeaders,
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status} for ${url}`);
        }

        if (!contentType.toLowerCase().includes('application/json')) {
          throw new Error(
            `Expected application/json but received "${contentType || 'unknown'}" for ${url}`
          );
        }

        let parsed: unknown;
        try {
          parsed = await res.json();
        } catch (parseErr) {
          throw new Error(
            `Malformed JSON response for ${url}: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`
          );
        }

        console.debug(`${DEBUG_PREFIX} parsed JSON`, parsed);

        if (abortController.signal.aborted || generation !== requestGeneration) {
          console.debug(`${DEBUG_PREFIX} stale response ignored`, { generation, requestGeneration });
          return;
        }

        if (!isBaselineAssumptionsDocument(parsed)) {
          console.error(`${DEBUG_PREFIX} invalid document schema`, parsed);
          setStatus('error');
          setDocument(null);
          return;
        }

        setDocument(parsed);
        setStatus('success');
        console.debug(`${DEBUG_PREFIX} load success`, {
          assumptionCount: parsed.assumptions.length,
        });
      } catch (err) {
        if (abortController.signal.aborted) {
          console.debug(`${DEBUG_PREFIX} fetch aborted`);
          return;
        }
        console.error(`${DEBUG_PREFIX} fetch failed`, {
          url,
          error: err instanceof Error ? err.message : err,
        });
        if (generation === requestGeneration) {
          setStatus('error');
          setDocument(null);
        }
      }
    }

    void loadAssumptions();

    return () => {
      console.debug(`${DEBUG_PREFIX} effect cleanup — aborting in-flight fetch`);
      abortController.abort();
    };
  }, [chatRoomId, assumptionsDocumentLink]);

  if (status === 'loading') return <BaselineAssumptionsSkeleton />;
  if (status === 'error' || !document) {
    return (
      <section className={PANEL_WRAPPER_CLASS} aria-label="הנחות יסוד" role="tabpanel">
        <article className={CARD_CLASS}>
          <div className="mb-3 pb-3 border-b border-charcoal-50/20">
            <h2 className="text-lg font-semibold text-accent-bright">נקודות מוצא לדיון</h2>
          </div>
          <div className="rounded-lg bg-charcoal-50/40 border border-charcoal-50/20 px-4 py-8 text-center">
            <p className="text-sm text-accent-dim">לא ניתן לטעון את מסמך הנחות היסוד.</p>
          </div>
        </article>
      </section>
    );
  }

  return (
    <section className={PANEL_WRAPPER_CLASS} aria-label="הנחות יסוד" role="tabpanel">
      <BaselineAssumptionsCard
        capturedDate={formatCapturedDate(document.capturedAt)}
        assumptionCount={document.assumptions.length}
      >
        {document.assumptions.length > 0 ? (
          <AssumptionsList assumptions={document.assumptions} />
        ) : (
          <EmptyAssumptionsPlaceholder />
        )}
      </BaselineAssumptionsCard>
    </section>
  );
}
