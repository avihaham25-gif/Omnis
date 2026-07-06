import type { RoomDiscoveryGroup } from '@omnis/shared';
import { RoomCard } from './RoomCard';
import { accentForTopic } from './topic-colors';

interface TopicSectionProps {
  group: RoomDiscoveryGroup;
  isRoomJoined: (roomId: string) => boolean;
  onJoinRoom: (room: RoomDiscoveryGroup['rooms'][number]) => void;
}

/**
 * Super-topic section with a responsive grid of room cards.
 */
export function TopicSection({ group, isRoomJoined, onJoinRoom }: TopicSectionProps) {
  const accent = accentForTopic(group.superTopicId);

  return (
    <section className="space-y-4" aria-label={`נושא: ${group.superTopicName}`}>
      <div
        className="flex items-center gap-3 pb-1"
        style={{ borderBottom: `1px solid ${accent.border}` }}
      >
        <span
          className="w-1 h-6 rounded-full shrink-0"
          style={{ backgroundColor: accent.dot }}
          aria-hidden
        />
        <div className="flex items-baseline gap-2 min-w-0 flex-1">
          <h2 className="text-base font-semibold text-white truncate">
            {group.superTopicName}
          </h2>
          <span className="text-xs text-slate-500 shrink-0">
            {group.rooms.length} {group.rooms.length === 1 ? 'חדר' : 'חדרים'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {group.rooms.map((room) => (
          <RoomCard
            key={room.id}
            room={room}
            accentDot={accent.dot}
            isJoined={isRoomJoined(room.id)}
            onJoin={onJoinRoom}
          />
        ))}
      </div>
    </section>
  );
}
