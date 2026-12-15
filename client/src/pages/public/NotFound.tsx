import { Link } from 'react-router-dom';
import { Seo } from '@/components/ui/Seo';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <Seo title="Page not found" noindex />
      <p className="font-serif text-7xl font-semibold text-faint">404</p>
      <h1 className="mt-4 font-serif text-3xl font-semibold">This page doesn’t exist</h1>
      <p className="mt-2 text-muted">The link may be broken, or the article may have been archived.</p>
      <div className="mt-8 flex justify-center gap-3">
        <Link to="/" className="btn-ink">Go to the homepage</Link>
        <Link to="/search" className="btn-outline">Search articles</Link>
      </div>
    </div>
  );
}
