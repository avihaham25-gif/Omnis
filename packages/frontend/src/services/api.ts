import type { RoomDiscoveryResponse } from '@omnis/shared';
import { getStoredSessionToken, setSessionTokenEverywhere } from '../stores/session-store';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * API client — wraps fetch with session token header.
 * Reads token from sessionStorage for persistence across page reloads.
 */
function getToken(): string | null {
  return getStoredSessionToken();
}

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { 'X-Session-Token': token } : {}),
  };
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  // If 401 and we have a token, it may have expired — refresh session and retry once
  if (res.status === 401 && path !== '/api/session') {
    try {
      const session = await apiFetch<{ token: string }>('/api/session', { method: 'POST' });
      setSessionTokenEverywhere(session.token);
      // Retry the original request with the new token
      const retryHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Session-Token': session.token,
      };
      const retryRes = await fetch(`${API_BASE}${path}`, { ...options, headers: retryHeaders });
      if (!retryRes.ok) throw new Error(`API error ${retryRes.status}`);
      return retryRes.json() as Promise<T>;
    } catch {
      throw new Error(`API error 401`);
    }
  }

  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json() as Promise<T>;
}

export const api = {
  // 23.1 — Session
  createSession: () => apiFetch<{ token: string }>('/api/session', { method: 'POST' }),

  // 23.2 — Chat rooms
  resolveTopic: (superTopicName: string, subTopicName: string) =>
    apiFetch<{ subTopicId: string; superTopicId: string }>('/api/rooms/resolve-topic', {
      method: 'POST',
      body: JSON.stringify({ superTopicName, subTopicName }),
    }),
  createRoom: (subTopicId: string, systemPrompt: unknown) =>
    apiFetch('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({ subTopicId, systemPrompt }),
    }),
  getActiveRooms: () => apiFetch<{ rooms: string[] }>('/api/rooms/active'),
  discoverRooms: () => apiFetch<RoomDiscoveryResponse>('/api/rooms/discover'),
  getRoomState: (roomId: string) => apiFetch(`/api/rooms/${roomId}`),

  // 23.5 — Heatmap
  getHeatmapState: () => apiFetch('/api/heatmap'),
  getSubTopicDetails: (subTopicId: string) =>
    apiFetch(`/api/heatmap/${encodeURIComponent(subTopicId)}`),

  // 23.6 — Knowledge base / reports
  getReports: (page: number, subTopicId?: string) =>
    apiFetch(
      `/api/reports?page=${page}${subTopicId ? `&subTopicId=${encodeURIComponent(subTopicId)}` : ''}`
    ),

  // 23.3 — Consensus / voting context
  getConsensusStats: (subTopicId: string) =>
    apiFetch(`/api/consensus/${encodeURIComponent(subTopicId)}`),

  // 23.4 — Reputation
  getReputation: () => apiFetch('/api/reputation'),
  getReputationProfile: () => apiFetch('/api/reputation/profile'),

  // 23.7 — AI suggestion
  suggestPrompt: (subTopicId: string) =>
    apiFetch(`/api/suggest/${encodeURIComponent(subTopicId)}`),
};
