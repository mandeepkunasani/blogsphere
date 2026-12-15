import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Archive, BarChart3, Eye, FileText, MoreHorizontal, Pencil, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { ArticleCard, ArticleStatus, Paged } from '@/lib/types';
import { dateTime, shortDate, STATUS_LABEL } from '@/lib/format';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState, ErrorState, RowSkeleton } from '@/components/ui/States';
import { Pagination } from '@/components/ui/Pagination';
import { ConfirmDialog } from '@/components/ui/Modal';
import { useDebounce } from '@/hooks/useDebounce';

const TABS: (ArticleStatus | 'ALL')[] = ['ALL', 'DRAFT', 'PENDING_REVIEW', 'SCHEDULED', 'PUBLISHED', 'REJECTED', 'ARCHIVED'];

type Action = 'archive' | 'restore' | 'delete' | 'withdraw';

function RowActions({ a, onAction }: { a: ArticleCard; onAction: (a: ArticleCard, action: Action) => void }) {
  const [open, setOpen] = useState(false);
  const item = 'flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-sunken';
  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <button className="btn-ghost px-2" aria-label={`Actions for ${a.title}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-20 mt-1 w-48 rounded-xl border border-line bg-surface p-1 shadow-xl">
          {a.status !== 'ARCHIVED' && <Link role="menuitem" className={item} to={`/dashboard/editor/${a.id}`}><Pencil className="h-4 w-4" /> Edit</Link>}
          <Link role="menuitem" className={item} to={`/article/${a.slug}`}><Eye className="h-4 w-4" /> {a.status === 'PUBLISHED' ? 'View' : 'Preview'}</Link>
          {a.status === 'PUBLISHED' && <Link role="menuitem" className={item} to={`/dashboard/analytics?article=${a.id}`}><BarChart3 className="h-4 w-4" /> Analytics</Link>}
          {(a.status === 'PENDING_REVIEW' || a.status === 'SCHEDULED') && <button role="menuitem" className={item} onClick={() => onAction(a, 'withdraw')}><Undo2 className="h-4 w-4" /> Back to draft</button>}
          {a.status !== 'ARCHIVED' && <button role="menuitem" className={item} onClick={() => onAction(a, 'archive')}><Archive className="h-4 w-4" /> Archive</button>}
          {a.status === 'ARCHIVED' && <button role="menuitem" className={item} onClick={() => onAction(a, 'restore')}><RotateCcw className="h-4 w-4" /> Restore</button>}
          {(a.status === 'DRAFT' || a.status === 'REJECTED') && <button role="menuitem" className={`${item} text-danger`} onClick={() => onAction(a, 'delete')}><Trash2 className="h-4 w-4" /> Delete</button>}
        </div>
      )}
    </div>
  );
}

export default function ArticlesPage() {
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') as ArticleStatus | null) ?? undefined;
  const page = Number(params.get('page') ?? 1);
  const [search, setSearch] = useState('');
  const q = useDebounce(search.trim(), 300);
  const [pending, setPending] = useState<{ a: ArticleCard; action: Action } | null>(null);
  const qc = useQueryClient();

  const list = useQuery({
    queryKey: ['my-articles', status, page, q],
    queryFn: async () => (await api.get<Paged<ArticleCard> & { counts: Partial<Record<ArticleStatus, number>> }>('/articles/mine', { params: { status, page, q: q || undefined, limit: 15 } })).data,
    placeholderData: (prev) => prev,
  });

  const act = useMutation({
    mutationFn: ({ a, action }: { a: ArticleCard; action: Action }) =>
      action === 'delete' ? api.delete(`/articles/${a.id}`) : api.post(`/articles/${a.id}/${action}`),
    onSuccess: (res, { action }) => {
      const msg = { archive: 'Archived', restore: res.data?.article?.status === 'PUBLISHED' ? 'Restored and live again' : 'Restored to drafts', delete: 'Deleted', withdraw: 'Moved back to drafts' };
      toast.success(msg[action]);
      setPending(null);
      qc.invalidateQueries({ queryKey: ['my-articles'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const onAction = (a: ArticleCard, action: Action) => (action === 'withdraw' || action === 'restore' ? act.mutate({ a, action }) : setPending({ a, action }));
  const counts = list.data?.counts ?? {};
  const all = Object.values(counts).reduce((x, y) => x + (y ?? 0), 0);

  return (
    <div>
      <PageHeader title="Your articles" actions={<Link to="/dashboard/editor" className="btn-primary">New article</Link>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="-mb-px flex gap-1 overflow-x-auto" role="tablist">
          {TABS.map((t) => {
            const active = (t === 'ALL' && !status) || t === status;
            const n = t === 'ALL' ? all : counts[t] ?? 0;
            return (
              <button
                key={t}
                role="tab"
                aria-selected={active}
                onClick={() => setParams(t === 'ALL' ? {} : { status: t })}
                className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${active ? 'bg-ink text-paper' : 'text-muted hover:bg-sunken hover:text-ink'}`}
              >
                {t === 'ALL' ? 'All' : STATUS_LABEL[t]} <span className="opacity-60">{n}</span>
              </button>
            );
          })}
        </div>
        <label className="sr-only" htmlFor="article-search">Search your articles</label>
        <input id="article-search" type="search" className="input max-w-xs" placeholder="Search by title" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {list.isPending ? (
        <RowSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} />
      ) : list.data.items.length === 0 ? (
        <EmptyState icon={<FileText className="h-8 w-8" />} title={status || q ? 'Nothing matches' : 'You haven’t written anything yet'} action={!status && !q && <Link to="/dashboard/editor" className="btn-ink">Write your first article</Link>}>
          {status || q ? 'Try another tab or search term.' : 'Drafts save automatically as you type.'}
        </EmptyState>
      ) : (
        <div className="panel">
          <ul className="divide-y divide-line">
            {list.data.items.map((a) => (
              <li key={a.id} className="flex items-center gap-4 px-4 py-3.5 sm:px-5">
                {a.coverImageUrl ? <img src={a.coverImageUrl} alt="" className="hidden h-12 w-16 shrink-0 rounded-md object-cover sm:block" /> : <div className="hidden h-12 w-16 shrink-0 rounded-md bg-sunken sm:block" />}
                <div className="min-w-0 flex-1">
                  <Link to={a.status === 'ARCHIVED' ? `/article/${a.slug}` : `/dashboard/editor/${a.id}`} className="line-clamp-1 font-semibold hover:underline">{a.title}</Link>
                  <p className="mt-0.5 text-xs text-muted">
                    {a.status === 'PUBLISHED' && `Published ${shortDate(a.publishedAt)}, ${a.viewCount.toLocaleString()} views, ${a.likeCount} likes, ${a.commentCount} comments`}
                    {a.status === 'SCHEDULED' && `Goes live ${dateTime(a.scheduledAt)}`}
                    {a.status === 'PENDING_REVIEW' && `Submitted ${shortDate(a.submittedAt)}`}
                    {(a.status === 'DRAFT' || a.status === 'ARCHIVED') && `Edited ${shortDate(a.updatedAt)}, ${a.wordCount ?? 0} words`}
                    {a.status === 'REJECTED' && <span className="text-danger">{a.rejectionReason}</span>}
                  </p>
                </div>
                <StatusBadge status={a.status} />
                <RowActions a={a} onAction={onAction} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <Pagination meta={list.data?.meta} onPage={(p) => setParams({ ...(status && { status }), page: String(p) })} />

      <ConfirmDialog
        open={Boolean(pending)}
        onClose={() => setPending(null)}
        title={pending?.action === 'delete' ? 'Delete this draft?' : 'Archive this article?'}
        body={pending?.action === 'delete' ? `“${pending.a.title}” will be permanently deleted. This can’t be undone.` : `“${pending?.a.title}” will be hidden from readers. You can restore it later.`}
        confirmLabel={pending?.action === 'delete' ? 'Delete' : 'Archive'}
        danger={pending?.action === 'delete'}
        busy={act.isPending}
        onConfirm={() => pending && act.mutate(pending)}
      />
    </div>
  );
}
