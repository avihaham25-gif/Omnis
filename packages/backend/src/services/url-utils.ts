import type { ProcessedMessage } from '@omnis/shared';

/**
 * URL regex pattern to match http:// and https:// URLs in text.
 * Matches common URL characters including path, query, and fragment components.
 */
const URL_PATTERN = /https?:\/\/[^\s<>"'`)\]},;]+/gi;

/**
 * Validates a single URL string.
 * Returns true only if the URL is parseable and uses http: or https: protocol.
 */
export function isValidUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Validates and filters URL array — keeps only valid http/https URLs.
 * Preserves original order of valid URLs.
 */
export function filterValidUrls(urls: string[]): string[] {
  return urls.filter(isValidUrl);
}

/**
 * Extracts all valid HTTP/HTTPS URLs from message text.
 * Returns deduplicated valid URLs extracted from all messages.
 */
export function extractUrls(messages: ProcessedMessage[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const message of messages) {
    const matches = message.content.match(URL_PATTERN);
    if (!matches) continue;

    for (const rawUrl of matches) {
      // Strip trailing punctuation that may have been captured
      const url = rawUrl.replace(/[.,;:!?]+$/, '');

      if (!seen.has(url) && isValidUrl(url)) {
        seen.add(url);
        result.push(url);
      }
    }
  }

  return result;
}
