import { describe, it, expect, beforeEach } from 'vitest';
import { useSessionStore } from '../src/stores/session-store';
import { useRoomStore } from '../src/stores/room-store';
import { useReputationStore } from '../src/stores/reputation-store';
import { useHeatmapStore } from '../src/stores/heatmap-store';

describe('Session Store', () => {
  beforeEach(() => {
    useSessionStore.getState().clearSession();
  });

  it('should set and get session token', () => {
    useSessionStore.getState().setSessionToken('test-token');
    expect(useSessionStore.getState().sessionToken).toBe('test-token');
  });

  it('should add active rooms (max 5)', () => {
    const store = useSessionStore.getState();
    store.addActiveRoom('r1');
    store.addActiveRoom('r2');
    expect(useSessionStore.getState().activeRooms).toEqual(['r1', 'r2']);
  });

  it('should not exceed 5 active rooms', () => {
    const store = useSessionStore.getState();
    for (let i = 0; i < 7; i++) store.addActiveRoom(`r${i}`);
    expect(useSessionStore.getState().activeRooms.length).toBeLessThanOrEqual(5);
  });

  it('should not add duplicate rooms', () => {
    useSessionStore.getState().addActiveRoom('r1');
    useSessionStore.getState().addActiveRoom('r1');
    expect(useSessionStore.getState().activeRooms).toEqual(['r1']);
  });

  it('should remove active room and clear currentRoomId if matching', () => {
    useSessionStore.getState().addActiveRoom('r1');
    useSessionStore.getState().setCurrentRoom('r1');
    useSessionStore.getState().removeActiveRoom('r1');
    expect(useSessionStore.getState().activeRooms).toEqual([]);
    expect(useSessionStore.getState().currentRoomId).toBeNull();
  });

  it('should not clear currentRoomId when removing a different room', () => {
    useSessionStore.getState().addActiveRoom('r1');
    useSessionStore.getState().addActiveRoom('r2');
    useSessionStore.getState().setCurrentRoom('r1');
    useSessionStore.getState().removeActiveRoom('r2');
    expect(useSessionStore.getState().currentRoomId).toBe('r1');
  });
});

describe('Room Store', () => {
  beforeEach(() => {
    useRoomStore.getState().resetRoom();
  });

  it('should add messages', () => {
    useRoomStore.getState().addMessage({
      content: 'Hello',
      senderAlias: 1,
      processingType: 'transformed',
      timestamp: new Date(),
    });
    expect(useRoomStore.getState().messages).toHaveLength(1);
  });

  it('should add and remove participants', () => {
    useRoomStore.getState().addParticipant(1);
    useRoomStore.getState().addParticipant(3);
    expect(useRoomStore.getState().participants).toEqual([1, 3]);
    useRoomStore.getState().removeParticipant(1);
    expect(useRoomStore.getState().participants).toEqual([3]);
  });

  it('should not add duplicate participants', () => {
    useRoomStore.getState().addParticipant(2);
    useRoomStore.getState().addParticipant(2);
    expect(useRoomStore.getState().participants).toEqual([2]);
  });

  it('should set room status', () => {
    useRoomStore.getState().setRoomStatus('voting');
    expect(useRoomStore.getState().roomStatus).toBe('voting');
  });

  it('should reset room state', () => {
    useRoomStore.getState().addMessage({
      content: 'Test',
      senderAlias: 2,
      processingType: 'transformed',
      timestamp: new Date(),
    });
    useRoomStore.getState().setMyAlias(3);
    useRoomStore.getState().resetRoom();
    expect(useRoomStore.getState().messages).toEqual([]);
    expect(useRoomStore.getState().participants).toEqual([]);
    expect(useRoomStore.getState().myAlias).toBeNull();
  });
});

describe('Reputation Store', () => {
  beforeEach(() => {
    useReputationStore.setState({ profile: null, breakdown: null, selectedDomain: null });
  });

  it('should set profile', () => {
    const profile = { stars: [], overallScore: 50 };
    useReputationStore.getState().setProfile(profile);
    expect(useReputationStore.getState().profile).toEqual(profile);
  });

  it('should update star intensity for a domain', () => {
    const profile = {
      stars: [{ domain: 'test', color: '#fff', intensity: 0.5, score: 50 }],
      overallScore: 50,
    };
    useReputationStore.getState().setProfile(profile);
    useReputationStore.getState().updateStarIntensity('test', 0.8);
    expect(useReputationStore.getState().profile?.stars[0].intensity).toBe(0.8);
  });

  it('should not modify other stars when updating one', () => {
    const profile = {
      stars: [
        { domain: 'a', color: '#aaa', intensity: 0.3, score: 30 },
        { domain: 'b', color: '#bbb', intensity: 0.5, score: 50 },
      ],
      overallScore: 40,
    };
    useReputationStore.getState().setProfile(profile);
    useReputationStore.getState().updateStarIntensity('a', 0.9);
    expect(useReputationStore.getState().profile?.stars[1].intensity).toBe(0.5);
  });

  it('should set selected domain', () => {
    useReputationStore.getState().setSelectedDomain('geopolitics');
    expect(useReputationStore.getState().selectedDomain).toBe('geopolitics');
  });
});

describe('Heatmap Store', () => {
  beforeEach(() => {
    useHeatmapStore.setState({
      heatmapState: null,
      selectedSuperTopic: null,
      hoveredSubTopic: null,
      isLoading: false,
    });
  });

  it('should set heatmap state', () => {
    const state = { superTopics: [] };
    useHeatmapStore.getState().setHeatmapState(state);
    expect(useHeatmapStore.getState().heatmapState).toEqual(state);
  });

  it('should trigger pulse on a sub-topic', () => {
    useHeatmapStore.getState().setHeatmapState({
      superTopics: [
        {
          id: 'st1',
          name: 'Test',
          subTopics: [
            { id: 'sub1', name: 'Sub', size: 5, saturation: 0.5, isPulsing: false, activeUsers: 3, openRooms: 2 },
          ],
        },
      ],
    });
    useHeatmapStore.getState().triggerPulse('sub1');
    const bubble = useHeatmapStore.getState().heatmapState?.superTopics[0].subTopics[0];
    expect(bubble?.isPulsing).toBe(true);
  });

  it('should update bubble properties', () => {
    useHeatmapStore.getState().setHeatmapState({
      superTopics: [
        {
          id: 'st1',
          name: 'Test',
          subTopics: [
            { id: 'sub1', name: 'Sub', size: 5, saturation: 0.5, isPulsing: false, activeUsers: 3, openRooms: 2 },
          ],
        },
      ],
    });
    useHeatmapStore.getState().updateBubble('sub1', { saturation: 0.9, size: 10 });
    const bubble = useHeatmapStore.getState().heatmapState?.superTopics[0].subTopics[0];
    expect(bubble?.saturation).toBe(0.9);
    expect(bubble?.size).toBe(10);
  });

  it('should set selected super topic', () => {
    useHeatmapStore.getState().setSelectedSuperTopic('st1');
    expect(useHeatmapStore.getState().selectedSuperTopic).toBe('st1');
  });

  it('should set loading state', () => {
    useHeatmapStore.getState().setLoading(true);
    expect(useHeatmapStore.getState().isLoading).toBe(true);
  });
});
