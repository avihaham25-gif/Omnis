import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock OpenAI
const mockCreate = vi.hoisted(() => vi.fn());
vi.mock('openai', () => {
  const OpenAIMock = vi.fn(function (this: Record<string, unknown>) {
    this.chat = { completions: { create: mockCreate } };
  }) as unknown;
  return { default: OpenAIMock };
});

// Mock pg
const mockQueryFn = vi.hoisted(() => vi.fn());
vi.mock('pg', () => {
  const PoolMock = vi.fn(function (this: Record<string, unknown>) {
    this.query = mockQueryFn;
  }) as unknown;
  return { default: { Pool: PoolMock } };
});

import { suggestPrompt, MIN_REPORTS_FOR_HISTORICAL } from '../src/services/ai-suggestion.js';
import { pool } from '../src/db/index.js';

describe('suggestPrompt', () => {
  beforeEach(() => {
    vi.mocked(pool.query).mockReset();
    mockCreate.mockReset();
  });

  it('should return SuggestedPrompt with historical_data when enough reports exist', async () => {
    // 4 reports (>= MIN_REPORTS_FOR_HISTORICAL)
    const reports = Array.from({ length: 4 }, (_, i) => ({
      conclusions: JSON.stringify([`conclusion ${i + 1}`]),
      consensus_level: 60,
    }));

    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: reports, rowCount: 4 } as never) // history
      .mockResolvedValueOnce({
        rows: [{ sub_topic_name: 'בחירות', super_topic_name: 'פוליטיקה' }],
        rowCount: 1,
      } as never); // topic info

    mockCreate.mockResolvedValue({
      choices: [{
        message: {
          content: JSON.stringify({
            clauses: [
              { content: 'clause 1' },
              { content: 'clause 2' },
              { content: 'clause 3' },
            ],
          }),
        },
      }],
    });

    const result = await suggestPrompt('sub-1');

    expect(result.basedOn).toBe('historical_data');
    expect(result.prompt.clauses).toHaveLength(3);
    expect(result.confidence).toBeGreaterThan(0.3);
    expect(result.reasoning).toContain('4');
  });

  it('should return generic_principles when fewer than 3 reports exist', async () => {
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [{ conclusions: '["c1"]', consensus_level: 50 }], rowCount: 1 } as never) // only 1 report
      .mockResolvedValueOnce({
        rows: [{ sub_topic_name: 'AI Ethics', super_topic_name: 'Technology' }],
        rowCount: 1,
      } as never);

    const result = await suggestPrompt('sub-1');

    expect(result.basedOn).toBe('generic_principles');
    expect(result.confidence).toBe(0.3);
  });

  it('should include confidence proportional to data amount', async () => {
    // 5 reports → confidence = 5/10 = 0.5
    const reports = Array.from({ length: 5 }, () => ({
      conclusions: JSON.stringify(['some conclusion']),
      consensus_level: 70,
    }));

    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: reports, rowCount: 5 } as never)
      .mockResolvedValueOnce({
        rows: [{ sub_topic_name: 'Test', super_topic_name: 'Topic' }],
        rowCount: 1,
      } as never);

    mockCreate.mockResolvedValue({
      choices: [{
        message: {
          content: JSON.stringify({
            clauses: [{ content: 'a' }, { content: 'b' }, { content: 'c' }],
          }),
        },
      }],
    });

    const result = await suggestPrompt('sub-1');

    expect(result.confidence).toBe(0.5);
  });

  it('should have 1-5 clauses in the suggested prompt', async () => {
    // Generic case always produces exactly 5 clauses
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)
      .mockResolvedValueOnce({
        rows: [{ sub_topic_name: 'Test', super_topic_name: 'Topic' }],
        rowCount: 1,
      } as never);

    const result = await suggestPrompt('sub-1');

    expect(result.prompt.clauses.length).toBeGreaterThanOrEqual(1);
    expect(result.prompt.clauses.length).toBeLessThanOrEqual(5);
  });

  it('should include Hebrew reasoning text', async () => {
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)
      .mockResolvedValueOnce({
        rows: [{ sub_topic_name: 'נושא', super_topic_name: 'כללי' }],
        rowCount: 1,
      } as never);

    const result = await suggestPrompt('sub-1');

    // Hebrew chars exist in reasoning
    expect(result.reasoning).toMatch(/[\u0590-\u05FF]/);
  });

  it('should fall back to generic on OpenAI error', async () => {
    const reports = Array.from({ length: 4 }, () => ({
      conclusions: JSON.stringify(['conclusion']),
      consensus_level: 55,
    }));

    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: reports, rowCount: 4 } as never)
      .mockResolvedValueOnce({
        rows: [{ sub_topic_name: 'Test', super_topic_name: 'Topic' }],
        rowCount: 1,
      } as never);

    mockCreate.mockRejectedValue(new Error('API rate limit'));

    const result = await suggestPrompt('sub-1');

    expect(result.basedOn).toBe('generic_principles');
    expect(result.confidence).toBe(0.3);
  });

  it('should NOT include any session/token info in suggestion', async () => {
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)
      .mockResolvedValueOnce({
        rows: [{ sub_topic_name: 'Test', super_topic_name: 'Topic' }],
        rowCount: 1,
      } as never);

    const result = await suggestPrompt('sub-1');
    const resultStr = JSON.stringify(result);

    expect(resultStr).not.toContain('session');
    expect(resultStr).not.toContain('token');
  });

  it('should query only the specific sub-topic reports (not all)', async () => {
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)
      .mockResolvedValueOnce({
        rows: [{ sub_topic_name: 'Test', super_topic_name: 'Topic' }],
        rowCount: 1,
      } as never);

    await suggestPrompt('sub-123');

    // First query should filter by sub_topic_id
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('sub_topic_id = $1'),
      ['sub-123']
    );
  });

  it('should return generic suggestion with constructive principles', async () => {
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)
      .mockResolvedValueOnce({
        rows: [{ sub_topic_name: 'כלכלה', super_topic_name: 'חברה' }],
        rowCount: 1,
      } as never);

    const result = await suggestPrompt('sub-1');

    expect(result.basedOn).toBe('generic_principles');
    // Verify it includes the topic name
    const allContent = result.prompt.clauses.map(c => c.content).join(' ');
    expect(allContent).toContain('כלכלה');
  });

  it('should encourage deep thinking (generic prompt contains challenge/question language)', async () => {
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)
      .mockResolvedValueOnce({
        rows: [{ sub_topic_name: 'Test', super_topic_name: 'Topic' }],
        rowCount: 1,
      } as never);

    const result = await suggestPrompt('sub-1');
    const allContent = result.prompt.clauses.map(c => c.content).join(' ');

    // Generic prompt should contain challenge/question language (in Hebrew)
    expect(allContent).toContain('לאתגר');
  });

  it('should cap confidence at 0.95 even with many reports', async () => {
    const reports = Array.from({ length: 10 }, () => ({
      conclusions: JSON.stringify(['conclusion']),
      consensus_level: 80,
    }));

    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: reports, rowCount: 10 } as never)
      .mockResolvedValueOnce({
        rows: [{ sub_topic_name: 'Test', super_topic_name: 'Topic' }],
        rowCount: 1,
      } as never);

    mockCreate.mockResolvedValue({
      choices: [{
        message: {
          content: JSON.stringify({
            clauses: [{ content: 'a' }, { content: 'b' }, { content: 'c' }],
          }),
        },
      }],
    });

    const result = await suggestPrompt('sub-1');

    expect(result.confidence).toBeLessThanOrEqual(0.95);
  });

  it('should fall back to generic when OpenAI returns empty content', async () => {
    const reports = Array.from({ length: 4 }, () => ({
      conclusions: JSON.stringify(['conclusion']),
      consensus_level: 50,
    }));

    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: reports, rowCount: 4 } as never)
      .mockResolvedValueOnce({
        rows: [{ sub_topic_name: 'Test', super_topic_name: 'Topic' }],
        rowCount: 1,
      } as never);

    mockCreate.mockResolvedValue({
      choices: [{ message: { content: '' } }],
    });

    const result = await suggestPrompt('sub-1');

    expect(result.basedOn).toBe('generic_principles');
  });

  it('should fall back to generic when OpenAI returns invalid JSON', async () => {
    const reports = Array.from({ length: 4 }, () => ({
      conclusions: JSON.stringify(['conclusion']),
      consensus_level: 50,
    }));

    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: reports, rowCount: 4 } as never)
      .mockResolvedValueOnce({
        rows: [{ sub_topic_name: 'Test', super_topic_name: 'Topic' }],
        rowCount: 1,
      } as never);

    mockCreate.mockResolvedValue({
      choices: [{ message: { content: 'not valid json' } }],
    });

    const result = await suggestPrompt('sub-1');

    expect(result.basedOn).toBe('generic_principles');
  });

  it('MIN_REPORTS_FOR_HISTORICAL should be 3', () => {
    expect(MIN_REPORTS_FOR_HISTORICAL).toBe(3);
  });
});
