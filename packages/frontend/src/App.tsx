import { BrowserRouter, Routes, Route, useParams } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout';
import { KnowledgePage } from './pages/KnowledgePage';
import { HeatmapCanvas } from './components/Heatmap/HeatmapCanvas';
import { ChatRoom } from './components/ChatRoom/ChatRoom';
import { useSession } from './hooks/useSession';
import { useHeatmap } from './hooks/useHeatmap';
import { useRoom } from './hooks/useRoom';

/**
 * Heatmap page — loads initial data and subscribes to live updates.
 * Requirements: 9.1, 9.4, 10.1, 10.2, 10.3
 */
function HeatmapPage() {
  useHeatmap(); // Fetches data + subscribes to WebSocket
  return (
    <div>
      <h1 className="text-xl font-semibold text-accent-bright mb-4">מפת חום</h1>
      <HeatmapCanvas />
    </div>
  );
}

/**
 * Rooms list page — entry point for browsing/creating rooms.
 * Requirements: 5.1
 */
function RoomsPage() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-accent-bright">חדרי דיון</h1>
      </div>
      <p className="text-accent-dim text-sm">
        בחר נושא ממפת החום כדי להצטרף לדיון פעיל, או צור חדר חדש.
      </p>
    </div>
  );
}

/**
 * Chat room page — automatically joins on mount, leaves on unmount.
 * Requirements: 5.1, 7.1, 8.1, 8.2
 */
function ChatRoomPage() {
  const { id } = useParams<{ id: string }>();
  useRoom(id ?? ''); // Joins on mount, leaves on unmount
  return <ChatRoom />;
}

/**
 * AppRoot — initializes session + WebSocket before rendering routes.
 * useSession must live here (inside BrowserRouter context is fine since
 * it doesn't use router hooks itself).
 *
 * Requirements: 1.1, 2.1
 */
function AppRoot() {
  useSession(); // Creates/restores session → connects WebSocket
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<HeatmapPage />} />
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
