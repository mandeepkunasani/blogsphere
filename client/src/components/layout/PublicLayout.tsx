import { Link, NavLink, Outlet } from 'react-router-dom';
import { PenLine } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAuth, hasRole } from '@/stores/auth';
import { api } from '@/lib/api';
import type { Category } from '@/lib/types';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { SearchBox } from './SearchBox';
import { UserMenu } from './UserMenu';
import { NotificationBell } from './NotificationBell';
import { NewsletterForm } from './NewsletterForm';

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: async () => (await api.get<{ items: Category[] }>('/categories')).data.items,
    staleTime: 5 * 60_000,
  });
}

export function PublicLayout() {
  const user = useAuth((s) => s.user);
  const { data: categories } = useCategories();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b border-line bg-paper/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Logo />
          <SearchBox className="ml-4 hidden max-w-sm flex-1 md:block" />
          <div className="ml-auto flex items-center gap-1.5">
            <Link to="/search" className="btn-ghost px-2.5 md:hidden" aria-label="Search">
              <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            </Link>
            <ThemeToggle />
            {user ? (
              <>
                {hasRole(user, 'AUTHOR') && (
                  <Link to="/dashboard/editor" className="btn-ghost hidden sm:inline-flex">
                    <PenLine className="h-4 w-4" /> Write
                  </Link>
                )}
                <NotificationBell />
                <UserMenu />
              </>
            ) : (
              <>
                <Link to="/login" className="btn-ghost">Sign in</Link>
                <Link to="/register" className="btn-ink hidden sm:inline-flex">Get started</Link>
              </>
            )}
          </div>
        </div>
        {categories && categories.length > 0 && (
          <nav aria-label="Categories" className="mx-auto max-w-7xl overflow-x-auto px-4 sm:px-6">
            <ul className="flex gap-6 whitespace-nowrap pb-3 text-sm">
              <li>
                <NavLink to="/" end className={({ isActive }) => (isActive ? 'font-semibold text-ink' : 'text-muted hover:text-ink')}>
                  For you
                </NavLink>
              </li>
              {categories.map((c) => (
                <li key={c.id}>
                  <NavLink to={`/category/${c.slug}`} className={({ isActive }) => (isActive ? 'font-semibold text-ink' : 'text-muted hover:text-ink')}>
                    {c.name}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <footer className="mt-24 border-t border-line bg-surface">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
          <div className="max-w-sm">
            <Logo />
            <p className="mt-3 text-sm text-muted">Thoughtful writing on engineering, design and the ideas in between. New articles in your inbox, once a week.</p>
            <div className="mt-5">
              <NewsletterForm compact />
            </div>
          </div>
          <div>
            <h2 className="text-sm font-semibold">Read</h2>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              {categories?.slice(0, 5).map((c) => (
                <li key={c.id}><Link className="hover:text-ink" to={`/category/${c.slug}`}>{c.name}</Link></li>
              ))}
              <li><Link className="hover:text-ink" to="/search">Search everything</Link></li>
            </ul>
          </div>
          <div>
            <h2 className="text-sm font-semibold">Write</h2>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              <li><Link className="hover:text-ink" to={user ? '/dashboard/editor' : '/register'}>Start writing</Link></li>
              <li><Link className="hover:text-ink" to="/dashboard">Writer dashboard</Link></li>
              <li><a className="hover:text-ink" href="/sitemap.xml">Sitemap</a></li>
            </ul>
          </div>
        </div>
        <p className="border-t border-line py-5 text-center text-xs text-faint">© {new Date().getFullYear()} BlogSphere</p>
      </footer>
    </div>
  );
}
