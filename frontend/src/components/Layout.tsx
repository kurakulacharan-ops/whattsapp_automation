import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { CalendarCheck, CalendarDays, Users, Share2, PanelLeftClose, PanelLeftOpen, LogOut, UserRoundCog, ClipboardCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/attendance', label: 'Attendance', icon: CalendarCheck },
  { to: '/employees', label: 'Attendance Participants', icon: Users },
];

const ROLE_LABEL = { super_admin: 'Admin', manual_team: 'Manual team', viewer: 'Viewer' } as const;

const todayLabel = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
}).format(new Date());

export function Layout() {
  const { logout, canManage, role } = useAuth();
  const navItems = canManage
    ? [...NAV_ITEMS, { to: '/coordinators', label: 'Project Co-Ordinators', icon: Share2 }, { to: '/coordinator-attendance', label: 'Coordinator Attendance', icon: ClipboardCheck }, { to: '/attendance-calendar', label: 'Holiday & Week-off Calendar', icon: CalendarDays }, { to: '/users', label: 'User access', icon: UserRoundCog }]
    : NAV_ITEMS;
  // "pinned" is the toggle-button state (persists until clicked again).
  // "hovered" is a temporary expand-on-hover while collapsed: pinned always
  // wins, hover only matters when not pinned.
  const [pinned, setPinned] = useState(() => window.innerWidth >= 1024);
  const [hovered, setHovered] = useState(false);
  // A click on the toggle disarms hover until the mouse leaves and returns.
  const [hoverArmed, setHoverArmed] = useState(true);
  const expanded = pinned || (hoverArmed && hovered);

  function togglePinned() {
    setPinned((p) => {
      const next = !p;
      if (!next) setHoverArmed(false);
      return next;
    });
  }

  return (
    <div className="flex min-h-screen" style={{ background: 'var(--color-surface)' }}>
      <aside
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => { setHovered(false); setHoverArmed(true); }}
        className="fixed left-0 top-0 z-40 flex h-screen shrink-0 flex-col transition-[width] duration-200 lg:sticky lg:z-30"
        style={{ width: expanded ? '16rem' : '4.5rem', background: 'linear-gradient(180deg, var(--color-navy) 0%, #0a1a35 100%)' }}
      >
        <div className="flex items-center gap-2 px-3 pt-4 pb-3" style={{ justifyContent: expanded ? 'space-between' : 'center' }}>
          {expanded && (
            <div className="rounded-xl bg-white px-3 py-1.5">
              <img src="/brand/bigv-logo-tight.png" alt="bigV telecom" className="h-9 w-auto" />
            </div>
          )}
          <button
            onClick={togglePinned}
            className="rounded-lg p-2 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
            title={pinned ? 'Collapse sidebar' : 'Pin sidebar open'}
            aria-label={pinned ? 'Collapse sidebar' : 'Pin sidebar open'}
          >
            {pinned ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 pt-2" aria-label="Main">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                title={item.label}
                className="relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors"
                style={({ isActive }) => ({
                  color: isActive ? '#fff' : 'rgb(255 255 255 / .68)',
                  background: isActive ? 'rgb(255 255 255 / .12)' : undefined,
                  justifyContent: expanded ? 'flex-start' : 'center',
                })}
              >
                {({ isActive }) => (
                  <>
                    {isActive && <span className="absolute left-[-0.75rem] top-2 bottom-2 w-1 rounded-r" style={{ background: 'var(--color-brand-green)' }} />}
                    <Icon size={19} className="shrink-0" />
                    {expanded && <span className="leading-tight">{item.label}</span>}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="px-3 pb-4 pt-2">
          {expanded && role && (
            <div className="mb-2 rounded-xl px-3 py-2 text-xs" style={{ background: 'rgb(255 255 255 / .07)', color: 'rgb(255 255 255 / .75)' }}>
              Signed in as <b className="text-white">{ROLE_LABEL[role]}</b>
            </div>
          )}
          <button
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-white/75 transition-colors hover:bg-white/10 hover:text-white"
            style={{ justifyContent: expanded ? 'flex-start' : 'center' }}
            title="Sign out"
          >
            <LogOut size={18} className="shrink-0" />
            {expanded && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      <div className="ml-[4.5rem] flex min-w-0 flex-1 flex-col lg:ml-0">
        <header
          className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b px-4 py-3 backdrop-blur sm:px-8"
          style={{ borderColor: 'var(--color-border)', background: 'rgb(255 255 255 / .85)' }}
        >
          <div>
            <div className="text-sm font-bold" style={{ color: 'var(--color-ink)' }}>Attendance Admin Console</div>
            <div className="text-xs" style={{ color: 'var(--color-ink-faint)' }}>{todayLabel} · IST</div>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold" style={{ background: 'var(--color-present-bg)', color: 'var(--color-present)' }}>
            <span className="live-dot h-2 w-2 rounded-full" style={{ background: 'var(--color-present)' }} />
            System online
          </div>
        </header>

        <main className="flex-1">
          <div className="mx-auto max-w-[1480px] px-4 py-6 sm:px-8 sm:py-8">
            <Outlet />
          </div>
        </main>

        <footer className="border-t px-8 py-3 text-center text-[11px]" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface-raised)', color: 'var(--color-ink-faint)' }}>
          Attendance Review AI Agent · © 2026 Big V Telecom · Internal Operations Tool
        </footer>
      </div>
    </div>
  );
}
