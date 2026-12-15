import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { ArticleCard, Paged } from '@/lib/types';
import { CardGrid } from '@/components/article/ArticleCard';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/States';
import { Pagination } from '@/components/ui/Pagination';
import { Seo } from '@/components/ui/Seo';
import NotFound from './NotFound';

type Sort = 'latest' | 'popular' | 'trending';

function Listing({ kind }: { kind: 'category' | 'tag' }) {
  const { slug = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page') ?? 1);
  const sort = (params.get('sort') as Sort) ?? 'latest';

  const meta = useQuery({
    queryKey: [kind, slug],
    queryFn: async () => {
      const res = await api.get(kind === 'category' ? `/categories/${slug}` : `/tags/${slug}`);
      return (kind === 'category' ? res.data.category : res.data.tag) as { name: string; description?: string | null; color?: string };
    },
  });
  const list = useQuery({
    queryKey: ['articles', kind, slug, page, sort],
    queryFn: async () => (await api.get<Paged<ArticleCard>>('/articles', { params: { [kind]: slug, page, sort, limit: 12 } })).data,
  });

  if (meta.isError) return <NotFound />;
  const name = meta.data?.name ?? '';
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    next.set(k, v);
    if (k !== 'page') next.delete('page');
    setParams(next);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <Seo title={kind === 'tag' ? `#${name}` : name} description={meta.data?.description ?? `Articles about ${name} on BlogSphere`} />
      <header className="mb-10 max-w-2xl">
        <p className="text-sm text-muted">{kind === 'category' ? 'Category' : 'Tag'}</p>
        <h1 className="mt-1 font-serif text-5xl font-semibold tracking-tight">
          {meta.isPending ? <span className="skeleton inline-block h-12 w-60" /> : kind === 'tag' ? `#${name}` : name}
        </h1>
        {meta.data?.description && <p className="mt-3 text-lg text-muted">{meta.data.description}</p>}
        {list.data && <p className="mt-2 text-sm text-faint">{list.data.meta.total} articles</p>}
      </header>

      <div className="mb-8 flex gap-1 border-b border-line" role="tablist" aria-label="Sort articles">
        {(['latest', 'popular', 'trending'] as Sort[]).map((s) => (
          <button key={s} role="tab" aria-selected={sort === s} onClick={() => set('sort', s)} className={`-mb-px border-b-2 px-4 py-2 text-sm capitalize ${sort === s ? 'border-ink font-semibold' : 'border-transparent text-muted hover:text-ink'}`}>
            {s}
          </button>
        ))}
      </div>

      {list.isPending ? (
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <CardSkeleton key={i} />)}</div>
      ) : list.isError ? (
        <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} />
      ) : list.data.items.length === 0 ? (
        <EmptyState icon={<FileText className="h-8 w-8" />} title="No articles here yet">Check back soon, or explore another topic.</EmptyState>
      ) : (
        <>
          <CardGrid items={list.data.items} />
          <Pagination meta={list.data.meta} onPage={(p) => set('page', String(p))} />
        </>
      )}
    </div>
  );
}

export const CategoryPage = () => <Listing kind="category" />;
export const TagPage = () => <Listing kind="tag" />;
