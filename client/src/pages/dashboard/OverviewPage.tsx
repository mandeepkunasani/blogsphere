import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Heart, MessageCircle, PenLine, UserPlus } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth, hasRole } from '@/stores/auth';
import { timeAgo } from '@/lib/format';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatTile } from '@/components/charts/Charts';
import { EmptyState, ErrorState, RowSkeleton } from '@/components/ui/States';

interface Overview {
  published: number; drafts: number; pending: number; scheduled: number; rejected: number; archived: number;
  views: number; likes: number; comments: number; bookmarks: number; followers: number;
  activity: { type: 'comment' | 'like' | 'follow'; at: string; actor: { name: string; username: string }; article?: { title: string; slug: string }; text?: string }[];
}

function ReaderOverview() {
  const setUser = useAuth((s) => s.setUser);
  const m = useMutation({
    mutationFn: () => api.post('/users/me/become-author'),
    onSuccess: (res) => {
      setUser(res.data.user);
      toast.success('You can now write on BlogSphere');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="space-y-8">
      <div className="rounded-2xl bg-ink px-8 py-10 text-paper">
        <h2 className="font-serif text-3xl font-semibold">Have something to say?</h2>
        <p className="mt-2 max-w-lg text-paper/70">Turn on writing to get the editor, drafts, analytics and your own audience of followers.</p>
        <button className="btn mt-6 bg-marker text-ink hover:brightness-105" disabled={m.isPending} onClick={() => m.mutate()}>
          <PenLine className="h-4 w-4" /> Start writing
        </button>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Link to="/dashboard/bookmarks" className="panel p-5 hover:border-ink/30"><p className="font-semibold">Bookmarks</p><p className="text-sm text-muted">Articles you saved for later</p></Link>
        <Link to="/dashboard/followers" className="panel p-5 hover:border-ink/30"><p className="font-semibold">Following</p><p className="text-sm text-muted">Writers you follow</p></Link>
        <Link to="/dashboard/notifications" className="panel p-5 hover:border-ink/30"><p className="font-semibold">Notifications</p><p className="text-sm text-muted">Replies and new followers</p></Link>
      </div>
    </div>
  );
}

const ICON = { comment: MessageCircle, like: Heart, follow: UserPlus };

export default function OverviewPage() {
  const user = useAuth((s) => s.user)!;
  const writer = hasRole(user, 'AUTHOR');
  const q = useQuery({
    queryKey: ['overview'],
    queryFn: async () => (await api.get<Overview>('/analytics/author/overview')).data,
    enabled: writer,
  });

  return (
    <div>
      <PageHeader
        title={`Welcome back, ${user.name.split(' ')[0]}`}
        description={writer ? 'Here’s how your writing is doing.' : 'Your reading space.'}
        actions={writer && <Link to="/dashboard/editor" className="btn-primary"><PenLine className="h-4 w-4" /> New article</Link>}
      />
      {!writer ? (
        <ReaderOverview />
      ) : q.isPending ? (
        <RowSkeleton rows={4} />
      ) : q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
            <StatTile label="Published" value={q.data.published} />
            <StatTile label="Drafts" value={q.data.drafts} hint={q.data.pending ? `${q.data.pending} in review` : undefined} />
            <StatTile label="Total views" value={q.data.views} />
            <StatTile label="Likes" value={q.data.likes} />
            <StatTile label="Comments" value={q.data.comments} />
            <StatTile label="Followers" value={q.data.followers} />
          </div>

          {(q.data.rejected > 0 || q.data.scheduled > 0 || q.data.pending > 0) && (
            <div className="flex flex-wrap gap-3 text-sm">
              {q.data.rejected > 0 && <Link to="/dashboard/articles?status=REJECTED" className="rounded-full bg-danger/10 px-3 py-1.5 text-danger">{q.data.rejected} need changes</Link>}
              {q.data.pending > 0 && <Link to="/dashboard/articles?status=PENDING_REVIEW" className="rounded-full bg-warn/10 px-3 py-1.5 text-warn">{q.data.pending} waiting for review</Link>}
              {q.data.scheduled > 0 && <Link to="/dashboard/articles?status=SCHEDULED" className="rounded-full bg-accent-soft px-3 py-1.5 text-accent">{q.data.scheduled} scheduled</Link>}
            </div>
          )}

          <section className="panel">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <h2 className="text-sm font-semibold">Recent activity</h2>
              <Link to="/dashboard/analytics" className="text-sm text-accent hover:underline">View analytics</Link>
            </div>
            {q.data.activity.length === 0 ? (
              <div className="p-5"><EmptyState title="No activity yet">Likes, comments and new followers will show up here once you publish.</EmptyState></div>
            ) : (
              <ul className="divide-y divide-line">
                {q.data.activity.map((a, i) => {
                  const Icon = ICON[a.type];
                  return (
                    <li key={i} className="flex items-start gap-3 px-5 py-3.5 text-sm">
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-faint" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p>
                          <Link to={`/u/${a.actor.username}`} className="font-semibold hover:underline">{a.actor.name}</Link>{' '}
                          {a.type === 'follow' ? 'started following you' : a.type === 'like' ? 'liked' : 'commented on'}{' '}
                          {a.article && <Link to={`/article/${a.article.slug}`} className="font-medium hover:underline">{a.article.title}</Link>}
                        </p>
                        {a.text && <p className="mt-0.5 line-clamp-1 text-muted">“{a.text}”</p>}
                      </div>
                      <time className="shrink-0 text-xs text-faint" dateTime={a.at}>{timeAgo(a.at)}</time>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
