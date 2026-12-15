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

interface Row { id: string; content: string; createdAt: string; likeCount: number; parentId: string | null; author: AuthorLite; article: { id: string; title: string; slug: string } }

export default function CommentsPage() {
  const [page, setPage] = useState(1);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['my-comments', page],
    queryFn: async () => (await api.get<Paged<Row>>('/comments/on-my-articles', { params: { page, limit: 20 } })).data,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/comments/${id}`),
    onSuccess: () => {
      toast.success('Comment removed');
      qc.invalidateQueries({ queryKey: ['my-comments'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div>
      <PageHeader title="Comments" description="Responses on your articles. Remove anything that doesn’t belong; readers can also report it to moderators." />
      {q.isPending ? <RowSkeleton /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : q.data.items.length === 0 ? (
        <EmptyState icon={<MessageSquare className="h-8 w-8" />} title="No comments yet">When readers respond to your articles, you’ll see their comments here.</EmptyState>
      ) : (
        <ul className="panel divide-y divide-line">
          {q.data.items.map((c) => (
            <li key={c.id} className="flex gap-3 px-5 py-4">
              <Avatar name={c.author.name} src={c.author.profile?.avatarUrl} size={36} />
              <div className="min-w-0 flex-1 text-sm">
                <p>
                  <Link to={`/u/${c.author.username}`} className="font-semibold hover:underline">{c.author.name}</Link>
                  <span className="text-muted"> {c.parentId ? 'replied on' : 'commented on'} </span>
                  <Link to={`/article/${c.article.slug}#comment-${c.id}`} className="font-medium hover:underline">{c.article.title}</Link>
                </p>
                <p className="mt-1 whitespace-pre-wrap text-ink">{c.content}</p>
                <p className="mt-1 text-xs text-faint">{timeAgo(c.createdAt)}, {c.likeCount} likes</p>
              </div>
              <div className="flex shrink-0 items-start gap-1">
                <Link to={`/article/${c.article.slug}#comment-${c.id}`} className="btn-ghost px-3 py-1 text-xs">Reply</Link>
                <button className="btn-ghost px-3 py-1 text-xs text-danger" disabled={remove.isPending} onClick={() => remove.mutate(c.id)}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pagination meta={q.data?.meta} onPage={setPage} />
    </div>
  );
}
