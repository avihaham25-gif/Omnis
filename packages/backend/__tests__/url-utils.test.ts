import { describe, it, expect } from 'vitest';
import { extractUrls, filterValidUrls, isValidUrl } from '../src/services/url-utils.js';
import type { ProcessedMessage } from '@omnis/shared';

function makeMessage(content: string): ProcessedMessage {
  return {
    content,
    senderAlias: 1 as any,
    processingType: 'transformed',
    timestamp: new Date(),
  };
}

describe('url-utils', () => {
  describe('isValidUrl', () => {
    it('accepts valid http URL', () => {
      expect(isValidUrl('http://example.com')).toBe(true);
    });

    it('accepts valid https URL', () => {
      expect(isValidUrl('https://example.com/path?q=1')).toBe(true);
    });

    it('rejects ftp URL', () => {
      expect(isValidUrl('ftp://example.com')).toBe(false);
    });

    it('rejects empty string', () => {
      expect(isValidUrl('')).toBe(false);
    });

    it('rejects random text', () => {
      expect(isValidUrl('not a url at all')).toBe(false);
    });

    it('rejects javascript: protocol', () => {
      expect(isValidUrl('javascript:alert(1)')).toBe(false);
    });
  });

  describe('filterValidUrls', () => {
    it('keeps only valid http/https URLs', () => {
      const urls = [
        'https://example.com',
        'not-a-url',
        'http://test.org/page',
        'ftp://files.com',
        '',
      ];
      expect(filterValidUrls(urls)).toEqual([
        'https://example.com',
        'http://test.org/page',
      ]);
    });

    it('preserves original order', () => {
      const urls = [
        'https://z.com',
        'https://a.com',
        'https://m.com',
      ];
      expect(filterValidUrls(urls)).toEqual([
        'https://z.com',
        'https://a.com',
        'https://m.com',
      ]);
    });

    it('returns empty array for empty input', () => {
      expect(filterValidUrls([])).toEqual([]);
    });

    it('returns empty array when no valid URLs', () => {
      expect(filterValidUrls(['abc', 'ftp://x.com', ''])).toEqual([]);
    });
  });

  describe('extractUrls', () => {
    it('extracts URLs from message content', () => {
      const messages = [
        makeMessage('Check this out: https://example.com/article'),
        makeMessage('Also see http://test.org for more info'),
      ];
      expect(extractUrls(messages)).toEqual([
        'https://example.com/article',
        'http://test.org',
      ]);
    });

    it('deduplicates URLs across messages', () => {
      const messages = [
        makeMessage('Link: https://example.com'),
        makeMessage('Same link: https://example.com'),
      ];
      expect(extractUrls(messages)).toEqual(['https://example.com']);
    });

    it('returns empty array for messages without URLs', () => {
      const messages = [
        makeMessage('No links here'),
        makeMessage('Just plain text'),
      ];
      expect(extractUrls(messages)).toEqual([]);
    });

    it('returns empty array for empty messages list', () => {
      expect(extractUrls([])).toEqual([]);
    });

    it('handles multiple URLs in one message', () => {
      const messages = [
        makeMessage('See https://a.com and https://b.com for details'),
      ];
      expect(extractUrls(messages)).toEqual(['https://a.com', 'https://b.com']);
    });

    it('strips trailing punctuation from URLs', () => {
      const messages = [
        makeMessage('Check https://example.com/page. It is great!'),
      ];
      expect(extractUrls(messages)).toEqual(['https://example.com/page']);
    });
  });
});
