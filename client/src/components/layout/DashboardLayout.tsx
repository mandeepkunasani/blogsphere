import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import {
  BarChart3, Bell, Bookmark, FileText, Flag, FolderTree, Gauge, LayoutDashboard, LogOut, Mail, Menu, MessageSquare,
  PenLine, ScrollText, Settings, ShieldCheck, Tags, Users, X,
} from 'lucide-react';
import { useAuth, hasRole } from '@/stores/auth';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Avatar } from '@/components/ui/Avatar';
import { useLogout } from './UserMenu';
import { NotificationBell } from './NotificationBell';
import type { Role } from '@/lib/types';

type Item = { to: string; label: string; icon: typeof Gauge; role?: Role; end?: boolean };

const WRITER: Item[] = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/dashboard/articles', label: 'Articles', icon: FileText, role: 'AUTHOR' },
  { to: '/dashboard/analytics', label: 'Analytics', icon: BarChart3, role: 'AUTHOR' },
  { to: '/dashboard/comments', label: 'Comments', icon: MessageSquare, role: 'AUTHOR' },
  { to: '/dashboard/followers', label: 'Followers', icon: Users },
  { to: '/dashboard/bookmarks', label: 'Bookmarks', icon: Bookmark },
  { to: '/dashboard/notifications', label: 'Notifications', icon: Bell },
  { to: '/dashboard/settings', label: 'Settings', icon: Settings },
];

const ADMIN: Item[] = [
  { to: '/admin', label: 'Overview', icon: Gauge, end: true },
  { to: '/admin/moderation', label: 'Article review', icon: ShieldCheck },
  { to: '/admin/comments', label: 'Comments', icon: MessageSquare },
  { to: '/admin/reports', label: 'Reports', icon: Flag },
  { to: '/admin/users', label: 'Users', icon: Users, role: 'ADMIN' },
  { to: '/admin/categories', label: 'Categories', icon: FolderTree, role: 'ADMIN' },
  { to: '/admin/tags', label: 'Tags', icon: Tags, role: 'ADMIN' },
  { to: '/admin/newsletter', label: 'Newsletter', icon: Mail, role: 'ADMIN' },
  { to: '/admin/audit', label: 'Audit log', icon: ScrollText, role: 'ADMIN' },
];

export function DashboardLayout({ area }: { area: 'writer' | 'admin' }) {
  const user = useAuth((s) => s.user)!;
  const logout = useLogout();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const items = (area === 'admin' ? ADMIN : WRITER).filter((i) => !i.role || hasRole(user, i.role));

  const nav = (
    <nav aria-label={area === 'admin' ? 'Admin' : 'Dashboard'} className="flex h-full flex-col">
      <div className="px-5 pb-6 pt-5">
        <Logo />
        <p className="mt-1 text-xs text-muted">{area === 'admin' ? 'Administration' : 'Writer’s desk'}</p>
      </div>
      {hasRole(user, 'AUTHOR') && area === 'writer' && (
        <div className="px-3 pb-4">
          <Link to="/dashboard/editor" className="btn-primary w-full">
            <PenLine className="h-4 w-4" /> New article
          </Link>
        </div>
      )}
      <ul className="space-y-0.5 px-3">
        {items.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
                  isActive ? 'bg-marker/45 font-semibold text-ink' : 'text-muted hover:bg-sunken hover:text-ink',
                )
              }
            >
              <Icon className="h-4 w-4" aria-hidden /> {label}
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="mt-6 space-y-0.5 border-t border-line px-3 pt-4">
        {area === 'writer' && hasRole(user, 'EDITOR') && (
          <NavLink to="/admin" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-sunken hover:text-ink">
            <ShieldCheck className="h-4 w-4" /> Admin panel
          </NavLink>
        )}
        {area === 'admin' && (
          <NavLink to="/dashboard" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-sunken hover:text-ink">
            <LayoutDashboard className="h-4 w-4" /> Writer’s desk
          </NavLink>
        )}
        <Link to="/" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-sunken hover:text-ink">
          <FileText className="h-4 w-4" /> Back to reading
        </Link>
      </div>
      <div className="mt-auto flex items-center gap-3 border-t border-line p-4">
        <Avatar name={user.name} src={user.profile?.avatarUrl} size={34} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{user.name}</p>
          <p className="text-xs capitalize text-muted">{user.role.toLowerCase()}</p>
        </div>
        <button className="btn-ghost px-2" onClick={logout} aria-label="Sign out" title="Sign out">
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[256px_1fr]">
      <aside className="sticky top-0 hidden h-screen overflow-y-auto border-r border-line bg-surface lg:block">{nav}</aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-surface shadow-2xl">
            <button className="btn-ghost absolute right-2 top-3 px-2" onClick={() => setOpen(false)} aria-label="Close menu">
              <X className="h-5 w-5" />
            </button>
            {nav}
          </aside>
        </div>
      )}
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-paper/85 px-4 backdrop-blur-md sm:px-8">
          <button className="btn-ghost -ml-2 px-2 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm text-muted lg:hidden">{items.find((i) => (i.end ? location.pathname === i.to : location.pathname.startsWith(i.to)))?.label}</span>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <NotificationBell />
          </div>
        </header>
        <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-8">
          {!user.emailVerified && <VerifyBanner />}
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function VerifyBanner() {
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm">
      <span className="flex-1">Verify your email address to publish articles and comment. Check your inbox for the link.</span>
      <ResendButton />
    </div>
  );
}

function ResendButton() {
  const m = useMutation({
    mutationFn: () => api.post('/auth/resend-verification'),
    onSuccess: () => toast.success('Verification email sent'),
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <button className="btn-outline" disabled={m.isPending || m.isSuccess} onClick={() => m.mutate()}>
      {m.isSuccess ? 'Email sent' : 'Resend email'}
    </button>
  );
}
