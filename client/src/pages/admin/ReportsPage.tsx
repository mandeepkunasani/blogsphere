import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Flag } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { Paged } from '@/lib/types';
import { timeAgo } from '@/lib/format';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState, ErrorState, RowSkeleton } from '@/components/ui/States';
import { Pagination } from '@/components/ui/Pagination';

interface Report {
  id: string; reason: string; details: string | null; status: string; resolution: string | null; createdAt: string; resolvedAt: string | null;
  reporter: { name: string; username: string }; resolvedBy: { name: string } | null;
  article: { id: string; title: string; slug: string; status: string; author: { name: string } };
  comment: { id: string; content: string; status: string; author: { name: string } } | null;
}
const REASON: Record<string, string> = { SPAM: 'Spam', HARASSMENT: 'Harassment', HATE_SPEECH: 'Hate speech', MISINFORMATION: 'Misinformation', PLAGIARISM: 'Plagiarism', OTHER: 'Other' };

export default function ReportsPage() {
  const [status, setStatus] = useState<'OPEN' | 'RESOLVED' | 'DISMISSED'>('OPEN');
  const [page, setPage] = useState(1);
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ['reports', status, page],
    queryFn: async () => (await api.get<Paged<Report>>('/admin/reports', { params: { status, page } })).data,
  });
  const resolve = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) => api.post(`/admin/reports/${id}/resolve`, { action }),
    onSuccess: (res) => {
      toast.success(res.data.status === 'DISMISSED' ? 'Report dismissed' : 'Report resolved');
      qc.invalidateQueries({ queryKey: ['reports'] });
      qc.invalidateQueries({ queryKey: ['admin-stats'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div>
      <PageHeader title="Reports" description="Content flagged by readers. Resolving one report closes every open report about the same item." />
      <div className="mb-4 flex gap-1">
        {(['OPEN', 'RESOLVED', 'DISMISSED'] as const).map((s) => (
          <button key={s} onClick={() => { setStatus(s); setPage(1); }} aria-pressed={status === s} className={`rounded-full px-3 py-1.5 text-sm capitalize ${status === s ? 'bg-ink text-paper' : 'text-muted hover:bg-sunken'}`}>{s.toLowerCase()}</button>
        ))}
      </div>
      {list.isPending ? <RowSkeleton /> : list.isError ? <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} /> : list.data.items.length === 0 ? (
        <EmptyState icon={<Flag className="h-8 w-8" />} title={status === 'OPEN' ? 'No open reports' : 'Nothing here yet'}>{status === 'OPEN' ? 'Reported articles and comments will appear here.' : undefined}</EmptyState>
      ) : (
        <ul className="space-y-3">
          {list.data.items.map((r) => (
            <li key={r.id} className="panel p-5">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-full bg-danger/10 px-2.5 py-0.5 text-xs font-medium text-danger">{REASON[r.reason]}</span>
                <span className="text-muted">{r.comment ? 'Comment' : 'Article'} reported by {r.reporter.name}, {timeAgo(r.createdAt)}</span>
              </div>
              <Link to={`/article/${r.article.slug}${r.comment ? `#comment-${r.comment.id}` : ''}`} className="mt-2 block font-semibold hover:underline">{r.article.title}</Link>
              {r.comment && <blockquote className="mt-2 border-l-2 border-line pl-3 text-sm"><span className="text-muted">{r.comment.author.name}: </span>{r.comment.content}{r.comment.status !== 'VISIBLE' && <span className="ml-2 text-xs text-faint">(hidden)</span>}</blockquote>}
              {r.details && <p className="mt-2 text-sm text-muted">Reporter’s note: {r.details}</p>}
              {r.status === 'OPEN' ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  {r.comment && <button className="btn-danger px-3 py-1 text-xs" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: r.id, action: 'hide_comment' })}>Hide comment</button>}
                  {!r.comment && <button className="btn-danger px-3 py-1 text-xs" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: r.id, action: 'archive_article' })}>Archive article</button>}
                  <button className="btn-outline px-3 py-1 text-xs" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: r.id, action: 'none' })}>Mark resolved</button>
                  <button className="btn-ghost px-3 py-1 text-xs" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: r.id, action: 'dismiss' })}>Dismiss</button>
                </div>
              ) : (
                <p className="mt-3 text-xs text-faint">{r.status === 'DISMISSED' ? 'Dismissed' : 'Resolved'} by {r.resolvedBy?.name ?? 'a moderator'}{r.resolvedAt && `, ${timeAgo(r.resolvedAt)}`}{r.resolution && ` (${r.resolution.replace('_', ' ')})`}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      <Pagination meta={list.data?.meta} onPage={setPage} />
    </div>
  );
}
