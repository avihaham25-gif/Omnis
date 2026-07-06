import { Link } from 'react-router-dom';
import type { DiscoverableRoom } from '@omnis/shared';

interface RoomCardProps {
  room: DiscoverableRoom;
  accentDot: string;
  isJoined: boolean;
  onJoin: (room: DiscoverableRoom) => void;
}

const STATUS_LABELS: Record<DiscoverableRoom['status'], string> = {
  active: 'פעיל',
  voting: 'הצבעה',
  closing: 'נסגר',
};

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return 'עכשיו';
  if (minutes < 60) return `לפני ${minutes} דק׳`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `לפני ${hours} שע׳`;
  const days = Math.floor(hours / 24);
  return `לפני ${days} ימים`;
}

/**
 * Single discoverable room card — sub-topic, prompt preview, occupancy.
 */
export function RoomCard({ room, accentDot, isJoined, onJoin }: RoomCardProps) {
  const occupancyPercent = Math.round((room.participantCount / room.maxParticipants) * 100);
  const isNearlyFull = room.participantCount >= room.maxParticipants - 1;

  return (
    <Link
      to={`/rooms/${room.id}`}
      onClick={() => onJoin(room)}
      className="group relative block rounded-xl p-4 transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/40"
      style={{
        backgroundColor: 'rgba(26, 39, 68, 0.55)',
        border: '1px solid rgba(59, 130, 246, 0.1)',
      }}
      aria-label={isJoined ? `חזור לחדר ${room.subTopicName}` : `להצטרפות לחדר ${room.subTopicName}`}
    >
      <div
        className="absolute inset-0 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"
        style={{
          boxShadow: '0 8px 32px rgba(59, 130, 246, 0.08)',
        }}
      />

      <div className="relative space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="shrink-0 w-2 h-2 rounded-full mt-1"
              style={{ backgroundColor: accentDot }}
              aria-hidden
            />
            <h3 className="text-sm font-semibold text-white truncate group-hover:text-blue-100 transition-colors">
              {room.subTopicName}
            </h3>
          </div>
          <span
            className={`shrink-0 text-[10px] font-medium px-2 py-0.5 rounded-full ${
              room.status === 'voting'
                ? 'bg-amber-500/15 text-amber-300'
                : room.status === 'closing'
                  ? 'bg-red-500/15 text-red-300'
                  : 'bg-emerald-500/15 text-emerald-300'
            }`}
          >
            {STATUS_LABELS[room.status]}
          </span>
        </div>

        {room.promptPreview && (
          <p className="text-xs text-slate-400 leading-relaxed line-clamp-2 min-h-[2.5rem]">
            {room.promptPreview}
            {room.promptPreview.length >= 100 ? '…' : ''}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <span>{room.participantCount}/{room.maxParticipants} משתתפים</span>
            <span aria-hidden>·</span>
            <span>{formatRelativeTime(room.createdAt)}</span>
          </div>
          {isJoined ? (
            <span className="text-[11px] font-medium text-emerald-400">אתה בפנים</span>
          ) : (
            <span
              className={`text-[11px] font-medium transition-colors ${
                isNearlyFull ? 'text-amber-400' : 'text-blue-400 group-hover:text-blue-300'
              }`}
            >
              {isNearlyFull ? 'כמעט מלא' : 'להצטרפות ←'}
            </span>
          )}
        </div>

        <div className="h-1 rounded-full bg-[#0f1629] overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${occupancyPercent}%`,
              background: isNearlyFull
                ? 'linear-gradient(90deg, #f59e0b, #ef4444)'
                : 'linear-gradient(90deg, #3b82f6, #10b981)',
            }}
          />
        </div>
      </div>
    </Link>
  );
}
