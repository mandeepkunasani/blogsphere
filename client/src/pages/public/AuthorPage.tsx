import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AtSign, Calendar, Code2, Globe, MapPin } from 'lucide-react';
import axios from 'axios';
import { api, errorMessage } from '@/lib/api';
import type { ArticleCard, AuthorLite, Paged, Profile, Role } from '@/lib/types';
import { compact, longDate } from '@/lib/format';
import { useAuth } from '@/stores/auth';
import { Avatar } from '@/components/ui/Avatar';
import { CardGrid } from '@/components/article/ArticleCard';
import { FollowButton } from '@/components/article/FollowButton';
import { CardSkeleton, EmptyState, ErrorState, PageLoader } from '@/components/ui/States';
import { Pagination } from '@/components/ui/Pagination';
import { Seo } from '@/components/ui/Seo';
import NotFound from './NotFound';

interface PublicUser extends AuthorLite {
  role: Role;
  createdAt: string;
  profile: Profile;
  stats: { followers: number; following: number; articles: number; views: number; likes: number };
  isFollowing: boolean;
  isMe: boolean;
}

export default function AuthorPage() {
  const { username = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page') ?? 1);
  const ready = useAuth((s) => s.ready);
  const [followers, setFollowers] = useState<number | null>(null);

  const u = useQuery({
    queryKey: ['user', username],
    queryFn: async () => (await api.get<{ user: PublicUser }>(`/users/${username}`)).data.user,
    enabled: ready,
  });
  const list = useQuery({
    queryKey: ['user-articles', username, page],
    queryFn: async () => (await api.get<Paged<ArticleCard>>(`/users/${username}/articles`, { params: { page, limit: 9 } })).data,
  });

  if (!ready || u.isPending) return <PageLoader />;
  if (u.isError) {
    if (axios.isAxiosError(u.error) && u.error.response?.status === 404) return <NotFound />;
    return <div className="mx-auto max-w-3xl px-4 py-20"><ErrorState message={errorMessage(u.error)} onRetry={() => u.refetch()} /></div>;
  }
  const user = u.data;
  const p = user.profile;
  const stats = [
    ['Followers', followers ?? user.stats.followers],
    ['Following', user.stats.following],
    ['Articles', user.stats.articles],
    ['Reads', user.stats.views],
  ] as const;

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <Seo title={user.name} description={p?.bio ?? `Articles by ${user.name} on BlogSphere`} image={p?.avatarUrl} type="profile" />
      <header className="grid gap-8 border-b border-line pb-10 md:grid-cols-[auto_1fr_auto] md:items-start">
        <Avatar name={user.name} src={p?.avatarUrl} size={112} />
        <div className="max-w-2xl">
          <h1 className="font-serif text-4xl font-semibold tracking-tight">{user.name}</h1>
          <p className="text-sm text-muted">@{user.username}</p>
          {p?.bio && <p className="mt-3 font-serif text-lg leading-relaxed">{p.bio}</p>}
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
            {p?.location && <li className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" />{p.location}</li>}
            {p?.website && <li><a className="inline-flex items-center gap-1.5 hover:text-ink" href={p.website} rel="noopener noreferrer nofollow" target="_blank"><Globe className="h-4 w-4" />{p.website.replace(/^https?:\/\//, '')}</a></li>}
            {p?.twitter && <li><a className="inline-flex items-center gap-1.5 hover:text-ink" href={`https://x.com/${p.twitter}`} rel="noopener noreferrer nofollow" target="_blank"><AtSign className="h-4 w-4" />{p.twitter}</a></li>}
            {p?.github && <li><a className="inline-flex items-center gap-1.5 hover:text-ink" href={`https://github.com/${p.github}`} rel="noopener noreferrer nofollow" target="_blank"><Code2 className="h-4 w-4" />{p.github}</a></li>}
            <li className="inline-flex items-center gap-1.5"><Calendar className="h-4 w-4" />Joined {longDate(user.createdAt)}</li>
          </ul>
        </div>
        <div className="flex gap-2">
          {user.isMe ? <Link to="/dashboard/settings" className="btn-outline">Edit profile</Link> : <FollowButton userId={user.id} initial={user.isFollowing} onChange={(_, n) => setFollowers(n)} />}
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-6 border-b border-line py-6 sm:grid-cols-4">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="font-serif text-3xl font-semibold tabular-nums">{compact(value)}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-12">
        <h2 className="mb-8 font-serif text-2xl font-semibold">Articles</h2>
        {list.isPending ? (
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}</div>
        ) : list.isError ? (
          <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} />
        ) : list.data.items.length === 0 ? (
          <EmptyState title="No published articles yet">{user.isMe ? 'Your published articles will appear here.' : `${user.name} hasn’t published anything yet.`}</EmptyState>
        ) : (
          <>
            <CardGrid items={list.data.items} />
            <Pagination meta={list.data.meta} onPage={(n) => setParams({ page: String(n) })} />
          </>
        )}
      </section>
    </div>
  );
}
