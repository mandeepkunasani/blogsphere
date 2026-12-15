import { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { ArticleCard, ArticleFull } from '@/lib/types';
import { longDate, STATUS_LABEL } from '@/lib/format';
import { safeHtml } from '@/lib/sanitize';
import { useAuth, hasRole } from '@/stores/auth';
import { Avatar } from '@/components/ui/Avatar';
import { ErrorState } from '@/components/ui/States';
import { Seo } from '@/components/ui/Seo';
import { ArticleActions } from '@/components/article/ArticleActions';
import { FollowButton } from '@/components/article/FollowButton';
import { CategoryLink, CardGrid } from '@/components/article/ArticleCard';
import { Comments } from '@/components/article/Comments';
import NotFound from './NotFound';
import axios from 'axios';

function ArticleSkeleton() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-14">
      <div className="skeleton h-4 w-24" />
      <div className="skeleton mt-4 h-12 w-full" />
      <div className="skeleton mt-3 h-12 w-3/4" />
      <div className="mt-8 flex items-center gap-3"><div className="skeleton h-11 w-11 rounded-full" /><div className="skeleton h-4 w-40" /></div>
      <div className="skeleton mt-10 aspect-[16/9] w-full" />
      <div className="mt-10 space-y-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-5 w-full" />)}</div>
    </div>
  );
}

export default function ArticlePage() {
  const { slug = '' } = useParams();
  const user = useAuth((s) => s.user);
  const ready = useAuth((s) => s.ready);
  const q = useQuery({
    queryKey: ['article', slug],
    queryFn: async () => (await api.get<{ article: ArticleFull }>(`/articles/slug/${slug}`)).data.article,
    enabled: ready, // wait for the session so previews and like state are right
  });
  const related = useQuery({
    queryKey: ['related', q.data?.id],
    queryFn: async () => (await api.get<{ items: ArticleCard[] }>(`/articles/${q.data!.id}/related`)).data.items,
    enabled: Boolean(q.data && !q.data.isPreview),
  });

  // Count the read once per page view.
  const counted = useRef<string | null>(null);
  useEffect(() => {
    const a = q.data;
    if (!a || a.isPreview || counted.current === a.id) return;
    counted.current = a.id;
    api.post(`/articles/${a.id}/view`, { referrer: document.referrer || undefined }).catch(() => undefined);
  }, [q.data]);

  if (!ready || q.isPending) return <ArticleSkeleton />;
  if (q.isError) {
    if (axios.isAxiosError(q.error) && q.error.response?.status === 404) return <NotFound />;
    return <div className="mx-auto max-w-3xl px-4 py-20"><ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /></div>;
  }

  const a = q.data;
  const canEdit = user && (user.id === a.author.id || hasRole(user, 'EDITOR'));
  const url = `${window.location.origin}/article/${a.slug}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: a.title,
    description: a.metaDescription || a.excerpt,
    image: a.coverImageUrl ? [a.coverImageUrl] : undefined,
    datePublished: a.publishedAt,
    dateModified: a.updatedAt,
    author: { '@type': 'Person', name: a.author.name, url: `${window.location.origin}/u/${a.author.username}` },
    publisher: { '@type': 'Organization', name: 'BlogSphere' },
    mainEntityOfPage: url,
    keywords: a.tags.map((t) => t.name).join(', '),
  };

  return (
    <article>
      <Seo title={a.metaTitle || a.title} description={a.metaDescription || a.excerpt || undefined} image={a.coverImageUrl} canonical={a.canonicalUrl || url} type="article" noindex={a.isPreview} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      {a.isPreview && (
        <div className="border-b border-warn/30 bg-warn/10 px-4 py-2.5 text-center text-sm">
          Preview: this article is <strong>{STATUS_LABEL[a.status].toLowerCase()}</strong> and not visible to readers.
        </div>
      )}

      <header className="mx-auto max-w-3xl px-4 pt-12 sm:pt-16">
        <div className="flex items-center justify-between gap-4">
          <CategoryLink c={a.category} />
          {canEdit && (
            <Link to={`/dashboard/editor/${a.id}`} className="btn-outline px-3 py-1 text-xs">
              <Pencil className="h-3.5 w-3.5" /> Edit
            </Link>
          )}
        </div>
        <h1 className="mt-4 font-serif text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">{a.title}</h1>
        {a.excerpt && <p className="mt-4 font-serif text-xl leading-relaxed text-muted sm:text-2xl">{a.excerpt}</p>}

        <div className="mt-8 flex flex-wrap items-center gap-4">
          <Link to={`/u/${a.author.username}`}>
            <Avatar name={a.author.name} src={a.author.profile?.avatarUrl} size={44} />
          </Link>
          <div className="text-sm">
            <div className="flex items-center gap-3">
              <Link to={`/u/${a.author.username}`} className="font-semibold hover:underline">{a.author.name}</Link>
              <FollowButton userId={a.author.id} initial={Boolean(a.isFollowingAuthor)} size="sm" />
            </div>
            <p className="mt-0.5 text-muted">
              {a.publishedAt ? <time dateTime={a.publishedAt}>{longDate(a.publishedAt)}</time> : 'Not yet published'}, {a.readingTime} min read, {a.viewCount.toLocaleString()} views
            </p>
          </div>
        </div>
        <div className="mt-6 border-y border-line py-1.5">
          <ArticleActions article={a} />
        </div>
      </header>

      {a.coverImageUrl && (
        <figure className="mx-auto mt-10 max-w-5xl px-4">
          <img src={a.coverImageUrl} alt="" className="aspect-[16/9] w-full rounded-xl object-cover" />
        </figure>
      )}

      <div className="article-body mx-auto mt-10 max-w-3xl px-4" dangerouslySetInnerHTML={{ __html: safeHtml(a.contentHtml) }} />

      <footer className="mx-auto mt-12 max-w-3xl px-4">
        {a.tags.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Tags">
            {a.tags.map((t) => (
              <li key={t.id}>
                <Link to={`/tag/${t.slug}`} className="chip px-3 py-1 text-sm hover:text-ink">#{t.name}</Link>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-8 border-y border-line py-1.5">
          <ArticleActions article={a} />
        </div>

        <div className="mt-10 flex flex-wrap items-start gap-4 rounded-xl bg-surface p-6">
          <Avatar name={a.author.name} src={a.author.profile?.avatarUrl} size={56} />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted">Written by</p>
            <Link to={`/u/${a.author.username}`} className="font-serif text-xl font-semibold hover:underline">{a.author.name}</Link>
            {a.author.profile?.bio && <p className="mt-1 text-sm text-muted">{a.author.profile.bio}</p>}
            {a.author.followers !== undefined && <p className="mt-1 text-xs text-faint">{a.author.followers} followers</p>}
          </div>
          <FollowButton userId={a.author.id} initial={Boolean(a.isFollowingAuthor)} />
        </div>

        <div className="mt-16">
          <Comments articleId={a.id} articleAuthorId={a.author.id} disabled={a.isPreview} />
        </div>
      </footer>

      {related.data && related.data.length > 0 && (
        <section className="mx-auto mt-20 max-w-7xl border-t border-line px-4 pt-12 sm:px-6">
          <h2 className="mb-8 font-serif text-2xl font-semibold">More to read</h2>
          <CardGrid items={related.data.slice(0, 3)} />
        </section>
      )}
    </article>
  );
}
