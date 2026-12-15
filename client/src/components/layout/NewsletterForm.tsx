import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';

export function NewsletterForm({ compact = false }: { compact?: boolean }) {
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: () => api.post('/newsletter/subscribe', { email, consent }),
    onSuccess: (res) => setDone(res.data.message),
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (done) return <p className="rounded-lg bg-accent-soft px-4 py-3 text-sm text-ink">{done}</p>;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!consent) return toast.error('Tick the box to agree to receive the newsletter');
        m.mutate();
      }}
      className="space-y-3"
    >
      <div className={compact ? 'space-y-2' : 'flex flex-col gap-2 sm:flex-row'}>
        <label htmlFor={`nl-${compact}`} className="sr-only">Email address</label>
        <input id={`nl-${compact}`} type="email" required className="input" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn-ink shrink-0" disabled={m.isPending}>Subscribe</button>
      </div>
      <label className="flex items-start gap-2 text-xs text-muted">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-[var(--accent)]" />
        Email me new articles. I can unsubscribe at any time.
      </label>
    </form>
  );
}
