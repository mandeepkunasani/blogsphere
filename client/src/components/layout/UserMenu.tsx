import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth, hasRole } from '@/stores/auth';
import { api } from '@/lib/api';
import { Avatar } from '@/components/ui/Avatar';

export function useLogout() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      /* clear locally anyway */
    }
    useAuth.getState().clear();
    qc.clear();
    toast('Signed out');
    navigate('/');
  };
}

export function UserMenu() {
  const user = useAuth((s) => s.user)!;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const logout = useLogout();
  useEffect(() => {
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const item = 'block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-sunken';
  return (
    <div ref={ref} className="relative">
      <button className="rounded-full" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Account menu">
        <Avatar name={user.name} src={user.profile?.avatarUrl} size={34} />
      </button>
      {open && (
        <div role="menu" onClick={() => setOpen(false)} className="absolute right-0 top-full z-50 mt-2 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-xl">
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <hr className="my-1 border-line" />
          <Link role="menuitem" className={item} to={`/u/${user.username}`}>Your profile</Link>
          <Link role="menuitem" className={item} to="/dashboard">Dashboard</Link>
          {hasRole(user, 'AUTHOR') && <Link role="menuitem" className={item} to="/dashboard/articles">Your articles</Link>}
          <Link role="menuitem" className={item} to="/dashboard/bookmarks">Bookmarks</Link>
          {hasRole(user, 'EDITOR') && <Link role="menuitem" className={item} to="/admin">Admin panel</Link>}
          <Link role="menuitem" className={item} to="/dashboard/settings">Settings</Link>
          <hr className="my-1 border-line" />
          <button role="menuitem" className={item} onClick={logout}>Sign out</button>
        </div>
      )}
    </div>
  );
}
