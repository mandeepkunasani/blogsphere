import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { Eye } from 'lucide-react';
import type { ArticleCard as Card } from '@/lib/types';
import { compact, shortDate } from '@/lib/format';
import { Avatar } from '@/components/ui/Avatar';

function Cover({ a, className }: { a: Card; className?: string }) {
  return a.coverImageUrl ? (
    <img src={a.coverImageUrl} alt="" loading="lazy" className={clsx('w-full bg-sunken object-cover', className)} />
  ) : (
    <div aria-hidden className={clsx('flex w-full items-end bg-sunken p-4', className)}>
      <span className="font-serif text-3xl font-semibold leading-none text-faint/60">{a.title.slice(0, 1)}</span>
    </div>
  );
}

export function CategoryLink({ c }: { c: Card['category'] }) {
  if (!c) return null;
  return (
    <Link to={`/category/${c.slug}`} className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-ink">
      <span className="h-2 w-2 rounded-full" style={{ background: c.color }} aria-hidden />
      {c.name}
    </Link>
  );
}

/** Byline: author, date, reading time, views. */
export function Byline({ a, avatar = true }: { a: Card; avatar?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
      <Link to={`/u/${a.author.username}`} className="inline-flex items-center gap-2 font-medium text-ink hover:underline">
        {avatar && <Avatar name={a.author.name} src={a.author.profile?.avatarUrl} size={22} />}
        {a.author.name}
      </Link>
      {a.publishedAt && <time dateTime={a.publishedAt}>{shortDate(a.publishedAt)}</time>}
      <span>{a.readingTime} min read</span>
      <span className="inline-flex items-center gap-1" title={`${a.viewCount} views`}>
        <Eye className="h-3.5 w-3.5" aria-hidden />
        <span className="sr-only">Views:</span>
        {compact(a.viewCount)}
      </span>
    </div>
  );
}

/** Default grid card: image, category, title, excerpt, byline. No box — the image anchors it. */
export function ArticleCard({ a }: { a: Card }) {
  return (
    <article className="group flex flex-col">
      <Link to={`/article/${a.slug}`} className="overflow-hidden rounded-lg" tabIndex={-1} aria-hidden>
        <Cover a={a} className="aspect-[16/10] transition-transform duration-500 group-hover:scale-[1.02]" />
      </Link>
      <div className="mt-3.5 flex flex-1 flex-col">
        <CategoryLink c={a.category} />
        <h3 className="mt-1.5 font-serif text-xl font-semibold leading-snug">
          <Link to={`/article/${a.slug}`} className="hover:underline decoration-marker decoration-[3px] underline-offset-4">
            {a.title}
          </Link>
        </h3>
        {a.excerpt && <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted">{a.excerpt}</p>}
        <div className="mt-auto pt-3">
          <Byline a={a} />
        </div>
      </div>
    </article>
  );
}

/** The lead story: the whole title carries the highlighter stroke. */
export function LeadCard({ a }: { a: Card }) {
  return (
    <article className="grid gap-6 md:grid-cols-[1.1fr_1fr] md:items-center">
      <div className="order-2 md:order-1">
        <CategoryLink c={a.category} />
        <h1 className="mt-3 font-serif text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.6rem]">
          <Link to={`/article/${a.slug}`}>
            <span className="marked">{a.title}</span>
          </Link>
        </h1>
        {a.excerpt && <p className="mt-4 max-w-xl font-serif text-xl leading-relaxed text-muted">{a.excerpt}</p>}
        <div className="mt-5">
          <Byline a={a} />
        </div>
      </div>
      <Link to={`/article/${a.slug}`} className="order-1 overflow-hidden rounded-xl md:order-2" tabIndex={-1} aria-hidden>
        <Cover a={a} className="aspect-[4/3]" />
      </Link>
    </article>
  );
}

/** Compact horizontal item for side columns. */
export function CompactCard({ a, rank, showReads }: { a: Card; rank?: number; showReads?: boolean }) {
  return (
    <article className="flex gap-4">
      {rank !== undefined ? (
        <span className="w-7 shrink-0 font-serif text-3xl font-semibold leading-none text-faint tabular-nums" aria-label={`Number ${rank}`}>
          {rank}
        </span>
      ) : (
        <Link to={`/article/${a.slug}`} className="shrink-0 overflow-hidden rounded-md" tabIndex={-1} aria-hidden>
          <Cover a={a} className="h-16 w-20" />
        </Link>
      )}
      <div className="min-w-0">
        <h3 className="font-serif text-[1.05rem] font-semibold leading-snug">
          <Link to={`/article/${a.slug}`} className="hover:underline decoration-marker decoration-[3px] underline-offset-4">
            {a.title}
          </Link>
        </h3>
        <p className="mt-1 text-xs text-muted">
          {a.author.name}, {showReads ? `${compact(a.viewCount)} reads` : `${a.readingTime} min`}
        </p>
      </div>
    </article>
  );
}

export function CardGrid({ items, cols = 3 }: { items: Card[]; cols?: 2 | 3 }) {
  return (
    <div className={clsx('grid gap-x-8 gap-y-12 sm:grid-cols-2', cols === 3 && 'lg:grid-cols-3')}>
      {items.map((a) => (
        <ArticleCard key={a.id} a={a} />
      ))}
    </div>
  );
}
