import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import type { Paged } from '@/lib/types';
import { dateTime } from '@/lib/format';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState, ErrorState, RowSkeleton } from '@/components/ui/States';
import { Pagination } from '@/components/ui/Pagination';

interface Log { id: string; action: string; entityType: string; entityId: string | null; metadata: unknown; ipAddress: string | null; createdAt: string; actor: { name: string; username: string } | null }
const TYPES = ['', 'Article', 'Comment', 'User', 'Category', 'Tag', 'ArticleReport', 'NewsletterCampaign'];

export default function AuditPage() {
  const [entityType, setType] = useState('');
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['audit', entityType, page],
    queryFn: async () => (await api.get<Paged<Log>>('/admin/audit-logs', { params: { entityType: entityType || undefined, page, limit: 30 } })).data,
  });
  return (
    <div>
      <PageHeader title="Audit log" description="Every moderation, role change and security-relevant action, newest first." />
      <select aria-label="Filter by type" className="input mb-4 w-auto" value={entityType} onChange={(e) => { setType(e.target.value); setPage(1); }}>
        {TYPES.map((t) => <option key={t} value={t}>{t || 'All types'}</option>)}
      </select>
      {q.isPending ? <RowSkeleton /> : q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : q.data.items.length === 0 ? (
        <EmptyState title="Nothing logged yet" />
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-line text-left text-muted"><tr><th className="px-5 py-2.5 font-medium">When</th><th className="px-3 py-2.5 font-medium">Who</th><th className="px-3 py-2.5 font-medium">Action</th><th className="px-5 py-2.5 font-medium">Details</th></tr></thead>
            <tbody className="divide-y divide-line">
              {q.data.items.map((l) => (
                <tr key={l.id} className="align-top">
                  <td className="whitespace-nowrap px-5 py-2.5 text-muted">{dateTime(l.createdAt)}</td>
                  <td className="px-3 py-2.5">{l.actor?.name ?? 'System'}</td>
                  <td className="px-3 py-2.5 font-medium">{l.action}</td>
                  <td className="max-w-md px-5 py-2.5 text-xs text-muted">
                    {l.entityType}{l.entityId && ` ${l.entityId.slice(0, 10)}…`}
                    {l.metadata ? <code className="mt-1 block truncate">{JSON.stringify(l.metadata)}</code> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination meta={q.data?.meta} onPage={setPage} />
    </div>
  );
}
