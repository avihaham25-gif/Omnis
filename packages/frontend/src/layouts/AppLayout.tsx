import { useState } from 'react';
import { Outlet, NavLink as RouterNavLink, useNavigate } from 'react-router-dom';
import { ReputationBar } from '../components/Reputation/ReputationBar';
import { CreateRoom } from '../components/ChatRoom/CreateRoom';
import { SidebarChatPanel } from '../components/ChatRoom/SidebarChatPanel';
import { useSidebarStore } from '../stores/sidebar-store';
import { api } from '../services/api';
import { getStoredSessionToken, setSessionTokenEverywhere } from '../stores/session-store';

/**
 * Main application layout:
 * - Header: brand (right) + navigation (center) + reputation (left)
 * - Sidebar: chat only (no nav)
 * - Main: wide content area
 */
export function AppLayout() {
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const navigate = useNavigate();

  const { chats, activeChat, addChat, removeChat, setActiveChat } = useSidebarStore();

  const handleCreateRoom = async (prompt: { clauses: { content: string }[] }, topic: string, subTopic: string) => {
    setCreateError(null);
    setIsCreating(true);

    try {
      // Validate that both topic and sub-topic are selected
      if (!topic || !subTopic.trim()) {
        throw new Error('יש לבחור נושא ותת-נושא לפני יצירת חדר');
      }

      let token = getStoredSessionToken();
      if (!token) {
        const session = await api.createSession();
        token = session.token;
        setSessionTokenEverywhere(token);
      }

      // Resolve the user's selected topic + sub-topic into a real sub_topic_id
      const { subTopicId } = await api.resolveTopic(topic, subTopic.trim());
      const room = await api.createRoom(subTopicId, prompt) as { id: string };
      setShowCreateRoom(false);
      setIsCreating(false);
      addChat(room.id, subTopic.trim() || topic, topic);
    } catch (err) {
      setIsCreating(false);
      const message = err instanceof Error ? err.message : 'שגיאה ביצירת החדר';
      setCreateError(`לא הצלחנו ליצור את החדר: ${message}. ודא שה-Backend רץ.`);
      console.error('[CreateRoom] Failed:', err);
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-[#0a0e1a]">
      {/* ═══════════════ HEADER ═══════════════ */}
      <header
        className="fixed top-0 left-0 right-0 z-50 border-b"
        style={{
          backgroundColor: 'rgba(15, 22, 41, 0.92)',
          backdropFilter: 'blur(12px)',
          borderColor: 'rgba(59, 130, 246, 0.08)',
        }}
      >
        <div className="flex items-center justify-between h-14 px-6">
          {/* Left: Reputation */}
          <div className="flex items-center gap-3 shrink-0" aria-label="סרגל מוניטין">
            <ReputationBar size="sm" />
          </div>

          {/* Center: Navigation */}
          <nav className="flex items-center gap-1" aria-label="ניווט ראשי">
            <HeaderNavLink to="/" end label="דשבורד" />
            <HeaderNavLink to="/heatmap" label="מפת חום" />
            <HeaderNavLink to="/rooms" label="חדרי דיון" />
            <HeaderNavLink to="/reports" label="מאגר הידע" />
          </nav>

          {/* Right: Brand */}
          <div className="flex flex-col items-end shrink-0">
            <h1 className="text-xl font-bold text-white tracking-wide">Omnis</h1>
            <p className="text-[10px] text-slate-500 leading-tight">Ideas exchanging, not people</p>
          </div>
        </div>
      </header>

      {/* ═══════════════ BODY ═══════════════ */}
      <div className="flex flex-1 pt-14">
        {/* ─── Sidebar — Chat Only ─── */}
        <aside
          className="fixed top-14 left-0 bottom-0 w-[320px] z-40 flex flex-col"
          style={{
            backgroundColor: 'rgba(15, 22, 41, 0.88)',
            borderRight: '1px solid rgba(59, 130, 246, 0.08)',
          }}
          aria-label="סרגל צד צ'אט"
        >
          {/* Chat header */}
          <div
            className="flex items-center justify-between px-4 py-3"
            style={{ borderBottom: '1px solid rgba(59, 130, 246, 0.06)' }}
          >
            <span className="text-sm font-medium text-slate-300">צ'אטים פעילים</span>
            <button
              onClick={() => setShowCreateRoom(true)}
              className="px-3 py-1.5 text-xs font-medium rounded-md transition-colors"
              style={{
                backgroundColor: 'rgba(59, 130, 246, 0.12)',
                color: '#93c5fd',
                border: '1px solid rgba(59, 130, 246, 0.15)',
              }}
              aria-label="צור צ'אט חדש"
            >
              + צ׳אט חדש
            </button>
          </div>

          {/* Chat Tabs */}
          {chats.length > 0 && (
            <div
              className="flex flex-wrap gap-1 px-3 py-2"
              style={{ borderBottom: '1px solid rgba(59, 130, 246, 0.06)' }}
            >
              {chats.map((chat) => (
                <button
                  key={chat.roomId}
                  onClick={() => setActiveChat(chat.roomId)}
                  className={`group flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors max-w-[130px] ${
                    activeChat === chat.roomId
                      ? 'bg-[#1e3a5f] text-white'
                      : 'bg-[#0f1629] text-slate-400 hover:bg-[#1a2744] hover:text-slate-200'
                  }`}
                  title={chat.subTopicName}
                >
                  <span className="truncate">{chat.subTopicName}</span>
                  <span
                    role="button"
                    aria-label={`סגור ${chat.subTopicName}`}
                    onClick={(e) => { e.stopPropagation(); removeChat(chat.roomId); }}
                    className="text-slate-500 hover:text-red-400 text-[10px] shrink-0"
                  >
                    ✕
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Chat panels */}
          {chats.length === 0 ? (
            <div className="flex-1 flex items-center justify-center px-4">
              <p className="text-sm text-slate-600 text-center">אין צ'אטים פעילים</p>
            </div>
          ) : (
            <>
              {chats.map((chat) => (
                <div
                  key={chat.roomId}
                  className="flex-1 min-h-0"
                  style={{ display: activeChat === chat.roomId ? 'flex' : 'none', flexDirection: 'column' }}
                >
                  <SidebarChatPanel roomId={chat.roomId} />
                </div>
              ))}
              {!activeChat && (
                <div className="flex-1 flex items-center justify-center px-4">
                  <p className="text-sm text-slate-600 text-center">בחר צ'אט מהלשוניות</p>
                </div>
              )}
            </>
          )}
        </aside>

        {/* ─── Main Content ─── */}
        <main
          className="flex-1 min-h-[calc(100vh-3.5rem)] py-5 px-5"
          style={{ marginLeft: '340px', maxWidth: 'calc(100vw - 360px)' }}
          aria-label="תוכן ראשי"
        >
          <div className="w-full">
            <Outlet />
          </div>
        </main>
      </div>

      {/* ═══════════════ Create Room Modal ═══════════════ */}
      {showCreateRoom && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0a0e1a]/90 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 w-full max-w-2xl mx-4">
            {createError && (
              <div className="w-full px-4 py-3 bg-consensus-low/20 border border-consensus-low/40 rounded-lg text-sm text-consensus-low">
                {createError}
              </div>
            )}
            {isCreating && (
              <div className="w-full px-4 py-3 bg-surface-light rounded-lg text-sm text-accent-muted animate-pulse text-center">
                יוצר חדר דיון...
              </div>
            )}
            <CreateRoom
              onSubmit={handleCreateRoom}
              onCancel={() => { setShowCreateRoom(false); setCreateError(null); }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Header navigation link — horizontal, centered.
 */
function HeaderNavLink({ to, label, end }: { to: string; label: string; end?: boolean }) {
  return (
    <RouterNavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `px-4 py-2 text-sm rounded-lg transition-colors ${
          isActive
            ? 'bg-[#1a2744] text-white font-medium'
            : 'text-slate-400 hover:text-white hover:bg-[#1a2744]/40'
        }`
      }
    >
      {label}
    </RouterNavLink>
  );
}
