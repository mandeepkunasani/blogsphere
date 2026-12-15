import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Mail, Sparkles } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { Paged } from '@/lib/types';
import { dateTime, shortDate } from '@/lib/format';
import { safeHtml } from '@/lib/sanitize';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState, ErrorState, RowSkeleton } from '@/components/ui/States';
import { Pagination } from '@/components/ui/Pagination';
import { ConfirmDialog } from '@/components/ui/Modal';

interface Sub { id: string; email: string; status: 'PENDING' | 'ACTIVE' | 'UNSUBSCRIBED'; consentAt: string; confirmedAt: string | null; createdAt: string }
interface Campaign { id: string; subject: string; bodyHtml: string; status: 'DRAFT' | 'SENDING' | 'SENT' | 'FAILED'; recipientCount: number; sentCount: number; sentAt: string | null; createdAt: string; createdBy: { name: string } }
const SUB_LABEL = { PENDING: 'Awaiting confirmation', ACTIVE: 'Subscribed', UNSUBSCRIBED: 'Unsubscribed' };

function Campaigns() {
  const qc = useQueryClient();
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState<Campaign | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['campaigns'], queryFn: async () => (await api.get<{ items: Campaign[] }>('/admin/newsletter/campaigns')).data.items });
  const refresh = () => qc.invalidateQueries({ queryKey: ['campaigns'] });
  const draftLatest = useMutation({
    mutationFn: async () => (await api.get<{ subject: string; bodyHtml: string; articleCount: number }>('/admin/newsletter/campaigns/latest-draft')).data,
    onSuccess: (d) => {
      setSubject(d.subject);
      setBody(d.bodyHtml);
      toast(d.articleCount ? `Drafted from ${d.articleCount} new articles` : 'No new articles since the last newsletter');
    },
  });
  const create = useMutation({
    mutationFn: () => api.post('/admin/newsletter/campaigns', { subject, bodyHtml: body }),
    onSuccess: () => { toast.success('Campaign saved'); setSubject(''); setBody(''); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const send = useMutation({
    mutationFn: (id: string) => api.post(`/admin/newsletter/campaigns/${id}/send`),
    onSuccess: (res) => { toast.success(`Sent to ${res.data.campaign.sentCount} subscribers`); setSending(null); refresh(); },
    onError: (e) => { toast.error(errorMessage(e)); setSending(null); },
  });
  const remove = useMutation({ mutationFn: (id: string) => api.delete(`/admin/newsletter/campaigns/${id}`), onSuccess: refresh, onError: (e) => toast.error(errorMessage(e)) });

  return (
    <section className="space-y-6">
      <div className="panel p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">New campaign</h2>
          <button className="btn-outline px-3 py-1.5 text-xs" disabled={draftLatest.isPending} onClick={() => draftLatest.mutate()}><Sparkles className="h-3.5 w-3.5" /> Draft from latest articles</button>
        </div>
        <label className="label" htmlFor="c-subject">Subject</label>
        <input id="c-subject" className="input" maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} />
        <label className="label mt-3" htmlFor="c-body">Body (HTML; links and basic formatting are kept)</label>
        <textarea id="c-body" className="input min-h-40 font-mono text-xs" value={body} onChange={(e) => setBody(e.target.value)} />
        <div className="mt-3 flex gap-2">
          <button className="btn-primary" disabled={subject.trim().length < 3 || !body.trim() || create.isPending} onClick={() => create.mutate()}>Save as draft</button>
          <button className="btn-ghost" disabled={!body} onClick={() => setPreviewing(body)}>Preview</button>
        </div>
        <p className="mt-2 text-xs text-faint">Only confirmed subscribers receive campaigns. Every email includes a one-click unsubscribe link.</p>
      </div>

      {previewing !== null && (
        <div className="panel p-6">
          <div className="mb-3 flex justify-between"><h3 className="text-sm font-semibold">Preview</h3><button className="btn-ghost px-2 py-1 text-xs" onClick={() => setPreviewing(null)}>Close</button></div>
          <div className="article-body text-base" dangerouslySetInnerHTML={{ __html: safeHtml(previewing) }} />
        </div>
      )}

      {list.isPending ? <RowSkeleton rows={2} /> : list.isError ? <ErrorState message={errorMessage(list.error)} /> : list.data.length === 0 ? (
        <EmptyState icon={<Mail className="h-8 w-8" />} title="No campaigns yet">Write one above, or draft it from the latest articles.</EmptyState>
      ) : (
        <ul className="panel divide-y divide-line">
          {list.data.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{c.subject}</p>
                <p className="text-xs text-muted">{c.status === 'SENT' ? `Sent ${dateTime(c.sentAt)} to ${c.sentCount} of ${c.recipientCount}` : c.status === 'FAILED' ? 'Sending failed' : `Draft by ${c.createdBy.name}, ${shortDate(c.createdAt)}`}</p>
              </div>
              <button className="btn-ghost px-3 py-1 text-xs" onClick={() => setPreviewing(c.bodyHtml)}>Preview</button>
              {c.status === 'DRAFT' && (
                <>
                  <button className="btn-primary px-3 py-1 text-xs" onClick={() => setSending(c)}>Send</button>
                  <button className="btn-ghost px-3 py-1 text-xs text-danger" onClick={() => remove.mutate(c.id)}>Delete</button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={Boolean(sending)} onClose={() => setSending(null)} title="Send this campaign?" body={`“${sending?.subject}” goes to every confirmed subscriber now. This can’t be undone.`} confirmLabel="Send now" busy={send.isPending} onConfirm={() => sending && send.mutate(sending.id)} />
    </section>
  );
}

function Subscribers() {
  const [status, setStatus] = useState<'' | Sub['status']>('');
  const [page, setPage] = useState(1);
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ['subscribers', status, page],
    queryFn: async () => (await api.get<Paged<Sub> & { counts: Record<string, number> }>('/admin/newsletter/subscribers', { params: { status: status || undefined, page, limit: 25 } })).data,
  });
  const remove = useMutation({ mutationFn: (id: string) => api.delete(`/admin/newsletter/subscribers/${id}`), onSuccess: () => { toast.success('Subscriber removed'); qc.invalidateQueries({ queryKey: ['subscribers'] }); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <section>
      <div className="mb-4 flex flex-wrap gap-1">
        {(['', 'ACTIVE', 'PENDING', 'UNSUBSCRIBED'] as const).map((s) => (
          <button key={s} aria-pressed={status === s} onClick={() => { setStatus(s); setPage(1); }} className={`rounded-full px-3 py-1.5 text-sm ${status === s ? 'bg-ink text-paper' : 'text-muted hover:bg-sunken'}`}>
            {s ? SUB_LABEL[s] : 'All'} {s && list.data?.counts[s] !== undefined ? <span className="opacity-60">{list.data.counts[s]}</span> : null}
          </button>
        ))}
      </div>
      {list.isPending ? <RowSkeleton /> : list.isError ? <ErrorState message={errorMessage(list.error)} /> : list.data.items.length === 0 ? (
        <EmptyState title="No subscribers here" />
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line text-left text-muted"><tr><th className="px-5 py-2.5 font-medium">Email</th><th className="px-3 py-2.5 font-medium">Status</th><th className="px-3 py-2.5 font-medium">Consent given</th><th className="px-5 py-2.5" /></tr></thead>
            <tbody className="divide-y divide-line">
              {list.data.items.map((s) => (
                <tr key={s.id}>
                  <td className="px-5 py-2.5">{s.email}</td>
                  <td className="px-3 py-2.5">{SUB_LABEL[s.status]}</td>
                  <td className="px-3 py-2.5">{shortDate(s.consentAt)}</td>
                  <td className="px-5 py-2.5 text-right"><button className="btn-ghost px-3 py-1 text-xs text-danger" onClick={() => remove.mutate(s.id)}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination meta={list.data?.meta} onPage={setPage} />
    </section>
  );
}

export default function NewsletterPage() {
  const [tab, setTab] = useState<'campaigns' | 'subscribers'>('campaigns');
  return (
    <div>
      <PageHeader title="Newsletter" description="Double opt-in subscriptions, one-click unsubscribe, and campaigns to confirmed readers." />
      <div className="mb-6 flex gap-1" role="tablist">
        {(['campaigns', 'subscribers'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-full px-4 py-1.5 text-sm capitalize ${tab === t ? 'bg-ink text-paper' : 'text-muted hover:bg-sunken'}`}>{t}</button>
        ))}
      </div>
      {tab === 'campaigns' ? <Campaigns /> : <Subscribers />}
    </div>
  );
}
