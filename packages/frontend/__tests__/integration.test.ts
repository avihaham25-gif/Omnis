/**
 * Integration smoke tests — Tasks 23.1 through 23.7 (hooks)
 *
 * Tests for useSession, useHeatmap, and useRoom hooks.
 * API calls are mocked; socket-manager is mocked.
 *
 * Requirements: 1.1, 2.1, 5.1, 9.1, 9.4, 10.1, 14.1, 14.3
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// Module-level mocks — must be top-level for hoisting
vi.mock('../src/services/socket-manager', () => ({
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn(),
  getSocket: vi.fn(() => null),
  subscribeHeatmap: vi.fn(),
  unsubscribeHeatmap: vi.fn(),
}));

vi.mock('../src/services/api', () => ({
  api: {
    createSession: vi.fn().mockResolvedValue({ token: 'default-token' }),
    getHeatmapState: vi.fn().mockResolvedValue({ superTopics: [] }),
    getReports: vi.fn().mockResolvedValue({ reports: [], page: 1, pageSize: 20, hasMore: false }),
    suggestPrompt: vi.fn().mockResolvedValue({}),
    createRoom: vi.fn(),
    getActiveRooms: vi.fn(),
    getRoomState: vi.fn(),
    getSubTopicDetails: vi.fn(),
    getConsensusStats: vi.fn(),
    getReputation: vi.fn(),
    getReputationProfile: vi.fn(),
  },
}));

import * as socketManager from '../src/services/socket-manager';
import * as apiModule from '../src/services/api';

// ─── 23.1 · useSession hook ──────────────────────────────────────────────────

describe('useSession hook', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.mocked(socketManager.connectSocket).mockClear();
    vi.mocked(apiModule.api.createSession).mockClear();
    vi.mocked(apiModule.api.createSession).mockResolvedValue({ token: 'default-token' });
  });

  afterEach(async () => {
    // Reset session store between tests
    const { useSessionStore } = await import('../src/stores/session-store');
    useSessionStore.setState({ sessionToken: null, activeRooms: [], currentRoomId: null });
  });

  it('reads existing token from sessionStorage without calling API', async () => {
    sessionStorage.setItem('session_token', 'existing-token');

    const { useSession } = await import('../src/hooks/useSession');
    const { result } = renderHook(() => useSession());

    await waitFor(() => {
      expect(result.current.sessionToken).toBe('existing-token');
    });
    expect(apiModule.api.createSession).not.toHaveBeenCalled();
  });

  it('creates new token when sessionStorage is empty', async () => {
    vi.mocked(apiModule.api.createSession).mockResolvedValueOnce({ token: 'new-token-456' });

    const { useSession } = await import('../src/hooks/useSession');
    const { result } = renderHook(() => useSession());

    await waitFor(() => {
      expect(result.current.sessionToken).toBe('new-token-456');
    });
    expect(sessionStorage.getItem('session_token')).toBe('new-token-456');
  });

  it('connects WebSocket after token is set', async () => {
    sessionStorage.setItem('session_token', 'existing-token');

    const { useSession } = await import('../src/hooks/useSession');
    renderHook(() => useSession());

    await waitFor(() => {
      expect(socketManager.connectSocket).toHaveBeenCalled();
    });
  });
});

// ─── 23.5 · useHeatmap hook ──────────────────────────────────────────────────

describe('useHeatmap hook', () => {
  beforeEach(() => {
    vi.mocked(socketManager.subscribeHeatmap).mockClear();
    vi.mocked(socketManager.unsubscribeHeatmap).mockClear();
    vi.mocked(apiModule.api.getHeatmapState).mockClear();
    vi.mocked(apiModule.api.getHeatmapState).mockResolvedValue({ superTopics: [] });
  });

  it('fetches heatmap data on mount', async () => {
    const { useHeatmap } = await import('../src/hooks/useHeatmap');
    renderHook(() => useHeatmap());

    await waitFor(() => {
      expect(apiModule.api.getHeatmapState).toHaveBeenCalledTimes(1);
    });
  });

  it('subscribes to live heatmap on mount', async () => {
    const { useHeatmap } = await import('../src/hooks/useHeatmap');
    renderHook(() => useHeatmap());

    await waitFor(() => {
      expect(socketManager.subscribeHeatmap).toHaveBeenCalled();
    });
  });

  it('unsubscribes on unmount', async () => {
    const { useHeatmap } = await import('../src/hooks/useHeatmap');
    const { unmount } = renderHook(() => useHeatmap());

    act(() => {
      unmount();
    });

    expect(socketManager.unsubscribeHeatmap).toHaveBeenCalled();
  });
});

// ─── 23.2 · useRoom hook ─────────────────────────────────────────────────────

describe('useRoom hook', () => {
  let mockEmit: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    const { useRoomStore } = await import('../src/stores/room-store');
    useRoomStore.setState({ myAlias: null });

    mockEmit = vi.fn((event: string, _data: unknown, callback?: (r: unknown) => void) => {
      if (event === 'join-room' && callback) {
        callback({ success: true, alias: 3 });
      }
    });
    vi.mocked(socketManager.getSocket).mockReturnValue(
      { emit: mockEmit } as unknown as import('socket.io-client').Socket
    );
  });

  afterEach(() => {
    vi.mocked(socketManager.getSocket).mockReturnValue(null);
  });

  it('emits join-room on mount', async () => {
    const { useRoom } = await import('../src/hooks/useRoom');
    renderHook(() => useRoom('room-abc'));

    await waitFor(() => {
      expect(mockEmit).toHaveBeenCalledWith(
        'join-room',
        { roomId: 'room-abc' },
        expect.any(Function)
      );
    });
  });

  it('emits leave-room on unmount', async () => {
    const { useRoom } = await import('../src/hooks/useRoom');
    const { unmount } = renderHook(() => useRoom('room-abc'));

    act(() => {
      unmount();
    });

    expect(mockEmit).toHaveBeenCalledWith('leave-room', { roomId: 'room-abc' });
  });

  it('sets myAlias on successful join', async () => {
    const { useRoom } = await import('../src/hooks/useRoom');
    const { useRoomStore } = await import('../src/stores/room-store');

    renderHook(() => useRoom('room-abc'));

    await waitFor(() => {
      expect(useRoomStore.getState().myAlias).toBe(3);
    });
  });

  it('does not emit when socket is unavailable', async () => {
    vi.mocked(socketManager.getSocket).mockReturnValueOnce(null);

    const { useRoom } = await import('../src/hooks/useRoom');
    renderHook(() => useRoom('room-abc'));

    expect(mockEmit).not.toHaveBeenCalled();
  });
});
