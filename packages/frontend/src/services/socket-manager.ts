import { io, Socket } from 'socket.io-client';
import {
  useSessionStore,
  getStoredSessionToken,
  setSessionTokenEverywhere,
  clearSessionToken,
} from '../stores/session-store';
import { useRoomStore } from '../stores/room-store';
import { useSidebarStore } from '../stores/sidebar-store';
import { useHeatmapStore } from '../stores/heatmap-store';
import { api } from './api';
import type { ProcessedMessage, NumericAlias, SystemPrompt } from '@omnis/shared';

let socket: Socket | null = null;
let boundToken: string | null = null;
let invalidSessionRecovery: Promise<void> | null = null;

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/** Read session token — sessionStorage is canonical; Zustand is kept in sync. */
export function getAuthToken(): string | null {
  const stored = getStoredSessionToken();
  const zustand = useSessionStore.getState().sessionToken;
  if (stored && stored !== zustand) {
    useSessionStore.getState().setSessionToken(stored);
    return stored;
  }
  return stored ?? zustand;
}

function teardownSocket(): void {
  if (!socket) return;
  socket.io.reconnection(false);
  socket.removeAllListeners();
  socket.disconnect();
  socket = null;
  boundToken = null;
}

/** Clear stale auth and obtain a fresh session before reconnecting. */
async function recoverFromInvalidSession(): Promise<void> {
  if (invalidSessionRecovery) return invalidSessionRecovery;

  invalidSessionRecovery = (async () => {
    console.warn('[Socket] Invalid session — clearing stale token and requesting a new one');
    teardownSocket();
    clearSessionToken();

    try {
      const { token } = await api.createSession();
      setSessionTokenEverywhere(token);
      connectSocket();
    } catch (err) {
      console.error('[Socket] Failed to refresh session:', err);
    }
  })().finally(() => {
    invalidSessionRecovery = null;
  });

  return invalidSessionRecovery;
}

/** Re-join every room the UI considers active after connect / reconnect. */
function rejoinActiveRooms(): void {
  if (!socket?.connected) return;

  const currentRoomId = useSessionStore.getState().currentRoomId;
  const sidebarChats = useSidebarStore.getState().chats;
  const roomIds = new Set<string>();
  if (currentRoomId) roomIds.add(currentRoomId);
  for (const chat of sidebarChats) roomIds.add(chat.roomId);

  for (const roomId of roomIds) {
    socket.emit('join-room', { roomId }, (result: JoinRoomResult) => {
      if (result.success && result.alias != null) {
        if (roomId === currentRoomId) {
          useRoomStore.getState().setMyAlias(result.alias);
        }
        if (sidebarChats.some((c) => c.roomId === roomId)) {
          useSidebarStore.getState().setAlias(roomId, result.alias);
        }
      }
    });
  }
}

