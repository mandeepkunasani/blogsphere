import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatTile, TrendChart } from '@/components/charts/Charts';
import { AnalyticsView } from '@/components/charts/AnalyticsView';
import { ErrorState, RowSkeleton } from '@/components/ui/States';

interface Stats { users: number; authors: number; articles: number; published: number; pending: number; scheduled: number; comments: number; openReports: number; subscribers: number }

export default function AdminOverview() {
  const q = useQuery({ queryKey: ['admin-stats'], queryFn: async () => (await api.get<Stats>('/admin/stats')).data });
  return (
    <div className="space-y-10">
      <PageHeader title="Platform overview" />
      {q.isPending ? <RowSkeleton rows={2} /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
            <StatTile label="Users" value={q.data.users} />
            <StatTile label="Writers" value={q.data.authors} hint="Authors, editors, admins" />
            <StatTile label="Articles" value={q.data.articles} />
            <StatTile label="Published" value={q.data.published} />
            <StatTile label="Comments" value={q.data.comments} />
            <StatTile label="Subscribers" value={q.data.subscribers} />
          </div>
          {(q.data.pending > 0 || q.data.openReports > 0) && (
            <div className="grid gap-4 sm:grid-cols-2">
              {q.data.pending > 0 && (
                <Link to="/admin/moderation" className="panel flex items-center justify-between border-warn/40 p-5 hover:border-warn">
                  <span><span className="block font-semibold">{q.data.pending} articles waiting for review</span><span className="text-sm text-muted">Oldest first</span></span>
                  <span className="btn-outline">Review</span>
                </Link>
              )}
              {q.data.openReports > 0 && (
                <Link to="/admin/reports" className="panel flex items-center justify-between border-danger/40 p-5 hover:border-danger">
                  <span><span className="block font-semibold">{q.data.openReports} open reports</span><span className="text-sm text-muted">Flagged by readers</span></span>
                  <span className="btn-outline">Handle</span>
                </Link>
              )}
            </div>
          )}
        </>
      )}
      <section>
        <h2 className="mb-4 font-serif text-2xl font-semibold">Platform analytics</h2>
        <AnalyticsView
          endpoint="/analytics/platform"
          extra={(a) => a.signups && <TrendChart title="New sign-ups" data={a.signups} series={[{ key: 'count', label: 'Sign-ups', color: 'var(--series-1)' }]} />}
        />
      </section>
    </div>
  );
}
