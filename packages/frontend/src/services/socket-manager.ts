import { io, Socket } from 'socket.io-client';
import { useSessionStore } from '../stores/session-store';
import { useRoomStore } from '../stores/room-store';
import { useSidebarStore } from '../stores/sidebar-store';
import { useHeatmapStore } from '../stores/heatmap-store';
import type { ProcessedMessage, NumericAlias, SystemPrompt } from '@omnis/shared';

let socket: Socket | null = null;

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * WebSocket Manager.
 * Connects to the backend via Socket.IO with session-based auth.
 * Dispatches received events to the appropriate Zustand stores.
 *
 * RECONNECTION: Auto-reconnects up to 3 times on disconnect.
 * PRIVACY: Only the session token is sent — no IP, no user-agent headers.
 */
export function connectSocket(): Socket {
  const token = useSessionStore.getState().sessionToken;

  if (socket?.connected) {
    return socket;
  }

  // Disconnect existing socket if it's in a bad state
  if (socket) {
    socket.disconnect();
    socket = null;
  }

  console.log('[Socket] Connecting with token:', token ? token.slice(0, 8) + '...' : 'NONE');

  socket = io(API_URL, {
    auth: { token },
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    extraHeaders: {},
  });

  socket.on('connect', () => {
    console.log('[Socket] Connected! id:', socket?.id);
  });

  socket.on('connect_error', (err) => {
    console.warn('[Socket] Connection error:', err.message);
  });

  // --- Chat Room Events ---
  socket.on('participant-joined', (data: { alias: NumericAlias; participants: NumericAlias[] }) => {
    useRoomStore.getState().setParticipants(data.participants);
  });

  socket.on('participant-left', (data: { alias: NumericAlias }) => {
    useRoomStore.getState().removeParticipant(data.alias);
  });

  socket.on('new-message', (message: ProcessedMessage & { roomId?: string }) => {
    console.log('[Socket] Received new-message:', message.content?.slice(0, 30), 'roomId:', message.roomId);
    const currentRoomId = useSessionStore.getState().currentRoomId;
    const sidebarChats = useSidebarStore.getState().chats;

    if (message.roomId) {
      if (message.roomId === currentRoomId) {
        useRoomStore.getState().addMessage(message);
      }
      if (sidebarChats.some((c) => c.roomId === message.roomId)) {
        useSidebarStore.getState().addMessage(message.roomId, message);
      }
    } else if (currentRoomId) {
      useRoomStore.getState().addMessage(message);
    }
  });

  socket.on('message-processing', (_data: { roomId: string; status: string }) => {
    // Could be used for UI loading state
  });

  socket.on('message-filtered', (_data: { roomId: string; reason: string }) => {
    // Show a notification to the sender
  });

  socket.on('room-closed', () => {
    useRoomStore.getState().resetRoom();
  });

  // --- Voting Events ---
  socket.on(
    'vote-proposed',
    (data: { voteId: string; proposerAlias: NumericAlias; status: string }) => {
      useRoomStore.getState().setActiveVote({ voteId: data.voteId, status: data.status });
      useRoomStore.getState().setRoomStatus('voting');
    }
  );

  socket.on('vote-update', (data: { voteId: string; result: { status: string } }) => {
    useRoomStore.getState().setActiveVote({ voteId: data.voteId, status: data.result.status });
    if (data.result.status === 'approved' || data.result.status === 'rejected') {
      useRoomStore.getState().setRoomStatus('active');
    }
  });

  socket.on('prompt-changed', (data: { newPrompt: SystemPrompt }) => {
    useRoomStore.getState().setSystemPrompt(data.newPrompt);
    useRoomStore.getState().setActiveVote(null);
    useRoomStore.getState().setRoomStatus('active');
  });

  // --- Reputation Events ---
  socket.on('reputation-update', (_data: { alias: NumericAlias; event: string }) => {
    // Trigger a re-fetch of reputation profile
  });

  // --- Heatmap Events ---
  socket.on('heatmap-update', (data: { subTopicId: string; consensus: number }) => {
    useHeatmapStore.getState().updateBubble(data.subTopicId, { saturation: data.consensus });
  });

  socket.on('heatmap-pulse', (data: { subTopicId: string }) => {
    useHeatmapStore.getState().triggerPulse(data.subTopicId);
  });

  socket.on('heatmap-subscribed', () => {
    // Subscription confirmed
  });

  // --- Error Handling ---
  socket.on('error', (data: { message: string }) => {
    console.warn(`[Socket] Error: ${data.message}`);
    // If error is about invalid session, refresh token
    if (data.message === 'Invalid session') {
      console.log('[Socket] Token invalid — will reconnect on next action');
    }
  });

  socket.on('disconnect', (reason) => {
    console.warn(`[Socket] Disconnected: ${reason}`);
  });

  return socket;
}

export function disconnectSocket(): void {
  socket?.disconnect();
  socket = null;
}

export function getSocket(): Socket | null {
  return socket;
}

export function subscribeHeatmap(): void {
  socket?.emit('subscribe-heatmap');
}

export function unsubscribeHeatmap(): void {
  socket?.emit('unsubscribe-heatmap');
}
