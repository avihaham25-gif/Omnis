const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const SAFE_ASSUMPTIONS_FILENAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/i;

export function isExternalUrl(link: string): boolean {
  return /^https?:\/\//i.test(link);
}

/** Resolves a server-relative document path (e.g. /data/assumptions/uuid.json) to the backend URL. */
export function resolveDocumentLink(link: string): string {
  if (isExternalUrl(link)) return link;
  const path = link.startsWith('/') ? link : `/${link}`;
  return `${API_BASE}${path}`;
}

/** Extract "{uuid}.json" from /data/assumptions/{uuid}.json (report fallback when room is closed) */
export function assumptionsFilenameFromLink(link: string | null | undefined): string | null {
  if (!link) return null;
  const match = link.match(/\/([0-9a-f-]{36}\.json)$/i);
  return match ? match[1] : null;
}

function resolveAssumptionsFilename(
  baselineAssumptionsId: string | null | undefined,
  fallbackRoomId?: string | null,
  documentLink?: string | null
): string | null {
  let filename =
    baselineAssumptionsId && SAFE_ASSUMPTIONS_FILENAME.test(baselineAssumptionsId)
      ? baselineAssumptionsId
      : assumptionsFilenameFromLink(documentLink);

  if ((!filename || !SAFE_ASSUMPTIONS_FILENAME.test(filename)) && fallbackRoomId) {
    const fromRoom = `${fallbackRoomId}.json`;
    if (SAFE_ASSUMPTIONS_FILENAME.test(fromRoom)) {
      filename = fromRoom;
    }
  }

  if (!filename || !SAFE_ASSUMPTIONS_FILENAME.test(filename)) {
    return null;
  }

  return filename;
}

/**
 * Same-origin URL for fetch() — routes through the Vite dev proxy or nginx in production.
 * Never uses window navigation; avoids cross-origin CORS / ORB issues.
 */
export function resolveAssumptionsFetchUrl(
  baselineAssumptionsId: string | null | undefined,
  fallbackRoomId?: string | null,
  documentLink?: string | null
): string | null {
  if (documentLink && isExternalUrl(documentLink)) {
    try {
      const url = new URL(documentLink);
      if (fallbackRoomId && /^[0-9a-f-]{36}$/i.test(fallbackRoomId)) {
        url.searchParams.set('roomId', fallbackRoomId);
      }
      return url.toString();
    } catch {
      // fall through to path-based resolution
    }
  }

  const filename = resolveAssumptionsFilename(
    baselineAssumptionsId,
    fallbackRoomId,
    documentLink
  );
  if (!filename) return null;

  const base = `/data/assumptions/${filename}`;
  if (fallbackRoomId && /^[0-9a-f-]{36}$/i.test(fallbackRoomId)) {
    return `${base}?roomId=${encodeURIComponent(fallbackRoomId)}`;
  }
  return base;
}

/**
 * Absolute URL for user-facing links that intentionally open the JSON document in a new tab.
 * Do not use this for fetch() inside React components.
 */
export function resolveAssumptionsDocumentUrl(
  baselineAssumptionsId: string | null | undefined,
  fallbackRoomId?: string | null,
  documentLink?: string | null
): string | null {
  const fetchPath = resolveAssumptionsFetchUrl(
    baselineAssumptionsId,
    fallbackRoomId,
    documentLink
  );
  if (!fetchPath) return null;
  if (isExternalUrl(fetchPath)) return fetchPath;
  return resolveDocumentLink(fetchPath);
}
