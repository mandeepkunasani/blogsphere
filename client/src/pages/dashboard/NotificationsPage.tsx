import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { Notification, Paged } from '@/lib/types';
import { timeAgo } from '@/lib/format';
import { PageHeader } from '@/components/ui/PageHeader';
import { Avatar } from '@/components/ui/Avatar';
import { EmptyState, ErrorState, RowSkeleton } from '@/components/ui/States';
import { Pagination } from '@/components/ui/Pagination';

function linkFor(n: Notification) {
  if (n.type === 'NEW_FOLLOWER' && n.actor) return `/u/${n.actor.username}`;
  if (n.type === 'ARTICLE_REJECTED' && n.article) return `/dashboard/editor/${n.article.id}`;
  if (n.article) return `/article/${n.article.slug}${n.commentId ? `#comment-${n.commentId}` : ''}`;
  return '/dashboard';
}

export default function NotificationsPage() {
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['notifications', 'list', page, unreadOnly],
    queryFn: async () => (await api.get<Paged<Notification> & { unread: number }>('/notifications', { params: { page, limit: 20, unread: unreadOnly ? 'true' : undefined } })).data,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['notifications'] });
  const readAll = useMutation({ mutationFn: () => api.post('/notifications/read-all'), onSuccess: refresh });
  const read = useMutation({ mutationFn: (id: string) => api.post(`/notifications/${id}/read`), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (id: string) => api.delete(`/notifications/${id}`), onSuccess: refresh });

  return (
    <div>
      <PageHeader
        title="Notifications"
        description={q.data ? `${q.data.unread} unread` : undefined}
        actions={<button className="btn-outline" disabled={!q.data?.unread || readAll.isPending} onClick={() => readAll.mutate()}><CheckCheck className="h-4 w-4" /> Mark all as read</button>}
      />
      <label className="mb-4 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(1); }} className="accent-[var(--accent)]" /> Show unread only
      </label>
      {q.isPending ? <RowSkeleton /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : q.data.items.length === 0 ? (
        <EmptyState icon={<Bell className="h-8 w-8" />} title={unreadOnly ? 'You’re all caught up' : 'No notifications yet'}>New followers, likes, comments and review decisions will appear here.</EmptyState>
      ) : (
        <ul className="panel divide-y divide-line">
          {q.data.items.map((n) => (
            <li key={n.id} className={clsx('flex items-center gap-3 px-5 py-3.5', !n.readAt && 'bg-marker/15')}>
              {n.actor ? <Avatar name={n.actor.name} src={n.actor.profile?.avatarUrl} size={36} /> : <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sunken"><Bell className="h-4 w-4 text-muted" /></span>}
              <Link to={linkFor(n)} onClick={() => !n.readAt && read.mutate(n.id)} className="min-w-0 flex-1 text-sm">
                <p className={clsx(!n.readAt && 'font-semibold')}>{n.message}</p>
                <p className="text-xs text-faint">{timeAgo(n.createdAt)}</p>
              </Link>
              {!n.readAt && <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-label="Unread" />}
              <button className="btn-ghost px-2" aria-label="Delete notification" disabled={remove.isPending} onClick={() => remove.mutate(n.id)} title="Delete">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Pagination meta={q.data?.meta} onPage={setPage} />
    </div>
  );
}
