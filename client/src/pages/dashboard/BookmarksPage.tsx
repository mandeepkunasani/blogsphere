import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bookmark } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { ArticleCard, Paged } from '@/lib/types';
import { shortDate } from '@/lib/format';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState, ErrorState, RowSkeleton } from '@/components/ui/States';
import { Pagination } from '@/components/ui/Pagination';

export default function BookmarksPage() {
  const [page, setPage] = useState(1);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['bookmarks', page],
    queryFn: async () => (await api.get<Paged<ArticleCard & { bookmarkedAt: string }>>('/users/me/bookmarks', { params: { page, limit: 20 } })).data,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/articles/${id}/bookmark`),
    onSuccess: () => {
      toast.success('Removed from bookmarks');
      qc.invalidateQueries({ queryKey: ['bookmarks'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div>
      <PageHeader title="Bookmarks" description="Articles you saved to read later." />
      {q.isPending ? <RowSkeleton /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : q.data.items.length === 0 ? (
        <EmptyState icon={<Bookmark className="h-8 w-8" />} title="No bookmarks yet" action={<Link to="/" className="btn-ink">Browse articles</Link>}>
          Tap the bookmark icon on any article to save it here.
        </EmptyState>
      ) : (
        <ul className="panel divide-y divide-line">
          {q.data.items.map((a) => (
            <li key={a.id} className="flex items-center gap-4 px-5 py-4">
              {a.coverImageUrl && <img src={a.coverImageUrl} alt="" className="hidden h-14 w-20 rounded-md object-cover sm:block" />}
              <div className="min-w-0 flex-1">
                <Link to={`/article/${a.slug}`} className="line-clamp-1 font-serif text-lg font-semibold hover:underline">{a.title}</Link>
                <p className="text-xs text-muted">{a.author.name}, {a.readingTime} min read, saved {shortDate(a.bookmarkedAt)}</p>
              </div>
              <button className="btn-ghost px-3 py-1 text-xs" disabled={remove.isPending} onClick={() => remove.mutate(a.id)}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <Pagination meta={q.data?.meta} onPage={setPage} />
    </div>
  );
}
