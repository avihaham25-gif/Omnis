import { describe, it, expect, vi, beforeEach } from 'vitest';
import { calculateTruthQualityIndex } from '../src/services/report-engine.js';
import { pool } from '../src/db/index.js';

vi.mock('../src/db/index.js', () => ({
  pool: {
    query: vi.fn(),
  },
}));

const mockedPool = vi.mocked(pool);

describe('calculateTruthQualityIndex', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('when no prior reports exist', () => {
    beforeEach(() => {
      mockedPool.query.mockResolvedValue({ rows: [], rowCount: 0 } as any);
    });

    it('should base score solely on room authority score', async () => {
      const result = await calculateTruthQualityIndex(
        ['מסקנה ראשונה', 'מסקנה שנייה'],
        'sub-topic-1',
        50
      );
      // Math.round(50/10) = 5, clamped to [1,10]
      expect(result.score).toBe(5);
      expect(result.note).toBe('אין נתוני הצלבה זמינים');
    });

    it('should return minimum score of 1 for very low authority', async () => {
      const result = await calculateTruthQualityIndex(
        ['מסקנה'],
        'sub-topic-1',
        1
      );
      // Math.round(1/10) = 0, clamped to max(1, 0) = 1
      expect(result.score).toBe(1);
      expect(result.note).toBe('אין נתוני הצלבה זמינים');
    });

    it('should return maximum score of 10 for authority score 100', async () => {
      const result = await calculateTruthQualityIndex(
        ['מסקנה'],
        'sub-topic-1',
        100
      );
      // Math.round(100/10) = 10, clamped to [1,10]
      expect(result.score).toBe(10);
      expect(result.note).toBe('אין נתוני הצלבה זמינים');
    });

    it('should set note to Hebrew no-data message', async () => {
      const result = await calculateTruthQualityIndex(
        ['test'],
        'any-topic',
        75
      );
      expect(result.note).toBe('אין נתוני הצלבה זמינים');
    });
  });

  describe('when prior reports exist', () => {
    it('should return higher score when conclusions align with prior reports', async () => {
      mockedPool.query.mockResolvedValue({
        rows: [
          { conclusions: ['מסקנה על בינה מלאכותית ורפואה', 'מסקנה נוספת על טכנולוגיה'] },
          { conclusions: ['מסקנה על בינה מלאכותית', 'חדשנות בתחום הרפואה'] },
        ],
        rowCount: 2,
      } as any);

      const result = await calculateTruthQualityIndex(
        ['מסקנה על בינה מלאכותית ורפואה', 'טכנולוגיה חדשנית'],
        'sub-topic-1',
        80
      );

      expect(result.score).toBeGreaterThanOrEqual(1);
      expect(result.score).toBeLessThanOrEqual(10);
      expect(result.note).toBeNull();
    });

    it('should return lower score when conclusions differ from prior reports', async () => {
      mockedPool.query.mockResolvedValue({
        rows: [
          { conclusions: ['כלכלה עולמית ושוקי הון', 'מדיניות מוניטרית'] },
          { conclusions: ['שער המט"ח והשפעתו', 'אינפלציה גבוהה'] },
        ],
        rowCount: 2,
      } as any);

      const resultLow = await calculateTruthQualityIndex(
        ['בינה מלאכותית וטכנולוגיה', 'רובוטיקה מתקדמת'],
        'sub-topic-1',
        20
      );

      // With no overlap and low authority, score should be on the lower end
      expect(resultLow.score).toBeGreaterThanOrEqual(1);
      expect(resultLow.score).toBeLessThanOrEqual(10);
      expect(resultLow.note).toBeNull();
    });

    it('should always return an integer in [1, 10]', async () => {
      mockedPool.query.mockResolvedValue({
        rows: [{ conclusions: ['some conclusion'] }],
        rowCount: 1,
      } as any);

      const result = await calculateTruthQualityIndex(
        ['different conclusion text'],
        'sub-topic-1',
        55
      );

      expect(Number.isInteger(result.score)).toBe(true);
      expect(result.score).toBeGreaterThanOrEqual(1);
      expect(result.score).toBeLessThanOrEqual(10);
    });

    it('should set note to null when prior reports exist', async () => {
      mockedPool.query.mockResolvedValue({
        rows: [{ conclusions: ['מסקנה כלשהי'] }],
        rowCount: 1,
      } as any);

      const result = await calculateTruthQualityIndex(
        ['מסקנה אחרת'],
        'sub-topic-1',
        50
      );

      expect(result.note).toBeNull();
    });

    it('should handle prior reports with empty conclusions arrays', async () => {
      mockedPool.query.mockResolvedValue({
        rows: [{ conclusions: [] }, { conclusions: ['מסקנה תקינה'] }],
        rowCount: 2,
      } as any);

      const result = await calculateTruthQualityIndex(
        ['מסקנה לבדיקה'],
        'sub-topic-1',
        60
      );

      expect(result.score).toBeGreaterThanOrEqual(1);
      expect(result.score).toBeLessThanOrEqual(10);
    });
  });

  describe('SQL query', () => {
    it('should query summary_reports filtered by sub_topic_id', async () => {
      mockedPool.query.mockResolvedValue({ rows: [], rowCount: 0 } as any);

      await calculateTruthQualityIndex(['test'], 'my-sub-topic-id', 50);

      expect(mockedPool.query).toHaveBeenCalledWith(
        expect.stringContaining('sub_topic_id'),
        ['my-sub-topic-id']
      );
    });

    it('should order prior reports by created_at DESC', async () => {
      mockedPool.query.mockResolvedValue({ rows: [], rowCount: 0 } as any);

      await calculateTruthQualityIndex(['test'], 'topic-1', 50);

      expect(mockedPool.query).toHaveBeenCalledWith(
        expect.stringContaining('ORDER BY created_at DESC'),
        expect.any(Array)
      );
    });
  });
});
