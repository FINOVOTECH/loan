import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useAuth } from '../lib/auth';
import { useShortcut } from '../lib/shortcuts';
import { ShortcutsHelp } from './ShortcutsHelp';
import { StatusBar } from './StatusBar';

// Each item carries its access-letter (Alt+letter). The first occurrence of that letter
// in the label is rendered underlined to match the Tally convention.
const navItems = [
  { to: '/dashboard',              label: 'Dashboard',        key: 'd' },
  { to: '/loans',                  label: 'Loans',            key: 'l' },
  { to: '/ledger',                 label: 'Ledger',           key: 'g' },   // G = General entry
  { to: '/alerts',                 label: 'Due Alerts',       key: 'u' },   // U = unpaid/due
  { to: '/reports/analytics',      label: 'Analytics',        key: 'a' },
  { to: '/reports/head-balances',  label: 'Head Balances',    key: 't' },   // T = Trial balance
  { to: '/reports/commission',     label: 'Commission Due',   key: 'c' },
  { to: '/masters/borrowers',      label: 'Borrowers',        key: 'b' },
  { to: '/masters/referrers',      label: 'Referrers',        key: 'r' },
  { to: '/masters/heads',          label: 'Account Heads',    key: 'h' },
  { to: '/settings',               label: 'Settings',         key: 's' },
] as const;

function underlineKey(label: string, key: string): React.ReactNode {
  const idx = label.toLowerCase().indexOf(key.toLowerCase());
  if (idx === -1) return label;
  return (
    <>
      {label.slice(0, idx)}
      <span className="underline underline-offset-2 decoration-2 decoration-brand-500 font-semibold">{label[idx]}</span>
      {label.slice(idx + 1)}
    </>
  );
}

export function Shell() {
  const { user, logout, isAdmin } = useAuth();
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const loc = useLocation();

  // Register Alt+letter shortcuts for each nav target.
  // We register them all unconditionally; they live for the Shell's lifetime.
  for (const it of navItems) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useShortcut(
      {
        key: it.key,
        alt: true,
        description: `Go to ${it.label}`,
        group: 'Navigate',
        handler: () => nav(it.to),
      },
      [it.to],
    );
  }
  // Esc on non-form pages returns to dashboard
  useShortcut(
    {
      key: 'Escape',
      description: 'Back to dashboard',
      group: 'Navigate',
      handler: () => {
        if (loc.pathname !== '/dashboard') nav('/dashboard');
      },
    },
    [loc.pathname],
  );
  // Quick logout
  useShortcut(
    { key: 'q', ctrl: true, description: 'Logout', group: 'Navigate', handler: logout },
    [],
  );

  return (
    <div className="min-h-screen flex flex-col md:flex-row pb-10 md:pb-8">
      {/* Mobile header */}
      <header className="md:hidden flex items-center justify-between p-3 bg-white border-b border-slate-200 sticky top-0 z-10">
        <button onClick={() => setOpen((v) => !v)} className="btn-secondary" aria-label="Toggle menu">☰</button>
        <div className="font-semibold">Loan Ledger</div>
        <button onClick={logout} className="btn-secondary text-xs">Logout</button>
      </header>

      {/* Sidebar */}
      <aside
        className={`${open ? 'block' : 'hidden'} md:block bg-white border-r border-slate-200 md:w-60 md:min-h-screen p-3`}
      >
        <div className="hidden md:flex items-center justify-between mb-4">
          <div className="font-semibold text-slate-800">Loan Ledger</div>
          <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-300 rounded text-[10px] font-mono text-slate-500">?</kbd>
        </div>
        <nav className="flex flex-col gap-1">
          {navItems.map((it) => (
            <NavLink
              key={it.to}
              to={it.to}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between px-3 py-2 rounded-md text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  isActive ? 'bg-brand-50 text-brand-700 font-medium' : 'text-slate-700 hover:bg-slate-100'
                }`
              }
            >
              <span>{underlineKey(it.label, it.key)}</span>
              <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-300 rounded text-[10px] font-mono text-slate-500">Alt+{it.key.toUpperCase()}</kbd>
            </NavLink>
          ))}
        </nav>
        <div className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500">
          <div className="truncate">{user?.email}</div>
          <div className="mt-0.5">
            <span className={`badge ${isAdmin ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>
              {user?.role}
            </span>
          </div>
          <button onClick={logout} className="hidden md:inline-flex mt-3 btn-secondary w-full">Logout <kbd className="ml-2 px-1 bg-white border border-slate-300 rounded text-[10px] font-mono">Ctrl+Q</kbd></button>
          <button onClick={() => nav('/change-password')} className="mt-2 btn-secondary w-full">Change password</button>
        </div>
      </aside>

      <main className="flex-1 p-4 md:p-6">
        <Outlet />
      </main>

      <ShortcutsHelp />
      <StatusBar />
    </div>
  );
}
