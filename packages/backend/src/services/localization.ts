/**
 * Localization Service — Accept-Language header parsing and language detection.
 *
 * Parses the Accept-Language HTTP header per RFC 7231, normalizes to primary subtag,
 * and returns the best supported language. Falls back to Hebrew ("he") when the header
 * is missing, empty, malformed, or contains no supported languages.
 */

export type SupportedLanguage = 'he' | 'en' | 'ar' | 'ru' | 'fr' | 'es' | 'de';

const SUPPORTED_LANGUAGES: readonly SupportedLanguage[] = ['he', 'en', 'ar', 'ru', 'fr', 'es', 'de'];

const DEFAULT_LANGUAGE: SupportedLanguage = 'he';

interface ParsedLanguageEntry {
  code: string;      // primary subtag only (e.g. "en")
  quality: number;   // q-value 0-1, default 1.0
  index: number;     // original position for stable tie-breaking
}

/**
 * Parses an Accept-Language header and returns the best supported language code.
 * Falls back to "he" if header is missing, invalid, or contains no supported languages.
 *
 * Algorithm:
 * 1. If header is missing/empty → return "he"
 * 2. Split by comma, extract primary subtag and q-value per RFC 7231
 * 3. Normalize to primary subtag only (e.g., "en-US" → "en")
 * 4. Default q-value is 1.0 if not specified
 * 5. Sort by q-value descending; on tie, preserve original order (stable sort)
 * 6. Select first language whose primary subtag is in the supported set
 * 7. If none found → return "he"
 */
export function detectLanguage(acceptLanguageHeader: string | undefined): SupportedLanguage {
  if (!acceptLanguageHeader || acceptLanguageHeader.trim().length === 0) {
    return DEFAULT_LANGUAGE;
  }

  const entries = parseAcceptLanguageHeader(acceptLanguageHeader);

  // Sort by q-value descending; stable sort preserves original order on ties
  entries.sort((a, b) => {
    if (b.quality !== a.quality) {
      return b.quality - a.quality;
    }
    return a.index - b.index;
  });

  // Select first supported language
  for (const entry of entries) {
    if (isSupportedLanguage(entry.code)) {
      return entry.code;
    }
  }

  return DEFAULT_LANGUAGE;
}

/**
 * Parses the Accept-Language header string into structured entries.
 * Handles the RFC 7231 format: `language-tag;q=value, language-tag;q=value, ...`
 */
function parseAcceptLanguageHeader(header: string): ParsedLanguageEntry[] {
  const entries: ParsedLanguageEntry[] = [];
  const parts = header.split(',');

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    if (part.length === 0) continue;

    const entry = parseLanguageEntry(part, i);
    if (entry) {
      entries.push(entry);
    }
  }

  return entries;
}

/**
 * Parses a single language entry from the Accept-Language header.
 * Format: `language-tag` or `language-tag;q=value`
 *
 * Returns null for entries that cannot be parsed into a valid language code.
 */
function parseLanguageEntry(entry: string, index: number): ParsedLanguageEntry | null {
  const [langPart, ...params] = entry.split(';');
  const langTag = langPart.trim();

  if (langTag.length === 0) return null;

  // Extract primary subtag (e.g., "en-US" → "en", "zh-Hans-CN" → "zh")
  const primarySubtag = langTag.split('-')[0].trim().toLowerCase();

  if (primarySubtag.length === 0) return null;

  // Extract q-value from parameters (default is 1.0)
  let quality = 1.0;
  for (const param of params) {
    const trimmed = param.trim();
    if (trimmed.toLowerCase().startsWith('q=')) {
      const qStr = trimmed.substring(2).trim();
      const parsed = parseFloat(qStr);
      if (!isNaN(parsed) && parsed >= 0 && parsed <= 1) {
        quality = parsed;
      } else {
        // Invalid q-value — treat as q=0 (lowest priority) per defensive parsing
        quality = 0;
      }
      break;
    }
  }

  return { code: primarySubtag, quality, index };
}

/**
 * Type guard checking if a language code is in the supported set.
 */
function isSupportedLanguage(code: string): code is SupportedLanguage {
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(code);
}
