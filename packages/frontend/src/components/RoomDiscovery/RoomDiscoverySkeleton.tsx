/**
 * Loading skeleton for Room Discovery sections.
 */
export function RoomDiscoverySkeleton() {
  return (
    <div className="space-y-8 animate-pulse" aria-busy aria-label="טוען חדרים">
      {[0, 1].map((section) => (
        <div key={section} className="space-y-4">
          <div className="h-5 w-48 rounded bg-[#1a2744]" />
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {[0, 1, 2].map((card) => (
              <div
                key={card}
                className="rounded-xl p-4 h-[140px]"
                style={{
                  backgroundColor: 'rgba(26, 39, 68, 0.4)',
                  border: '1px solid rgba(59, 130, 246, 0.06)',
                }}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
