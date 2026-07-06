import { create } from 'zustand';
import type { NumericAlias, ProcessedMessage, SystemPrompt } from '@omnis/shared';

interface RoomState {
  participants: NumericAlias[];
  messages: ProcessedMessage[];
  systemPrompt: SystemPrompt | null;
  activeVote: { voteId: string; status: string } | null;
  roomStatus: 'active' | 'voting' | 'closing' | null;
  myAlias: NumericAlias | null;
  baselineAssumptionsId: string | null;
  superTopicName: string | null;
  subTopicName: string | null;

  // Actions
  setParticipants: (participants: NumericAlias[]) => void;
  setMessages: (messages: ProcessedMessage[]) => void;
  addMessage: (message: ProcessedMessage) => void;
  setSystemPrompt: (prompt: SystemPrompt) => void;
  setActiveVote: (vote: { voteId: string; status: string } | null) => void;
  setRoomStatus: (status: 'active' | 'voting' | 'closing' | null) => void;
  setMyAlias: (alias: NumericAlias | null) => void;
  setBaselineAssumptionsId: (id: string | null) => void;
  setTopicNames: (superTopicName: string, subTopicName: string) => void;
  addParticipant: (alias: NumericAlias) => void;
  removeParticipant: (alias: NumericAlias) => void;
  resetRoom: () => void;
}

export const useRoomStore = create<RoomState>((set) => ({
  participants: [],
  messages: [],
  systemPrompt: null,
  activeVote: null,
  roomStatus: null,
  myAlias: null,
  baselineAssumptionsId: null,
  superTopicName: null,
  subTopicName: null,

  setParticipants: (participants) => set({ participants }),
  setMessages: (messages) => set({ messages }),
  addMessage: (message) => set((state) => ({ messages: [...state.messages, message] })),
  setSystemPrompt: (prompt) => set({ systemPrompt: prompt }),
  setActiveVote: (vote) => set({ activeVote: vote }),
  setRoomStatus: (status) => set({ roomStatus: status }),
  setMyAlias: (alias) => set({ myAlias: alias }),
  setBaselineAssumptionsId: (id) => set({ baselineAssumptionsId: id }),
  setTopicNames: (superTopicName, subTopicName) => set({ superTopicName, subTopicName }),
  addParticipant: (alias) =>
    set((state) => ({
      participants: state.participants.includes(alias)
        ? state.participants
        : [...state.participants, alias],
    })),
  removeParticipant: (alias) =>
    set((state) => ({
      participants: state.participants.filter((a) => a !== alias),
    })),
  resetRoom: () =>
    set({
      participants: [],
      messages: [],
      systemPrompt: null,
      activeVote: null,
      roomStatus: null,
      myAlias: null,
      baselineAssumptionsId: null,
      superTopicName: null,
      subTopicName: null,
    }),
}));
