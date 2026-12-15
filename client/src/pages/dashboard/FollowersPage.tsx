import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { AuthorLite, Paged } from '@/lib/types';
import { shortDate } from '@/lib/format';
import { PageHeader } from '@/components/ui/PageHeader';
import { Avatar } from '@/components/ui/Avatar';
import { FollowButton } from '@/components/article/FollowButton';
import { EmptyState, ErrorState, RowSkeleton } from '@/components/ui/States';
import { Pagination } from '@/components/ui/Pagination';

type Row = AuthorLite & { followedAt: string; isFollowing: boolean };

export default function FollowersPage() {
  const [tab, setTab] = useState<'followers' | 'following'>('followers');
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['follows', tab, page],
    queryFn: async () => (await api.get<Paged<Row>>(`/users/me/${tab}`, { params: { page, limit: 20 } })).data,
  });
  return (
    <div>
      <PageHeader title="Followers" />
      <div className="mb-5 flex gap-1" role="tablist">
        {(['followers', 'following'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setPage(1); }} className={`rounded-full px-4 py-1.5 text-sm capitalize ${tab === t ? 'bg-ink text-paper' : 'text-muted hover:bg-sunken'}`}>
            {t}{q.data && tab === t ? ` (${q.data.meta.total})` : ''}
          </button>
        ))}
      </div>
      {q.isPending ? <RowSkeleton /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : q.data.items.length === 0 ? (
        <EmptyState icon={<Users className="h-8 w-8" />} title={tab === 'followers' ? 'No followers yet' : 'You’re not following anyone yet'} action={tab === 'following' && <Link to="/" className="btn-ink">Find writers</Link>}>
          {tab === 'followers' ? 'Readers who follow you get notified when you publish.' : 'Follow writers to see their work in your recommendations.'}
        </EmptyState>
      ) : (
        <ul className="panel divide-y divide-line">
          {q.data.items.map((u) => (
            <li key={u.id} className="flex items-center gap-3 px-5 py-3.5">
              <Avatar name={u.name} src={u.profile?.avatarUrl} size={40} />
              <div className="min-w-0 flex-1">
                <Link to={`/u/${u.username}`} className="font-semibold hover:underline">{u.name}</Link>
                <p className="truncate text-xs text-muted">@{u.username}, since {shortDate(u.followedAt)}</p>
              </div>
              <FollowButton userId={u.id} initial={u.isFollowing} size="sm" />
            </li>
          ))}
        </ul>
      )}
      <Pagination meta={q.data?.meta} onPage={setPage} />
    </div>
  );
}
