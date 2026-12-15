import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import clsx from 'clsx';
import { Bookmark, Flag, Heart, Link2, MessageCircle, Share2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { ArticleFull } from '@/lib/types';
import { useRequireAuth } from '@/hooks/useRequireAuth';
import { useAuth } from '@/stores/auth';
import { ReportDialog } from './ReportDialog';

export function ArticleActions({ article }: { article: ArticleFull }) {
  const qc = useQueryClient();
  const guard = useRequireAuth();
  const me = useAuth((s) => s.user);
  const [reporting, setReporting] = useState(false);
  const key = ['article', article.slug];

  const patch = (data: Partial<ArticleFull>) => qc.setQueryData<ArticleFull>(key, (old) => (old ? { ...old, ...data } : old));

  // Optimistic like/bookmark with rollback on error.
  const like = useMutation({
    mutationFn: (liked: boolean) => (liked ? api.delete(`/articles/${article.id}/like`) : api.post(`/articles/${article.id}/like`)),
    onMutate: (liked) => patch({ isLiked: !liked, likeCount: article.likeCount + (liked ? -1 : 1) }),
    onSuccess: (res) => patch({ isLiked: res.data.liked, likeCount: res.data.likeCount }),
    onError: (e, liked) => {
      patch({ isLiked: liked, likeCount: article.likeCount });
      toast.error(errorMessage(e));
    },
  });
  const bookmark = useMutation({
    mutationFn: (saved: boolean) => (saved ? api.delete(`/articles/${article.id}/bookmark`) : api.post(`/articles/${article.id}/bookmark`)),
    onMutate: (saved) => patch({ isBookmarked: !saved }),
    onSuccess: (res) => {
      toast.success(res.data.bookmarked ? 'Saved to your bookmarks' : 'Removed from bookmarks');
      qc.invalidateQueries({ queryKey: ['bookmarks'] });
    },
    onError: (e, saved) => {
      patch({ isBookmarked: saved });
      toast.error(errorMessage(e));
    },
  });

  const url = `${window.location.origin}/article/${article.slug}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      toast.error('Couldn’t copy the link. Copy it from the address bar instead.');
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: article.title, text: article.excerpt ?? undefined, url });
      } catch {
        /* cancelled */
      }
    } else copy();
  };
  const disabled = article.isPreview;

  return (
    <div className="flex items-center gap-1 text-sm text-muted">
      <button
        className={clsx('btn-ghost px-3', article.isLiked && 'text-danger')}
        disabled={disabled || like.isPending}
        aria-pressed={article.isLiked}
        onClick={() => guard(() => like.mutate(Boolean(article.isLiked)), 'Sign in to like articles')}
      >
        <Heart className={clsx('h-[18px] w-[18px]', article.isLiked && 'fill-current')} />
        {article.likeCount}
        <span className="sr-only">likes</span>
      </button>
      <a href="#comments" className="btn-ghost px-3">
        <MessageCircle className="h-[18px] w-[18px]" />
        {article.commentCount}
        <span className="sr-only">comments</span>
      </a>
      <div className="ml-auto flex items-center gap-1">
        <button
          className={clsx('btn-ghost px-2.5', article.isBookmarked && 'text-accent')}
          disabled={disabled || bookmark.isPending}
          aria-pressed={article.isBookmarked}
          aria-label={article.isBookmarked ? 'Remove bookmark' : 'Bookmark'}
          title={article.isBookmarked ? 'Remove bookmark' : 'Bookmark'}
          onClick={() => guard(() => bookmark.mutate(Boolean(article.isBookmarked)), 'Sign in to save articles')}
        >
          <Bookmark className={clsx('h-[18px] w-[18px]', article.isBookmarked && 'fill-current')} />
        </button>
        <button className="btn-ghost px-2.5" onClick={copy} aria-label="Copy link" title="Copy link">
          <Link2 className="h-[18px] w-[18px]" />
        </button>
        <button className="btn-ghost px-2.5" onClick={share} aria-label="Share" title="Share">
          <Share2 className="h-[18px] w-[18px]" />
        </button>
        {me?.id !== article.author.id && !disabled && (
          <button className="btn-ghost px-2.5" onClick={() => guard(() => setReporting(true), 'Sign in to report content')} aria-label="Report article" title="Report">
            <Flag className="h-[18px] w-[18px]" />
          </button>
        )}
      </div>
      <ReportDialog open={reporting} onClose={() => setReporting(false)} articleId={article.id} />
    </div>
  );
}
