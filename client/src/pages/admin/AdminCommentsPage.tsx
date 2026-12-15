import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { MessageSquare } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { AuthorLite, Paged } from '@/lib/types';
import { timeAgo } from '@/lib/format';
import { PageHeader } from '@/components/ui/PageHeader';
import { Avatar } from '@/components/ui/Avatar';
import { EmptyState, ErrorState, RowSkeleton } from '@/components/ui/States';
import { Pagination } from '@/components/ui/Pagination';
import { useDebounce } from '@/hooks/useDebounce';

interface Row { id: string; content: string; status: 'VISIBLE' | 'HIDDEN'; createdAt: string; likeCount: number; author: AuthorLite; article: { id: string; title: string; slug: string }; _count: { reports: number } }

export default function AdminCommentsPage() {
  const [status, setStatus] = useState<'VISIBLE' | 'HIDDEN'>('VISIBLE');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const q = useDebounce(search.trim(), 300);
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ['admin-comments', status, page, q],
    queryFn: async () => (await api.get<Paged<Row>>('/admin/comments', { params: { status, page, q: q || undefined, limit: 20 } })).data,
    placeholderData: (p) => p,
  });
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'hide' | 'restore' }) => api.post(`/admin/comments/${id}/${action}`),
    onSuccess: (_, v) => {
      toast.success(v.action === 'hide' ? 'Comment hidden' : 'Comment restored');
      qc.invalidateQueries({ queryKey: ['admin-comments'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div>
      <PageHeader title="Comments" description="Hidden comments are replaced with a note in the thread and can be restored." />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1">
          {(['VISIBLE', 'HIDDEN'] as const).map((s) => (
            <button key={s} onClick={() => { setStatus(s); setPage(1); }} aria-pressed={status === s} className={`rounded-full px-3 py-1.5 text-sm ${status === s ? 'bg-ink text-paper' : 'text-muted hover:bg-sunken'}`}>{s === 'VISIBLE' ? 'Visible' : 'Hidden'}</button>
          ))}
        </div>
        <input type="search" aria-label="Search comments" className="input max-w-xs" placeholder="Search comment text" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {list.isPending ? <RowSkeleton /> : list.isError ? <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} /> : list.data.items.length === 0 ? (
        <EmptyState icon={<MessageSquare className="h-8 w-8" />} title="No comments here" />
      ) : (
        <ul className="panel divide-y divide-line">
          {list.data.items.map((c) => (
            <li key={c.id} className="flex gap-3 px-5 py-4">
              <Avatar name={c.author.name} src={c.author.profile?.avatarUrl} size={34} />
              <div className="min-w-0 flex-1 text-sm">
                <p><span className="font-semibold">{c.author.name}</span> <span className="text-muted">on</span> <Link className="hover:underline" to={`/article/${c.article.slug}#comment-${c.id}`}>{c.article.title}</Link></p>
                <p className="mt-1 whitespace-pre-wrap">{c.content}</p>
                <p className="mt-1 text-xs text-faint">{timeAgo(c.createdAt)}{c._count.reports > 0 && <span className="ml-2 font-medium text-danger">{c._count.reports} reports</span>}</p>
              </div>
              <button className="btn-outline h-fit px-3 py-1 text-xs" disabled={act.isPending} onClick={() => act.mutate({ id: c.id, action: c.status === 'VISIBLE' ? 'hide' : 'restore' })}>
                {c.status === 'VISIBLE' ? 'Hide' : 'Restore'}
              </button>
            </li>
          ))}
        </ul>
      )}
      <Pagination meta={list.data?.meta} onPage={setPage} />
    </div>
  );
}
