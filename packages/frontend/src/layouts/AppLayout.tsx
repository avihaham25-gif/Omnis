import { Outlet, NavLink as RouterNavLink } from 'react-router-dom';
import { ReputationBar } from '../components/Reputation/ReputationBar';

/**
 * Main application layout.
 * Structure:
 * - Header: navigation (Heatmap / Rooms / Knowledge) + user reputation mini-bar
 * - Main: responsive content area (renders child route via <Outlet />)
 *
 * Responsive:
 * - Desktop: full header + content
 * - Mobile: compact header + full-width content
 *
 * RTL-ready: inherits dir="rtl" from index.html
 */
export function AppLayout() {
  return (
    <div className="flex flex-col min-h-screen bg-charcoal">
      {/* Header / Navigation Bar */}
      <header className="sticky top-0 z-50 glass border-b border-charcoal-50/20">
        <div className="flex items-center justify-between h-header px-4 max-w-7xl mx-auto">
          {/* Logo / Brand */}
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold text-accent-bright">שיח בין רעיונות</h1>
          </div>

          {/* Central Navigation */}
          <nav className="flex items-center gap-1" aria-label="ניווט ראשי">
            <NavLink to="/" end label="מפת חום" />
            <NavLink to="/rooms" label="חדרי דיון" />
            <NavLink to="/reports" label="מאגר ידע" />
          </nav>

          {/* User Reputation Mini-bar — live stars from ReputationBar (req 14.1, 14.3) */}
          <div className="flex items-center gap-2" aria-label="סרגל מוניטין">
            <ReputationBar size="sm" />
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}

/**
 * Navigation link component with active state styling.
 * Uses react-router-dom NavLink for proper active detection.
 */
function NavLink({ to, label, end }: { to: string; label: string; end?: boolean }) {
  return (
    <RouterNavLink
      to={to}
      end={end}
      className={({ isActive }) => `tab-btn ${isActive ? 'active' : ''}`}
    >
      {label}
    </RouterNavLink>
  );
}
