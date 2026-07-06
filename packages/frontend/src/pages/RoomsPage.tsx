import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DiscoverableRoom, RoomDiscoveryGroup } from '@omnis/shared';
import { TopicSection, RoomDiscoverySkeleton } from '../components/RoomDiscovery';
import { api } from '../services/api';
import { useSidebarStore } from '../stores/sidebar-store';
import { useSessionStore } from '../stores/session-store';

/**
 * Room Discovery — browse active chat rooms grouped by super-topic.
 */
export function RoomsPage() {
  const [groups, setGroups] = useState<RoomDiscoveryGroup[]>([]);
  const [totalRooms, setTotalRooms] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [topicFilter, setTopicFilter] = useState('');
  const addChat = useSidebarStore((s) => s.addChat);
  const sidebarChats = useSidebarStore((s) => s.chats);
  const chatAliases = useSidebarStore((s) => s.chatAliases);
  const currentRoomId = useSessionStore((s) => s.currentRoomId);

  const isRoomJoined = useCallback(
    (roomId: string) =>
      currentRoomId === roomId ||
      sidebarChats.some((c) => c.roomId === roomId) ||
      chatAliases[roomId] != null,
    [currentRoomId, sidebarChats, chatAliases],
  );

  const loadRooms = useCallback(() => {
    setIsLoading(true);
    setError(null);
    api.discoverRooms()
      .then((data) => {
        setGroups(data.groups);
        setTotalRooms(data.totalRooms);
      })
      .catch(() => setError('לא הצלחנו לטעון את חדרי הדיון. ודא שה-Backend רץ.'))
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  const filteredGroups = useMemo(() => {
    if (!topicFilter) return groups;
    return groups.filter((g) => g.superTopicId === topicFilter || g.superTopicName === topicFilter);
  }, [groups, topicFilter]);

  const visibleRoomCount = filteredGroups.reduce((sum, g) => sum + g.rooms.length, 0);

  const handleJoinRoom = useCallback(
    (room: DiscoverableRoom) => {
      addChat(room.id, room.subTopicName, room.superTopicName);
    },
    [addChat],
  );

  return (
    <div className="space-y-6 w-full">
      {/* Header */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white mb-1">גילוי חדרים</h1>
          <p className="text-sm text-slate-400">
            דיונים פעילים לפי נושא — בחר חדר והצטרף לשיחה
          </p>
        </div>
        {!isLoading && (
          <p className="text-sm text-slate-500">
            <span className="text-blue-400 font-medium">{visibleRoomCount}</span>
            {' '}חדרים פעילים
            {topicFilter ? ` · מסונן` : ''}
          </p>
        )}
      </div>

      {/* Topic filter pills */}
      {!isLoading && groups.length > 0 && (
        <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1">
          <button
            type="button"
            onClick={() => setTopicFilter('')}
            className={`shrink-0 px-3 py-1.5 text-xs rounded-lg transition-colors ${
              !topicFilter
                ? 'bg-[#1e3a5f] text-white border border-blue-500/20'
                : 'bg-[#0f1629] text-slate-400 border border-transparent hover:text-slate-200 hover:bg-[#1a2744]'
            }`}
          >
            הכל ({totalRooms})
          </button>
          {groups.map((group) => (
            <button
              key={group.superTopicId}
              type="button"
              onClick={() => setTopicFilter(group.superTopicId)}
              className={`shrink-0 px-3 py-1.5 text-xs rounded-lg transition-colors max-w-[200px] truncate ${
                topicFilter === group.superTopicId
                  ? 'bg-[#1e3a5f] text-white border border-blue-500/20'
                  : 'bg-[#0f1629] text-slate-400 border border-transparent hover:text-slate-200 hover:bg-[#1a2744]'
              }`}
            >
              {group.superTopicName} ({group.rooms.length})
            </button>
          ))}
        </div>
      )}

      {/* Error */}
      {error && (
        <div
          className="rounded-xl px-4 py-3 text-sm flex items-center justify-between gap-3"
          style={{
            backgroundColor: 'rgba(229, 62, 62, 0.1)',
            border: '1px solid rgba(229, 62, 62, 0.25)',
            color: '#fca5a5',
          }}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadRooms}
            className="shrink-0 text-xs px-3 py-1 rounded-md bg-red-500/20 hover:bg-red-500/30 transition-colors"
          >
            נסה שוב
          </button>
        </div>
      )}

      {/* Loading */}
      {isLoading && <RoomDiscoverySkeleton />}

      {/* Empty state */}
      {!isLoading && !error && visibleRoomCount === 0 && (
        <div
          className="rounded-xl py-16 px-6 text-center space-y-4"
          style={{
            backgroundColor: 'rgba(26, 39, 68, 0.35)',
            border: '1px solid rgba(59, 130, 246, 0.08)',
          }}
        >
          <p className="text-slate-400 text-sm">
            {topicFilter
              ? 'אין חדרים פעילים בנושא זה כרגע.'
              : 'אין חדרי דיון פעילים כרגע.'}
          </p>
          <p className="text-xs text-slate-500">
            צור חדר חדש מהסרגל הצדדי, או גלה נושאים חמים במפת החום.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Link
              to="/heatmap"
              className="text-xs font-medium px-4 py-2 rounded-lg transition-colors"
              style={{
                backgroundColor: 'rgba(59, 130, 246, 0.12)',
                color: '#93c5fd',
                border: '1px solid rgba(59, 130, 246, 0.15)',
              }}
            >
              מפת חום
            </Link>
          </div>
        </div>
      )}

      {/* Grouped room sections */}
      {!isLoading &&
        filteredGroups.map((group) => (
          <TopicSection
            key={group.superTopicId}
            group={group}
            isRoomJoined={isRoomJoined}
            onJoinRoom={handleJoinRoom}
          />
        ))}
    </div>
  );
}
