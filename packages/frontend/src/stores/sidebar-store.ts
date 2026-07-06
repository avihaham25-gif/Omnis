import { create } from 'zustand';
import type { ProcessedMessage, NumericAlias } from '@omnis/shared';

interface SidebarChat {
  roomId: string;
  subTopicName: string;
  superTopicName?: string;
}

interface SidebarStore {
  chats: SidebarChat[];
  activeChat: string | null;
  /** Per-room message history — key is roomId */
  chatMessages: Record<string, ProcessedMessage[]>;
  /** Per-room alias — key is roomId */
  chatAliases: Record<string, NumericAlias | null>;
  addChat: (roomId: string, subTopicName: string, superTopicName?: string) => void;
  removeChat: (roomId: string) => void;
  setActiveChat: (roomId: string | null) => void;
  addMessage: (roomId: string, message: ProcessedMessage) => void;
  setAlias: (roomId: string, alias: NumericAlias) => void;
}

export const useSidebarStore = create<SidebarStore>((set) => ({
  chats: [],
  activeChat: null,
  chatMessages: {},
  chatAliases: {},
  addChat: (roomId, subTopicName, superTopicName) =>
    set((state) => {
      if (state.chats.length >= 5) return state;
      if (state.chats.find((c) => c.roomId === roomId)) {
        return { activeChat: roomId };
      }
      return {
        chats: [...state.chats, { roomId, subTopicName, superTopicName }],
        activeChat: roomId,
        chatMessages: { ...state.chatMessages, [roomId]: [] },
        chatAliases: { ...state.chatAliases, [roomId]: null },
      };
    }),
  removeChat: (roomId) =>
    set((state) => {
      const { [roomId]: _msgs, ...restMessages } = state.chatMessages;
      const { [roomId]: _alias, ...restAliases } = state.chatAliases;
      return {
        chats: state.chats.filter((c) => c.roomId !== roomId),
        activeChat: state.activeChat === roomId ? null : state.activeChat,
        chatMessages: restMessages,
        chatAliases: restAliases,
      };
    }),
  setActiveChat: (roomId) => set({ activeChat: roomId }),
  addMessage: (roomId, message) =>
    set((state) => ({
      chatMessages: {
        ...state.chatMessages,
        [roomId]: [...(state.chatMessages[roomId] || []), message],
      },
    })),
  setAlias: (roomId, alias) =>
    set((state) => ({
      chatAliases: { ...state.chatAliases, [roomId]: alias },
    })),
}));
