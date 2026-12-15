import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, errorMessage } from '@/lib/api';
import { Spinner } from '@/components/ui/States';

function TokenAction({ path, title, doneText }: { path: string; title: string; doneText: string }) {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [state, setState] = useState<{ status: 'loading' | 'done' | 'error'; message?: string }>({ status: 'loading' });
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    if (!token) return setState({ status: 'error', message: 'This link is missing its token.' });
    api.post(path, { token }).then(
      () => setState({ status: 'done' }),
      (e) => setState({ status: 'error', message: errorMessage(e) }),
    );
  }, [path, token]);
  return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <h1 className="font-serif text-3xl font-semibold">{title}</h1>
      <div className="mt-6 flex justify-center">
        {state.status === 'loading' && <Spinner />}
        {state.status === 'done' && <p className="text-muted">{doneText}</p>}
        {state.status === 'error' && <p role="alert" className="text-danger">{state.message}</p>}
      </div>
      <Link to="/" className="btn-outline mt-8">Back to BlogSphere</Link>
    </div>
  );
}

export const NewsletterConfirm = () => <TokenAction path="/newsletter/confirm" title="Newsletter subscription" doneText="You’re subscribed. The next issue will land in your inbox." />;
export const NewsletterUnsubscribe = () => <TokenAction path="/newsletter/unsubscribe" title="Unsubscribe" doneText="You’ve been unsubscribed and won’t receive any more newsletters." />;