function attachSocketHandlers(sock: Socket): void {
  sock.on('participant-joined', (data: { alias: NumericAlias; participants: NumericAlias[] }) => {
    useRoomStore.getState().setParticipants(data.participants);
  });

  sock.on('participant-left', (data: { alias: NumericAlias }) => {
    useRoomStore.getState().removeParticipant(data.alias);
  });

  sock.on('new-message', (message: ProcessedMessage & { roomId?: string }) => {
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

  sock.on('room-closed', () => {
    useRoomStore.getState().resetRoom();
  });

  sock.on(
    'vote-proposed',
    (data: { voteId: string; proposerAlias: NumericAlias; status: string }) => {
      useRoomStore.getState().setActiveVote({ voteId: data.voteId, status: data.status });
      useRoomStore.getState().setRoomStatus('voting');
    },
  );

  sock.on('vote-update', (data: { voteId: string; result: { status: string } }) => {
    useRoomStore.getState().setActiveVote({ voteId: data.voteId, status: data.result.status });
    if (data.result.status === 'approved' || data.result.status === 'rejected') {
      useRoomStore.getState().setRoomStatus('active');
    }
  });

  sock.on('prompt-changed', (data: { newPrompt: SystemPrompt }) => {
    useRoomStore.getState().setSystemPrompt(data.newPrompt);
    useRoomStore.getState().setActiveVote(null);
    useRoomStore.getState().setRoomStatus('active');
  });

  sock.on('heatmap-update', (data: { subTopicId: string; consensus: number }) => {
    useHeatmapStore.getState().updateBubble(data.subTopicId, { saturation: data.consensus });
  });

  sock.on('heatmap-pulse', (data: { subTopicId: string }) => {
    useHeatmapStore.getState().triggerPulse(data.subTopicId);
  });

  sock.on('error', (data: { message: string }) => {
    console.warn(`[Socket] Error: ${data.message}`);
    if (data.message === 'Invalid session') {
      void recoverFromInvalidSession();
    }
  });

  sock.on('disconnect', (reason) => {
    console.warn(`[Socket] Disconnected: ${reason}`);
  });
}

/**
 * WebSocket Manager — connects with session auth and dispatches events to stores.
 */
export function connectSocket(): Socket | null {
  if (invalidSessionRecovery) {
    return socket?.connected ? socket : null;
  }

  const token = getAuthToken();
  if (!token) {
    console.warn('[Socket] Cannot connect — no session token');
    return null;
  }

  // Reuse live connection when it already uses the current token
  if (socket?.connected && boundToken === token) {
    return socket;
  }

  // Tear down stale socket (wrong token or disconnected)
  if (socket) {
    teardownSocket();
  }

  console.log('[Socket] Connecting with token:', token.slice(0, 8) + '...');

  socket = io(API_URL, {
    auth: { token },
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    extraHeaders: {},
  });
  boundToken = token;

  socket.on('connect', () => {
    console.log('[Socket] Connected! id:', socket?.id);
    rejoinActiveRooms();
  });

  socket.on('connect_error', (err) => {
    console.warn('[Socket] Connection error:', err.message);
    if (err.message === 'Invalid session') {
      void recoverFromInvalidSession();
    }
  });

  attachSocketHandlers(socket);

  return socket;
}

export function disconnectSocket(): void {
  teardownSocket();
}

export function getSocket(): Socket | null {
  return socket;
}

/** Returns an active or connecting socket, creating one when needed. */
export function ensureSocket(): Socket | null {
  return connectSocket();
}

export type JoinRoomResult = { success: boolean; alias?: NumericAlias; reason?: string };

/** Join a chat room, waiting for the socket connection when necessary. */
export function joinChatRoom(
  roomId: string,
  callback?: (result: JoinRoomResult) => void,
): void {
  const socket = ensureSocket();
  if (!socket) {
    callback?.({ success: false, reason: 'no_session' });
    return;
  }

  const doJoin = () => {
    socket.emit('join-room', { roomId }, (result: JoinRoomResult) => {
      if (result.success && result.alias != null) {
        const currentRoomId = useSessionStore.getState().currentRoomId;
        if (roomId === currentRoomId) {
          useRoomStore.getState().setMyAlias(result.alias);
        }
        if (useSidebarStore.getState().chats.some((c) => c.roomId === roomId)) {
          useSidebarStore.getState().setAlias(roomId, result.alias);
        }
      }
      callback?.(result);
    });
  };

  if (socket.connected) {
    doJoin();
  } else {
    socket.once('connect', doJoin);
  }
}

export interface SendMessageHandlers {
  onProcessing?: (status: string) => void;
  onFiltered?: () => void;
  onError?: (message: string) => void;
}

/** Send a chat message after ensuring the socket is connected and the user is in the room. */
export function sendChatMessage(
  roomId: string,
  content: string,
  handlers?: SendMessageHandlers,
): void {
  const socket = ensureSocket();
  if (!socket) {
    handlers?.onError?.('אין חיבור לשרת');
    return;
  }

  const lang = navigator.language?.split('-')[0] || 'en';
  let settled = false;

  const finish = (fn?: () => void) => {
    if (settled) return;
    settled = true;
    fn?.();
  };

  const processingHandler = (data: { roomId: string; status: string }) => {
    if (data.roomId !== roomId) return;
    handlers?.onProcessing?.(data.status);
    if (data.status === 'complete' || data.status === 'error') {
      socket.off('message-processing', processingHandler);
      finish();
    }
  };

  const errorHandler = (data: { message: string }) => {
    if (data.message === 'Not a participant in this room') {
      socket.off('error', errorHandler);
      handlers?.onError?.(data.message);
      finish();
    }
    if (data.message === 'Invalid session') {
      socket.off('error', errorHandler);
      void recoverFromInvalidSession();
      handlers?.onError?.(data.message);
      finish();
    }
  };

  const filteredHandler = (data: { roomId: string }) => {
    if (data.roomId !== roomId) return;
    socket.off('message-processing', processingHandler);
    socket.off('error', errorHandler);
    handlers?.onFiltered?.();
    finish();
  };

  socket.on('message-processing', processingHandler);
  socket.on('error', errorHandler);
  socket.once('message-filtered', filteredHandler);

  const doSend = () => {
    socket.emit('send-message', { roomId, content, lang });
  };

  if (socket.connected) {
    doSend();
  } else {
    socket.once('connect', doSend);
  }

  setTimeout(() => {
    socket.off('message-processing', processingHandler);
    socket.off('error', errorHandler);
    if (!settled) {
      handlers?.onProcessing?.('error');
      handlers?.onError?.('timeout');
      finish();
    }
  }, 15000);
}

export function subscribeHeatmap(): void {
  socket?.emit('subscribe-heatmap');
}

export function unsubscribeHeatmap(): void {
  socket?.emit('unsubscribe-heatmap');
}
