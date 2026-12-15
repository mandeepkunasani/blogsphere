import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { History, Search, SlidersHorizontal, X } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { ArticleCard, Paged } from '@/lib/types';
import { useAuth } from '@/stores/auth';
import { useCategories } from '@/components/layout/PublicLayout';
import { Byline, CategoryLink } from '@/components/article/ArticleCard';
import { EmptyState, ErrorState, RowSkeleton } from '@/components/ui/States';
import { Pagination } from '@/components/ui/Pagination';
import { Seo } from '@/components/ui/Seo';

const SORTS = [
  ['relevance', 'Most relevant'],
  ['newest', 'Newest'],
  ['oldest', 'Oldest'],
  ['popular', 'Most read'],
  ['liked', 'Most liked'],
] as const;

const LENGTHS = [
  ['', 'Any length'],
  ['0-4', 'Under 5 min'],
  ['5-10', '5–10 min'],
  ['11-240', 'Over 10 min'],
] as const;

function Result({ a }: { a: ArticleCard }) {
  return (
    <article className="grid gap-5 border-b border-line py-7 sm:grid-cols-[1fr_180px]">
      <div className="min-w-0">
        <CategoryLink c={a.category} />
        <h2 className="mt-1.5 font-serif text-2xl font-semibold leading-snug">
          <Link to={`/article/${a.slug}`} className="hover:underline decoration-marker decoration-[3px] underline-offset-4">{a.title}</Link>
        </h2>
        {a.excerpt && <p className="mt-1.5 line-clamp-2 text-muted">{a.excerpt}</p>}
        <div className="mt-3"><Byline a={a} /></div>
      </div>
      {a.coverImageUrl && (
        <Link to={`/article/${a.slug}`} tabIndex={-1} aria-hidden className="hidden overflow-hidden rounded-lg sm:block">
          <img src={a.coverImageUrl} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
        </Link>
      )}
    </article>
  );
}

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const user = useAuth((s) => s.user);
  const qc = useQueryClient();
  const { data: categories } = useCategories();
  const [text, setText] = useState(params.get('q') ?? '');
  const [showFilters, setShowFilters] = useState(false);

  const q = params.get('q') ?? '';
  const filters = {
    q,
    sort: params.get('sort') ?? 'relevance',
    category: params.get('category') ?? '',
    author: params.get('author') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    length: params.get('length') ?? '',
    page: Number(params.get('page') ?? 1),
  };
  useEffect(() => setText(q), [q]);

  const [minRead, maxRead] = filters.length ? filters.length.split('-') : [];
  const results = useQuery({
    queryKey: ['search', filters, user?.id],
    queryFn: async () =>
      (
        await api.get<Paged<ArticleCard>>('/search', {
          params: {
            q: filters.q || undefined,
            sort: filters.sort,
            category: filters.category || undefined,
            author: filters.author || undefined,
            from: filters.from || undefined,
            to: filters.to || undefined,
            minRead,
            maxRead,
            page: filters.page,
          },
        })
      ).data,
    placeholderData: (prev) => prev,
  });

  const history = useQuery({
    queryKey: ['search-history'],
    queryFn: async () => (await api.get<{ items: { id: string; query: string }[] }>('/search/history')).data.items,
    enabled: Boolean(user),
  });
  useEffect(() => {
    if (user && q) qc.invalidateQueries({ queryKey: ['search-history'] });
  }, [q, user, qc]);
  const clearHistory = useMutation({
    mutationFn: (id?: string) => api.delete(id ? `/search/history/${id}` : '/search/history'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['search-history'] }),
  });

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!('page' in patch)) next.delete('page');
    setParams(next);
  };
  const activeFilters = [filters.category, filters.author, filters.from, filters.to, filters.length].filter(Boolean).length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <Seo title={q ? `Search: ${q}` : 'Search'} noindex />
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          update({ q: text.trim() });
        }}
        className="relative"
      >
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-faint" aria-hidden />
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Search titles, articles, writers, topics and tags"
          aria-label="Search"
          className="w-full rounded-2xl border border-line bg-surface py-4 pl-12 pr-28 font-serif text-xl placeholder:text-faint focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
        />
        <button className="btn-ink absolute right-2 top-1/2 -translate-y-1/2">Search</button>
      </form>

      {user && history.data && history.data.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <History className="h-4 w-4 text-faint" aria-label="Recent searches" />
          {history.data.map((h) => (
            <span key={h.id} className="chip gap-0 pr-1">
              <button className="px-1 hover:text-ink" onClick={() => update({ q: h.query })}>{h.query}</button>
              <button className="rounded-full p-0.5 hover:bg-line" aria-label={`Remove “${h.query}” from history`} onClick={() => clearHistory.mutate(h.id)}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <button className="text-xs text-muted underline hover:text-ink" onClick={() => clearHistory.mutate(undefined)}>Clear history</button>
        </div>
      )}

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_260px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
            <p className="text-sm text-muted" aria-live="polite">
              {results.data ? `${results.data.meta.total} ${results.data.meta.total === 1 ? 'result' : 'results'}${q ? ` for “${q}”` : ''}` : 'Searching…'}
            </p>
            <div className="flex items-center gap-2">
              <button className="btn-outline px-3 py-1.5 text-xs lg:hidden" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters}>
                <SlidersHorizontal className="h-3.5 w-3.5" /> Filters{activeFilters ? ` (${activeFilters})` : ''}
              </button>
              <label className="sr-only" htmlFor="sort">Sort by</label>
              <select id="sort" className="input w-auto py-1.5" value={filters.sort} onChange={(e) => update({ sort: e.target.value })}>
                {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          </div>

          {results.isPending ? (
            <div className="mt-6"><RowSkeleton rows={4} /></div>
          ) : results.isError ? (
            <div className="mt-6"><ErrorState message={errorMessage(results.error)} onRetry={() => results.refetch()} /></div>
          ) : results.data.items.length === 0 ? (
            <div className="mt-6">
              <EmptyState icon={<Search className="h-8 w-8" />} title="No matching articles">
                Try fewer words, a different spelling, or remove some filters.
              </EmptyState>
            </div>
          ) : (
            <div className={results.isFetching ? 'opacity-60 transition-opacity' : ''}>
              {results.data.items.map((a) => <Result key={a.id} a={a} />)}
              <Pagination meta={results.data.meta} onPage={(p) => update({ page: String(p) })} />
            </div>
          )}
        </div>

        <aside className={`${showFilters ? 'block' : 'hidden'} space-y-6 lg:block`} aria-label="Filters">
          <div>
            <label className="label" htmlFor="f-cat">Category</label>
            <select id="f-cat" className="input" value={filters.category} onChange={(e) => update({ category: e.target.value })}>
              <option value="">All categories</option>
              {categories?.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="f-author">Writer’s username</label>
            <input id="f-author" className="input" placeholder="e.g. mayachen" defaultValue={filters.author} onBlur={(e) => update({ author: e.target.value.trim().replace(/^@/, '').toLowerCase() })} />
          </div>
          <fieldset>
            <legend className="label">Published</legend>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-muted">From<input type="date" className="input mt-1" value={filters.from} max={filters.to || undefined} onChange={(e) => update({ from: e.target.value })} /></label>
              <label className="text-xs text-muted">To<input type="date" className="input mt-1" value={filters.to} min={filters.from || undefined} onChange={(e) => update({ to: e.target.value })} /></label>
            </div>
          </fieldset>
          <fieldset>
            <legend className="label">Reading time</legend>
            <div className="space-y-1.5">
              {LENGTHS.map(([v, l]) => (
                <label key={v} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="length" checked={filters.length === v} onChange={() => update({ length: v })} className="accent-[var(--accent)]" /> {l}
                </label>
              ))}
            </div>
          </fieldset>
          {activeFilters > 0 && (
            <button className="btn-ghost w-full" onClick={() => update({ category: '', author: '', from: '', to: '', length: '' })}>Clear filters</button>
          )}
        </aside>
      </div>
    </div>
  );
}
