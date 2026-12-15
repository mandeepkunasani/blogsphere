import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Archive, Check, Eye, ShieldCheck, Star, X } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { ArticleCard, ArticleStatus, Paged } from '@/lib/types';
import { dateTime, shortDate, STATUS_LABEL } from '@/lib/format';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Avatar } from '@/components/ui/Avatar';
import { EmptyState, ErrorState, RowSkeleton } from '@/components/ui/States';
import { Pagination } from '@/components/ui/Pagination';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { useDebounce } from '@/hooks/useDebounce';

type Row = ArticleCard & { _count: { reports: number } };
const TABS: ArticleStatus[] = ['PENDING_REVIEW', 'PUBLISHED', 'SCHEDULED', 'REJECTED', 'ARCHIVED'];

export default function ModerationPage() {
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') as ArticleStatus) ?? 'PENDING_REVIEW';
  const page = Number(params.get('page') ?? 1);
  const [search, setSearch] = useState('');
  const q = useDebounce(search.trim(), 300);
  const [rejecting, setRejecting] = useState<Row | null>(null);
  const [reason, setReason] = useState('');
  const [archiving, setArchiving] = useState<Row | null>(null);
  const qc = useQueryClient();
  const isAdmin = useAuth((s) => s.user?.role === 'ADMIN');

  const list = useQuery({
    queryKey: ['admin-articles', status, page, q],
    queryFn: async () => (await api.get<Paged<Row>>('/admin/articles', { params: { status, page, q: q || undefined, limit: 15 } })).data,
    placeholderData: (p) => p,
  });
  const done = (msg: string) => {
    toast.success(msg);
    qc.invalidateQueries({ queryKey: ['admin-articles'] });
    qc.invalidateQueries({ queryKey: ['admin-stats'] });
  };
  const approve = useMutation({
    mutationFn: (id: string) => api.post(`/admin/articles/${id}/approve`),
    onSuccess: (res) => done(res.data.article.status === 'SCHEDULED' ? 'Approved and scheduled' : 'Approved and published'),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const reject = useMutation({
    mutationFn: () => api.post(`/admin/articles/${rejecting!.id}/reject`, { reason }),
    onSuccess: () => {
      setRejecting(null);
      setReason('');
      done('Sent back to the author');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const feature = useMutation({
    mutationFn: (a: Row) => api.post(`/admin/articles/${a.id}/feature`, { featured: !a.featured }),
    onSuccess: (res) => done(res.data.article.featured ? 'Featured on the homepage' : 'Removed from featured'),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const archive = useMutation({
    mutationFn: (a: Row) => api.post(`/articles/${a.id}/archive`),
    onSuccess: () => {
      setArchiving(null);
      done('Archived');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const restore = useMutation({
    mutationFn: (a: Row) => api.post(`/articles/${a.id}/restore`),
    onSuccess: () => done('Restored'),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (a: Row) => api.delete(`/articles/${a.id}`),
    onSuccess: () => done('Deleted'),
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div>
      <PageHeader title="Article review" description="Approve or send back submissions, feature standout pieces, and archive anything that breaks the rules." />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 overflow-x-auto" role="tablist">
          {TABS.map((t) => (
            <button key={t} role="tab" aria-selected={status === t} onClick={() => setParams({ status: t })} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${status === t ? 'bg-ink text-paper' : 'text-muted hover:bg-sunken'}`}>
              {STATUS_LABEL[t]}
            </button>
          ))}
        </div>
        <input type="search" aria-label="Search by title or author" className="input max-w-xs" placeholder="Search title or author" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {list.isPending ? <RowSkeleton /> : list.isError ? <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} /> : list.data.items.length === 0 ? (
        <EmptyState icon={<ShieldCheck className="h-8 w-8" />} title={status === 'PENDING_REVIEW' ? 'The review queue is empty' : 'Nothing here'}>
          {status === 'PENDING_REVIEW' ? 'New submissions will appear here, oldest first.' : 'Try another tab.'}
        </EmptyState>
      ) : (
        <ul className="panel divide-y divide-line">
          {list.data.items.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
              <Avatar name={a.author.name} src={a.author.profile?.avatarUrl} size={36} />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-1 font-semibold">{a.title}</p>
                <p className="text-xs text-muted">
                  {a.author.name}, {a.wordCount ?? 0} words, {a.category?.name ?? 'no category'}
                  {status === 'PENDING_REVIEW' && a.submittedAt && `, submitted ${shortDate(a.submittedAt)}`}
                  {a.scheduledAt && (status === 'PENDING_REVIEW' || status === 'SCHEDULED') && `, to publish ${dateTime(a.scheduledAt)}`}
                  {status === 'PUBLISHED' && `, ${a.viewCount.toLocaleString()} views`}
                </p>
                {a._count.reports > 0 && <p className="mt-1 text-xs font-medium text-danger">{a._count.reports} open reports</p>}
              </div>
              {a.featured && <span className="chip bg-marker/60 text-ink"><Star className="h-3 w-3" /> Featured</span>}
              <StatusBadge status={a.status} />
              <div className="flex flex-wrap gap-1">
                <Link to={`/article/${a.slug}`} className="btn-ghost px-3 py-1 text-xs" target="_blank"><Eye className="h-3.5 w-3.5" /> Read</Link>
                {a.status === 'PENDING_REVIEW' && (
                  <>
                    <button className="btn-primary px-3 py-1 text-xs" disabled={approve.isPending} onClick={() => approve.mutate(a.id)}><Check className="h-3.5 w-3.5" /> Approve</button>
                    <button className="btn-outline px-3 py-1 text-xs" onClick={() => setRejecting(a)}><X className="h-3.5 w-3.5" /> Request changes</button>
                  </>
                )}
                {a.status === 'PUBLISHED' && <button className="btn-outline px-3 py-1 text-xs" disabled={feature.isPending} onClick={() => feature.mutate(a)}><Star className="h-3.5 w-3.5" /> {a.featured ? 'Unfeature' : 'Feature'}</button>}
                {a.status !== 'ARCHIVED' && a.status !== 'PENDING_REVIEW' && <button className="btn-ghost px-3 py-1 text-xs" onClick={() => setArchiving(a)}><Archive className="h-3.5 w-3.5" /> Archive</button>}
                {a.status === 'ARCHIVED' && <button className="btn-ghost px-3 py-1 text-xs" onClick={() => restore.mutate(a)}>Restore</button>}
                {a.status === 'ARCHIVED' && isAdmin && <button className="btn-ghost px-3 py-1 text-xs text-danger" onClick={() => remove.mutate(a)}>Delete</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pagination meta={list.data?.meta} onPage={(p) => setParams({ status, page: String(p) })} />

      <Modal
        open={Boolean(rejecting)}
        onClose={() => setRejecting(null)}
        title="Request changes"
        footer={<><button className="btn-ghost" onClick={() => setRejecting(null)}>Cancel</button><button className="btn-danger" disabled={reason.trim().length < 5 || reject.isPending} onClick={() => reject.mutate()}>Send to author</button></>}
      >
        <p className="mb-3">“{rejecting?.title}” goes back to {rejecting?.author.name} with your note. They can revise and resubmit.</p>
        <label className="label" htmlFor="reason">What needs to change?</label>
        <textarea id="reason" className="input min-h-28" maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Modal>
      <ConfirmDialog
        open={Boolean(archiving)}
        onClose={() => setArchiving(null)}
        title="Archive this article?"
        body={`“${archiving?.title}” will be hidden from readers. It can be restored later.`}
        confirmLabel="Archive"
        danger
        busy={archive.isPending}
        onConfirm={() => archiving && archive.mutate(archiving)}
      />
    </div>
  );
}
