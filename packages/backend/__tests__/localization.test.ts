import { describe, it, expect } from 'vitest';
import { detectLanguage, type SupportedLanguage } from '../src/services/localization.js';

describe('LocalizationService — detectLanguage', () => {
  describe('fallback to "he" when header is missing or empty', () => {
    it('returns "he" when header is undefined', () => {
      expect(detectLanguage(undefined)).toBe('he');
    });

    it('returns "he" when header is empty string', () => {
      expect(detectLanguage('')).toBe('he');
    });

    it('returns "he" when header is whitespace only', () => {
      expect(detectLanguage('   ')).toBe('he');
    });
  });

  describe('single language entries', () => {
    it('returns "en" for "en"', () => {
      expect(detectLanguage('en')).toBe('en');
    });

    it('returns "ar" for "ar"', () => {
      expect(detectLanguage('ar')).toBe('ar');
    });

    it('returns "ru" for "ru"', () => {
      expect(detectLanguage('ru')).toBe('ru');
    });

    it('returns "fr" for "fr"', () => {
      expect(detectLanguage('fr')).toBe('fr');
    });

    it('returns "es" for "es"', () => {
      expect(detectLanguage('es')).toBe('es');
    });

    it('returns "de" for "de"', () => {
      expect(detectLanguage('de')).toBe('de');
    });

    it('returns "he" for "he"', () => {
      expect(detectLanguage('he')).toBe('he');
    });
  });

  describe('primary subtag normalization', () => {
    it('normalizes "en-US" to "en"', () => {
      expect(detectLanguage('en-US')).toBe('en');
    });

    it('normalizes "fr-FR" to "fr"', () => {
      expect(detectLanguage('fr-FR')).toBe('fr');
    });

    it('normalizes "de-DE" to "de"', () => {
      expect(detectLanguage('de-DE')).toBe('de');
    });

    it('normalizes "ar-SA" to "ar"', () => {
      expect(detectLanguage('ar-SA')).toBe('ar');
    });

    it('normalizes "es-419" to "es"', () => {
      expect(detectLanguage('es-419')).toBe('es');
    });
  });

  describe('q-value sorting', () => {
    it('selects language with highest q-value', () => {
      expect(detectLanguage('en;q=0.5, fr;q=0.9')).toBe('fr');
    });

    it('treats missing q-value as 1.0', () => {
      expect(detectLanguage('fr, en;q=0.9')).toBe('fr');
    });

    it('handles multiple q-values and selects the highest supported', () => {
      expect(detectLanguage('en;q=0.8, ar;q=0.9, fr;q=0.7')).toBe('ar');
    });

    it('on tie q-value, preserves appearance order (first wins)', () => {
      expect(detectLanguage('fr;q=0.9, en;q=0.9')).toBe('fr');
    });

    it('on tie with default q=1.0, first appearance wins', () => {
      expect(detectLanguage('de, en')).toBe('de');
    });
  });

  describe('unsupported languages fallback', () => {
    it('returns "he" when only unsupported languages are present', () => {
      expect(detectLanguage('zh')).toBe('he');
    });

    it('skips unsupported and selects first supported', () => {
      expect(detectLanguage('zh;q=1.0, ja;q=0.9, en;q=0.8')).toBe('en');
    });

    it('skips unsupported even with high q-value', () => {
      expect(detectLanguage('ko;q=1.0, pt;q=0.9, ru;q=0.5')).toBe('ru');
    });
  });

  describe('complex real-world headers', () => {
    it('parses typical browser header', () => {
      expect(detectLanguage('en-US,en;q=0.9,fr;q=0.8,de;q=0.7')).toBe('en');
    });

    it('parses header with spaces', () => {
      expect(detectLanguage('en-US , en;q=0.9 , fr;q=0.8')).toBe('en');
    });

    it('parses header with wildcard (*)', () => {
      // Wildcard is not in supported set, should be skipped
      expect(detectLanguage('*;q=0.5, en;q=0.3')).toBe('en');
    });

    it('handles header with only wildcard', () => {
      expect(detectLanguage('*')).toBe('he');
    });
  });

  describe('edge cases and malformed input', () => {
    it('handles empty entries between commas', () => {
      expect(detectLanguage('en,,fr')).toBe('en');
    });

    it('handles invalid q-value (negative) by treating as q=0', () => {
      expect(detectLanguage('en;q=-1, fr;q=0.5')).toBe('fr');
    });

    it('handles invalid q-value (>1) by treating as q=0', () => {
      expect(detectLanguage('en;q=2.0, fr;q=0.5')).toBe('fr');
    });

    it('handles invalid q-value (non-numeric) by treating as q=0', () => {
      expect(detectLanguage('en;q=abc, fr;q=0.5')).toBe('fr');
    });

    it('is case-insensitive for language codes', () => {
      expect(detectLanguage('EN-US')).toBe('en');
      expect(detectLanguage('FR')).toBe('fr');
      expect(detectLanguage('De-AT')).toBe('de');
    });
  });
});
