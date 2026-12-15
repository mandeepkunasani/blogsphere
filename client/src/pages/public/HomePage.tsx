import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { PenLine } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { ArticleCard as Card, AuthorLite } from '@/lib/types';
import { useAuth } from '@/stores/auth';
import { compact } from '@/lib/format';
import { ArticleCard, CardGrid, CompactCard, LeadCard } from '@/components/article/ArticleCard';
import { Avatar } from '@/components/ui/Avatar';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/States';
import { NewsletterForm } from '@/components/layout/NewsletterForm';
import { Seo } from '@/components/ui/Seo';

interface Home {
  featured: Card[];
  trending: Card[];
  latest: Card[];
  recommended: Card[];
  mostRead: Card[];
  categories: { id: string; name: string; slug: string; color: string; description: string | null; articleCount: number }[];
  authors: (AuthorLite & { followers: number; articleCount: number })[];
}

function SectionTitle({ children, to }: { children: string; to?: string }) {
  return (
    <div className="mb-6 flex items-baseline justify-between gap-4 border-b border-line pb-3">
      <h2 className="font-serif text-2xl font-semibold tracking-tight">{children}</h2>
      {to && (
        <Link to={to} className="text-sm font-medium text-accent hover:underline">
          See all
        </Link>
      )}
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="grid gap-6 md:grid-cols-[1.1fr_1fr]">
        <div className="space-y-4">
          <div className="skeleton h-4 w-24" />
          <div className="skeleton h-14 w-full" />
          <div className="skeleton h-14 w-4/5" />
          <div className="skeleton h-6 w-2/3" />
        </div>
        <div className="skeleton aspect-[4/3]" />
      </div>
      <div className="mt-16 grid gap-10 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}

export default function HomePage() {
  const user = useAuth((s) => s.user);
  const q = useQuery({ queryKey: ['home', user?.id ?? 'anon'], queryFn: async () => (await api.get<Home>('/articles/home')).data });

  if (q.isPending) return <HomeSkeleton />;
  if (q.isError)
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      </div>
    );

  const d = q.data;
  if (!d.latest.length) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <Seo />
        <EmptyState icon={<PenLine className="h-8 w-8" />} title="Nothing published yet" action={<Link to={user ? '/dashboard/editor' : '/register'} className="btn-ink">Write the first article</Link>}>
          The first story on BlogSphere could be yours.
        </EmptyState>
      </div>
    );
  }

  const [lead, ...secondary] = d.featured;
  const shownIds = new Set(d.featured.map((a) => a.id));
  const latest = d.latest.filter((a) => !shownIds.has(a.id)).slice(0, 6);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      <Seo description="Thoughtful writing on engineering, design, AI and the craft of building things." />

      {/* Lead story */}
      <section aria-label="Featured" className="pt-10 sm:pt-14">
        {lead && <LeadCard a={lead} />}
        {secondary.length > 0 && (
          <div className="mt-12 grid gap-x-8 gap-y-10 border-t border-line pt-10 sm:grid-cols-2 lg:grid-cols-3">
            {secondary.slice(0, 3).map((a) => (
              <ArticleCard key={a.id} a={a} />
            ))}
          </div>
        )}
      </section>

      <div className="mt-20 grid gap-16 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-20">
          <section aria-labelledby="latest">
            <SectionTitle to="/search?sort=newest">Latest</SectionTitle>
            <CardGrid items={latest} cols={2} />
          </section>

          {d.recommended.length > 0 && (
            <section>
              <SectionTitle>{user ? 'Recommended for you' : 'Readers’ favourites'}</SectionTitle>
              <CardGrid items={d.recommended.slice(0, 4)} cols={2} />
            </section>
          )}

          <section className="rounded-2xl bg-ink px-6 py-10 text-paper sm:px-10">
            <div className="grid gap-6 md:grid-cols-[1fr_1.1fr] md:items-center">
              <div>
                <h2 className="font-serif text-3xl font-semibold leading-tight">The week’s best writing, in one email.</h2>
                <p className="mt-2 text-sm text-paper/70">One newsletter a week. No tracking pixels, unsubscribe in one click.</p>
              </div>
              <div className="[&_.input]:border-paper/20 [&_.input]:bg-paper/10 [&_.input]:text-paper [&_.btn-ink]:bg-marker [&_.btn-ink]:text-ink [&_label]:text-paper/70">
                <NewsletterForm />
              </div>
            </div>
          </section>
        </div>

        <aside className="space-y-14">
          <section>
            <SectionTitle to="/search?sort=popular">Trending</SectionTitle>
            <ol className="space-y-6">
              {d.trending.map((a, i) => (
                <li key={a.id}>
                  <CompactCard a={a} rank={i + 1} />
                </li>
              ))}
            </ol>
          </section>

          <section>
            <SectionTitle>Most read</SectionTitle>
            <ul className="space-y-5">
              {d.mostRead.map((a) => (
                <li key={a.id}>
                  <CompactCard a={a} showReads />
                </li>
              ))}
            </ul>
          </section>

          <section>
            <SectionTitle>Popular topics</SectionTitle>
            <ul className="flex flex-wrap gap-2">
              {d.categories.map((c) => (
                <li key={c.id}>
                  <Link to={`/category/${c.slug}`} className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-sm hover:border-ink/40">
                    <span className="h-2 w-2 rounded-full" style={{ background: c.color }} aria-hidden />
                    {c.name}
                    <span className="text-xs text-faint">{c.articleCount}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <SectionTitle>Writers to follow</SectionTitle>
            <ul className="space-y-4">
              {d.authors.map((a) => (
                <li key={a.id}>
                  <Link to={`/u/${a.username}`} className="flex items-start gap-3 group">
                    <Avatar name={a.name} src={a.profile?.avatarUrl} size={42} />
                    <div className="min-w-0">
                      <p className="font-semibold group-hover:underline">{a.name}</p>
                      {a.profile?.bio && <p className="line-clamp-2 text-sm text-muted">{a.profile.bio}</p>}
                      <p className="mt-0.5 text-xs text-faint">
                        {compact(a.followers)} followers, {a.articleCount} articles
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
