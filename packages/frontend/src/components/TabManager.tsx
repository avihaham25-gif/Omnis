import { useNavigate } from 'react-router-dom';

interface Tab {
  roomId: string;
  subTopicName: string;
}

interface TabManagerProps {
  tabs: Tab[];
  activeRoomId?: string;
  onClose?: (roomId: string) => void;
  maxTabs?: number;
}

/**
 * Tab Manager Component — switches between active chat rooms.
 *
 * Design: Flat design (Polymarket-style), positioned in the header area.
 * Each tab shows the sub-topic name of the room for quick identification.
 *
 * BEHAVIOR:
 * - Click tab → navigate to /rooms/:id (URL updates)
 * - Close button → removes tab (triggers leave-room)
 * - Max 5 tabs — shows error when limit reached
 * - Active tab has visual indicator (bottom border + brighter text)
 */
export function TabManager({ tabs, activeRoomId, onClose, maxTabs = 5 }: TabManagerProps) {
  const navigate = useNavigate();

  const handleTabClick = (roomId: string) => {
    navigate(`/rooms/${roomId}`);
  };

  const handleClose = (e: React.MouseEvent, roomId: string) => {
    e.stopPropagation();
    onClose?.(roomId);
  };

  return (
    <div
      className="flex items-center gap-1 h-tabs overflow-x-auto px-2"
      role="tablist"
      aria-label="חדרי דיון פעילים"
    >
      {tabs.slice(0, maxTabs).map((tab) => {
        const isActive = tab.roomId === activeRoomId;

        return (
          <button
            key={tab.roomId}
            role="tab"
            aria-selected={isActive}
            className={`
              group relative flex items-center gap-2 px-3 py-1 text-sm rounded-md
              transition-all duration-200 min-w-[100px] max-w-[180px]
              ${isActive
                ? 'bg-surface-light text-accent-bright border-b-2 border-accent-dim'
                : 'text-accent-muted hover:text-accent hover:bg-surface-hover'
              }
            `}
            onClick={() => handleTabClick(tab.roomId)}
            title={tab.subTopicName}
          >
            <span className="text-truncate flex-1 text-start">{tab.subTopicName}</span>

            {/* Close button */}
            {onClose && (
              <span
                role="button"
                aria-label={`סגור ${tab.subTopicName}`}
                className="text-accent-dim hover:text-accent text-xs opacity-0 group-hover:opacity-100 transition-opacity ml-1"
                onClick={(e) => handleClose(e, tab.roomId)}
              >
                ✕
              </span>
            )}
          </button>
        );
      })}

      {/* Tab limit indicator */}
      {tabs.length >= maxTabs && (
        <span className="text-xs text-consensus-low px-2 whitespace-nowrap" role="alert">
          {tabs.length}/{maxTabs} חוצצים
        </span>
      )}

      {/* Empty state */}
      {tabs.length === 0 && (
        <span className="text-xs text-accent-dim px-2">אין חדרים פעילים</span>
      )}
    </div>
  );
}

/**
 * Error message shown when user tries to open a 6th tab.
 * Displayed as a card-style alert with red accent.
 */
export function TabLimitError({ maxTabs = 5 }: { maxTabs?: number }) {
  return (
    <div
      className="card px-4 py-3 border-consensus-low/50 text-sm text-consensus-low"
      role="alert"
    >
      לא ניתן לפתוח יותר מ-{maxTabs} חוצצים במקביל. סגור חדר קיים כדי להצטרף לחדר חדש.
    </div>
  );
}
