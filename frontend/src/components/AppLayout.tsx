// Signed-in page frame: the header across the top, then a navigation sidebar (desktop) beside the page.
// On phones the links move to a bottom tab bar.
// The links depend on the user's role (signer vs FSL Teacher/admin).
import type { ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import type { Role } from '../api/auth';
import { getUser } from '../lib/session';
import Header from './Header';

type NavItem = { to: string; label: string; icon: ReactNode };

const ICON = 'size-5 shrink-0';
const icons = {
  home: (
    <svg className={ICON} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  book: (
    <svg className={ICON} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path
        d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2V5zM4 19a2 2 0 012-2h13"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  chart: (
    <svg className={ICON} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  classes: (
    <svg className={ICON} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path
        d="M16 20v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 10a4 4 0 100-8 4 4 0 000 8zM22 20v-2a4 4 0 00-3-3.9M16 2.1a4 4 0 010 7.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
};

const SIGNER_NAV: NavItem[] = [
  { to: '/home', label: 'Home', icon: icons.home },
  { to: '/learn', label: 'Learn', icon: icons.book },
  { to: '/progress', label: 'My progress', icon: icons.chart },
];
const STAFF_NAV: NavItem[] = [{ to: '/teacher/classes', label: 'My classes', icon: icons.classes }];

const NAV: Record<Role, NavItem[]> = {
  learner: SIGNER_NAV,
  teacher: STAFF_NAV,
  admin: STAFF_NAV,
};
const ROLE_LABEL: Record<Role, string> = {
  learner: 'Signer',
  teacher: 'FSL Teacher',
  admin: 'Admin',
};

export default function AppLayout() {
  const user = getUser();
  // RequireAuth sits above this layout, so a user is always present; fall back to signer links just in case.
  const role: Role = user?.role ?? 'learner';
  const items = NAV[role];

  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <Header />
      <div className="flex flex-1">
        <aside className="hidden w-60 shrink-0 border-r border-line bg-white lg:block">
          <div className="sticky top-0 px-3 py-5">
            <p className="px-3 text-[11px] font-bold uppercase tracking-widest text-teal-brand">{ROLE_LABEL[role]}</p>
            <nav aria-label="Main" className="mt-3">
              <ul className="grid gap-1">
                {items.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-bold transition ${
                          isActive ? 'bg-teal-soft text-teal-brand' : 'text-muted hover:bg-surface hover:text-navy-900'
                        }`
                      }
                    >
                      {item.icon}
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </aside>

        {/* pb-16 keeps page content clear of the phone tab bar. */}
        <div className="min-w-0 flex-1 pb-16 lg:pb-0">
          <Outlet />
        </div>
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white lg:hidden">
        <ul className="flex">
          {items.map((item) => (
            <li key={item.to} className="flex-1">
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  `flex flex-col items-center gap-0.5 py-2 text-[11px] font-bold ${
                    isActive ? 'text-teal-brand' : 'text-muted hover:text-navy-900'
                  }`
                }
              >
                {item.icon}
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
