/**
 * API client unit tests — Task 23.1
 *
 * Tests the real api.ts module with a stubbed global `fetch`.
 * No vi.mock on api itself — we verify the real implementation.
 *
 * Requirements: 1.1, 2.1, 5.1, 7.1, 8.1, 8.2, 9.1, 9.4, 10.1, 10.2, 10.3, 14.1, 14.3
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api } from '../src/services/api';

describe('api client', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('createSession sends POST to /api/session', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ token: 'tok-123' }), { status: 200 })
    );

    await api.createSession();

    expect(mockFetch).toHaveBeenCalledWith(
      '/api/session',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('getHeatmapState sends GET to /api/heatmap', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ superTopics: [] }), { status: 200 })
    );

    await api.getHeatmapState();

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).toContain('/api/heatmap');
  });

  it('getReports includes page param', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ reports: [], page: 2, pageSize: 20, hasMore: false }),
        { status: 200 }
      )
    );

    await api.getReports(2);

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).toContain('page=2');
  });

  it('getReports includes subTopicId when provided', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ reports: [], page: 1, pageSize: 20, hasMore: false }),
        { status: 200 }
      )
    );

    await api.getReports(1, 'רפואה פנימית');

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).toContain('subTopicId=');
    // Hebrew characters must be percent-encoded, not raw
    expect(calledUrl).not.toContain('רפואה פנימית');
  });

  it('suggestPrompt URL-encodes subTopicId', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          prompt: {},
          basedOn: 'generic_principles',
          confidence: 0.5,
          reasoning: '',
        }),
        { status: 200 }
      )
    );

    await api.suggestPrompt('רפואה פנימית');

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).toContain('/api/suggest/');
    expect(calledUrl).not.toContain('רפואה פנימית');
  });

  it('attaches X-Session-Token header when token exists in sessionStorage', async () => {
    sessionStorage.setItem('session_token', 'tok-abc');
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ superTopics: [] }), { status: 200 })
    );

    await api.getHeatmapState();

    const headers = (mockFetch.mock.calls[0][1] as RequestInit)
      ?.headers as Record<string, string>;
    expect(headers?.['X-Session-Token']).toBe('tok-abc');
  });

  it('omits X-Session-Token header when no token in sessionStorage', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ superTopics: [] }), { status: 200 })
    );

    await api.getHeatmapState();

    const headers = (mockFetch.mock.calls[0][1] as RequestInit)
      ?.headers as Record<string, string>;
    expect(headers?.['X-Session-Token']).toBeUndefined();
  });

  it('throws when API returns non-ok status', async () => {
    mockFetch.mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));

    await expect(api.createSession()).rejects.toThrow('API error 401');
  });
});
