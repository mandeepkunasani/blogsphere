import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import type { Paged, Role } from '@/lib/types';
import { shortDate } from '@/lib/format';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/ui/PageHeader';
import { Avatar } from '@/components/ui/Avatar';
import { EmptyState, ErrorState, RowSkeleton } from '@/components/ui/States';
import { Pagination } from '@/components/ui/Pagination';
import { ConfirmDialog } from '@/components/ui/Modal';
import { useDebounce } from '@/hooks/useDebounce';

interface Row { id: string; name: string; email: string; username: string; role: Role; emailVerified: boolean; isSuspended: boolean; createdAt: string; lastLoginAt: string | null; profile: { avatarUrl: string | null } | null; _count: { articles: number; followers: number } }
const ROLES: Role[] = ['READER', 'AUTHOR', 'EDITOR', 'ADMIN'];

export default function UsersPage() {
  const me = useAuth((s) => s.user)!;
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [page, setPage] = useState(1);
  const [suspending, setSuspending] = useState<Row | null>(null);
  const q = useDebounce(search.trim(), 300);
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ['admin-users', q, role, page],
    queryFn: async () => (await api.get<Paged<Row>>('/admin/users', { params: { q: q || undefined, role: role || undefined, page, limit: 20 } })).data,
    placeholderData: (p) => p,
  });
  const update = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { role?: Role; isSuspended?: boolean } }) => api.patch(`/admin/users/${id}`, data),
    onSuccess: (_, v) => {
      toast.success(v.data.role ? `Role changed to ${v.data.role.toLowerCase()}` : v.data.isSuspended ? 'Account suspended' : 'Account reinstated');
      setSuspending(null);
      qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div>
      <PageHeader title="Users" description="Change roles and suspend accounts. Suspending signs the person out everywhere." />
      <div className="mb-4 flex flex-wrap gap-3">
        <input type="search" aria-label="Search users" className="input max-w-xs" placeholder="Name, email or username" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select aria-label="Filter by role" className="input w-auto" value={role} onChange={(e) => { setRole(e.target.value as Role | ''); setPage(1); }}>
          <option value="">All roles</option>
          {ROLES.map((r) => <option key={r} value={r}>{r[0] + r.slice(1).toLowerCase()}</option>)}
        </select>
      </div>
      {list.isPending ? <RowSkeleton /> : list.isError ? <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} /> : list.data.items.length === 0 ? (
        <EmptyState title="No users match">Try a different search or role.</EmptyState>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-line text-left text-muted">
              <tr><th className="px-5 py-2.5 font-medium">User</th><th className="px-3 py-2.5 font-medium">Role</th><th className="px-3 py-2.5 font-medium">Articles</th><th className="px-3 py-2.5 font-medium">Joined</th><th className="px-3 py-2.5 font-medium">Last sign-in</th><th className="px-5 py-2.5" /></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.data.items.map((u) => (
                <tr key={u.id} className={u.isSuspended ? 'opacity-60' : ''}>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={u.name} src={u.profile?.avatarUrl} size={32} />
                      <div className="min-w-0">
                        <Link to={`/u/${u.username}`} className="font-semibold hover:underline">{u.name}</Link>
                        <p className="truncate text-xs text-muted">{u.email}{!u.emailVerified && ' (unverified)'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <label className="sr-only" htmlFor={`role-${u.id}`}>Role for {u.name}</label>
                    <select id={`role-${u.id}`} className="input w-auto py-1 text-xs" value={u.role} disabled={u.id === me.id || update.isPending} onChange={(e) => update.mutate({ id: u.id, data: { role: e.target.value as Role } })}>
                      {ROLES.map((r) => <option key={r} value={r}>{r[0] + r.slice(1).toLowerCase()}</option>)}
                    </select>
                  </td>
                  <td className="px-3 py-3 tabular-nums">{u._count.articles}</td>
                  <td className="px-3 py-3">{shortDate(u.createdAt)}</td>
                  <td className="px-3 py-3">{u.lastLoginAt ? shortDate(u.lastLoginAt) : 'Never'}</td>
                  <td className="px-5 py-3 text-right">
                    {u.id !== me.id && (u.isSuspended ? (
                      <button className="btn-outline px-3 py-1 text-xs" onClick={() => update.mutate({ id: u.id, data: { isSuspended: false } })}>Reinstate</button>
                    ) : (
                      <button className="btn-ghost px-3 py-1 text-xs text-danger" onClick={() => setSuspending(u)}>Suspend</button>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination meta={list.data?.meta} onPage={setPage} />
      <ConfirmDialog
        open={Boolean(suspending)}
        onClose={() => setSuspending(null)}
        title={`Suspend ${suspending?.name}?`}
        body="They’ll be signed out everywhere and won’t be able to sign in. Their published articles stay up; their profile is hidden."
        confirmLabel="Suspend"
        danger
        busy={update.isPending}
        onConfirm={() => suspending && update.mutate({ id: suspending.id, data: { isSuspended: true } })}
      />
    </div>
  );
}
