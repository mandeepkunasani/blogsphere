import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import type { Analytics } from '@/lib/types';
import { ErrorState, RowSkeleton } from '@/components/ui/States';
import { BarList, StatTile, TrendChart } from './Charts';

type Range = 'today' | '7d' | '30d' | '90d' | 'custom';
const RANGES: [Range, string][] = [['today', 'Today'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['90d', 'Last 90 days'], ['custom', 'Custom']];
const DEVICE_LABEL: Record<string, string> = { DESKTOP: 'Desktop', MOBILE: 'Mobile', TABLET: 'Tablet', UNKNOWN: 'Unknown' };

export function RangePicker({ value, onChange, from, to, onCustom }: { value: Range; onChange: (r: Range) => void; from: string; to: string; onCustom: (from: string, to: string) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-full border border-line bg-surface p-0.5" role="group" aria-label="Date range">
        {RANGES.map(([r, label]) => (
          <button key={r} onClick={() => onChange(r)} aria-pressed={value === r} className={`rounded-full px-3 py-1 text-xs font-medium ${value === r ? 'bg-ink text-paper' : 'text-muted hover:text-ink'}`}>
            {label}
          </button>
        ))}
      </div>
      {value === 'custom' && (
        <div className="flex items-center gap-1.5 text-xs">
          <label className="sr-only" htmlFor="from">From</label>
          <input id="from" type="date" className="input w-auto py-1 text-xs" max={to || today} value={from} onChange={(e) => onCustom(e.target.value, to)} />
          <span className="text-muted">to</span>
          <label className="sr-only" htmlFor="to">To</label>
          <input id="to" type="date" className="input w-auto py-1 text-xs" min={from} max={today} value={to} onChange={(e) => onCustom(from, e.target.value)} />
        </div>
      )}
    </div>
  );
}

/** Range-filtered analytics from `endpoint` (author or platform). */
export function AnalyticsView({ endpoint, articleId, extra }: { endpoint: string; articleId?: string; extra?: (a: Analytics) => React.ReactNode }) {
  const [range, setRange] = useState<Range>('30d');
  const monthAgo = new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const customReady = range !== 'custom' || (from && to && from <= to);

  const q = useQuery({
    queryKey: ['analytics', endpoint, range, from, to, articleId],
    queryFn: async () => (await api.get<Analytics>(endpoint, { params: { range, articleId, ...(range === 'custom' && { from, to }) } })).data,
    enabled: Boolean(customReady),
    placeholderData: (prev) => prev,
  });

  return (
    <div className="space-y-6">
      <RangePicker value={range} onChange={setRange} from={from} to={to} onCustom={(f, t) => { setFrom(f); setTo(t); }} />
      {q.isPending ? (
        <RowSkeleton rows={4} />
      ) : q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <div className={`space-y-6 ${q.isFetching ? 'opacity-70' : ''}`}>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <StatTile label="Views" value={q.data.totals.views} />
            <StatTile label="Unique readers" value={q.data.totals.uniqueReaders} hint="Counted per day, without storing IPs" />
            <StatTile label="Likes" value={q.data.totals.likes} />
            <StatTile label="Comments" value={q.data.totals.comments} />
            <StatTile label="Engagement" value={`${q.data.totals.engagementRate}%`} hint={`${q.data.totals.bookmarks} bookmarks included`} />
          </div>
          <TrendChart
            title="Traffic"
            data={q.data.series}
            series={[
              { key: 'views', label: 'Views', color: 'var(--series-1)' },
              { key: 'readers', label: 'Unique readers', color: 'var(--series-2)' },
            ]}
          />
          <div className="grid gap-6 lg:grid-cols-2">
            <BarList title="Where readers come from" rows={q.data.referrers.map((r) => ({ label: r.source, value: r.views }))} />
            <BarList title="Reader devices" rows={q.data.devices.map((d) => ({ label: DEVICE_LABEL[d.device] ?? d.device, value: d.views }))} />
          </div>
          {!articleId && (
            <div className="panel overflow-hidden">
              <h3 className="border-b border-line px-5 py-3 text-sm font-semibold">Popular articles in this period</h3>
              {q.data.topArticles.length === 0 ? (
                <p className="px-5 py-8 text-center text-sm text-muted">No published articles yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-muted"><tr><th className="px-5 py-2 font-medium">Article</th><th className="px-3 py-2 text-right font-medium">Views</th><th className="px-3 py-2 text-right font-medium">Likes</th><th className="px-5 py-2 text-right font-medium">Comments</th></tr></thead>
                    <tbody>
                      {q.data.topArticles.map((a) => (
                        <tr key={a.id} className="border-t border-line">
                          <td className="max-w-[24rem] truncate px-5 py-2.5"><Link to={`/article/${a.slug}`} className="hover:underline">{a.title}</Link></td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{a.views.toLocaleString()}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{a.likes}</td>
                          <td className="px-5 py-2.5 text-right tabular-nums">{a.comments}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
          {extra?.(q.data)}
        </div>
      )}
    </div>
  );
}
