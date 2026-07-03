import { BrowserRouter, Routes, Route, useParams } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout';
import { KnowledgePage } from './pages/KnowledgePage';
import { HeatmapCanvas } from './components/Heatmap/HeatmapCanvas';
import { TrendsSection } from './components/Dashboard/TrendsSection';
import { ChatRoom } from './components/ChatRoom/ChatRoom';
import { useSession } from './hooks/useSession';
import { useHeatmap } from './hooks/useHeatmap';
import { useRoom } from './hooks/useRoom';

/**
 * All discussion categories.
 */
const ALL_CATEGORIES = [
  'מדעי הטבע', 'מתמטיקה', 'הנדסה', 'כלכלה', 'פסיכולוגיה',
  'מדעי החברה', 'מדעי המדינה', 'מדעי הרוח', 'אומנויות', 'מדעי הסביבה', 'רפואה',
];

/**
 * Dashboard page — horizontal topic cards + filtered trends feed.
 */
function DashboardPage() {
  return (
    <div className="space-y-8 max-w-[1400px] mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white mb-1">דשבורד</h1>
        <p className="text-sm text-slate-400">עדכונים, נושאים פעילים וכרטיסי תוכן</p>
      </div>

      {/* Horizontal scrollable category cards */}
      <div className="relative">
        <div className="flex gap-3 overflow-x-auto scrollbar-hide pb-2 scroll-smooth" style={{ scrollSnapType: 'x mandatory' }}>
          {ALL_CATEGORIES.map((topic) => (
            <div
              key={topic}
              className="shrink-0 w-[180px] rounded-xl p-4 transition-all hover:scale-[1.03] cursor-pointer"
              style={{
                backgroundColor: 'rgba(26, 39, 68, 0.6)',
                border: '1px solid rgba(59, 130, 246, 0.1)',
                scrollSnapAlign: 'start',
              }}
            >
              <h3 className="text-sm font-semibold text-white mb-2">{topic}</h3>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span>3 חדרים</span>
                <span>·</span>
                <span>12 משתתפים</span>
              </div>
              <div className="mt-2.5 h-1 rounded-full bg-[#0f1629] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-500 to-emerald-500"
                  style={{ width: `${Math.floor(Math.random() * 60 + 30)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Live trends from API (with built-in filter bar) */}
      <TrendsSection />
    </div>
  );
}

/**
 * Heatmap page — loads initial data and subscribes to live updates.
 */
function HeatmapPage() {
  useHeatmap();
  return (
    <div>
      <h1 className="text-xl font-semibold text-accent-bright mb-4">מפת חום</h1>
      <HeatmapCanvas />
    </div>
  );
}

/**
 * Rooms list page.
 */
function RoomsPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-accent-bright">חדרי דיון</h1>
      <p className="text-accent-dim text-sm">
        בחר נושא ממפת החום כדי להצטרף לדיון פעיל, או צור חדר חדש.
      </p>
    </div>
  );
}

/**
 * Chat room page — full page view.
 */
function ChatRoomPage() {
  const { id } = useParams<{ id: string }>();
  useRoom(id ?? '');
  return <ChatRoom />;
}

/**
 * AppRoot — initializes session + WebSocket before rendering routes.
 */
function AppRoot() {
  useSession();
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/heatmap" element={<HeatmapPage />} />
        <Route path="/rooms" element={<RoomsPage />} />
        <Route path="/rooms/:id" element={<ChatRoomPage />} />
        <Route path="/reports" element={<KnowledgePage />} />
      </Route>
    </Routes>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AppRoot />
    </BrowserRouter>
  );
}

export default App;
