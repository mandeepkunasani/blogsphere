import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import clsx from 'clsx';
import { Flag, Heart, MessageSquareReply, Pencil, Trash2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { CommentNode } from '@/lib/types';
import { useAuth, hasRole } from '@/stores/auth';
import { useRequireAuth } from '@/hooks/useRequireAuth';
import { timeAgo } from '@/lib/format';
import { getSocket } from '@/lib/socket';
import { Avatar } from '@/components/ui/Avatar';
import { ErrorState, RowSkeleton } from '@/components/ui/States';
import { ConfirmDialog } from '@/components/ui/Modal';
import { ReportDialog } from './ReportDialog';

const MAX_DEPTH = 3;

function Composer({ articleId, parentId, onDone, autoFocus, initial, commentId }: { articleId: string; parentId?: string; onDone?: () => void; autoFocus?: boolean; initial?: string; commentId?: string }) {
  const [text, setText] = useState(initial ?? '');
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const m = useMutation({
    mutationFn: async () => {
      if (commentId) await api.patch(`/comments/${commentId}`, { content: text });
      else await api.post('/comments', { articleId, parentId: parentId ?? null, content: text });
    },
    onSuccess: () => {
      setText('');
      qc.invalidateQueries({ queryKey: ['comments', articleId] });
      toast.success(commentId ? 'Comment updated' : parentId ? 'Reply posted' : 'Comment posted');
      onDone?.();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (!user) return null;
  if (!user.emailVerified) {
    return <p className="rounded-lg bg-sunken px-4 py-3 text-sm text-muted">Verify your email address to join the conversation. Check your inbox for the link.</p>;
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) m.mutate();
      }}
      className="space-y-2"
    >
      <label htmlFor={`c-${parentId ?? commentId ?? 'root'}`} className="sr-only">
        {parentId ? 'Write a reply' : 'Write a comment'}
      </label>
      <textarea
        id={`c-${parentId ?? commentId ?? 'root'}`}
        className="input min-h-[88px] resize-y"
        placeholder={parentId ? 'Write a reply…' : 'Share your thoughts…'}
        maxLength={2000}
        value={text}
        autoFocus={autoFocus}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-xs text-faint">{text.length}/2000</span>
        {onDone && (
          <button type="button" className="btn-ghost" onClick={onDone}>
            Cancel
          </button>
        )}
        <button className="btn-ink" disabled={!text.trim() || m.isPending}>
          {commentId ? 'Save' : parentId ? 'Reply' : 'Comment'}
        </button>
      </div>
    </form>
  );
}

function CommentItem({ c, depth, articleId, articleAuthorId }: { c: CommentNode; depth: number; articleId: string; articleAuthorId: string }) {
  const me = useAuth((s) => s.user);
  const guard = useRequireAuth();
  const qc = useQueryClient();
  const [replying, setReplying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [liked, setLiked] = useState(c.isLiked);
  const [likes, setLikes] = useState(c.likeCount);

  const like = useMutation({
    mutationFn: () => (liked ? api.delete(`/comments/${c.id}/like`) : api.post(`/comments/${c.id}/like`)),
    onMutate: () => {
      setLiked(!liked);
      setLikes((n) => n + (liked ? -1 : 1));
    },
    onSuccess: (res) => {
      setLiked(res.data.liked);
      setLikes(res.data.likeCount);
    },
    onError: (e) => {
      setLiked(c.isLiked);
      setLikes(c.likeCount);
      toast.error(errorMessage(e));
    },
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/comments/${c.id}`),
    onSuccess: () => {
      toast.success('Comment removed');
      setConfirm(false);
      qc.invalidateQueries({ queryKey: ['comments', articleId] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const visible = c.status === 'VISIBLE';
  const mine = me?.id === c.author?.id;
  const canRemove = visible && me && (mine || me.id === articleAuthorId || hasRole(me, 'EDITOR'));

  return (
    <li id={`comment-${c.id}`} className="scroll-mt-24">
      <div className="flex gap-3">
        {c.author ? (
          <Link to={`/u/${c.author.username}`} className="shrink-0">
            <Avatar name={c.author.name} src={c.author.profile?.avatarUrl} size={34} />
          </Link>
        ) : (
          <span className="h-[34px] w-[34px] shrink-0 rounded-full bg-sunken" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
            {c.author ? (
              <Link to={`/u/${c.author.username}`} className="font-semibold hover:underline">
                {c.author.name}
              </Link>
            ) : (
              <span className="text-faint">Removed</span>
            )}
            {c.author?.id === articleAuthorId && <span className="chip bg-marker/60 text-ink">Author</span>}
            <span className="text-xs text-faint">
              {timeAgo(c.createdAt)}
              {c.editedAt && ', edited'}
            </span>
          </div>
          {editing ? (
            <div className="mt-2">
              <Composer articleId={articleId} commentId={c.id} initial={c.content} autoFocus onDone={() => setEditing(false)} />
            </div>
          ) : (
            <p className={clsx('mt-1 whitespace-pre-wrap break-words text-[0.95rem] leading-relaxed', !visible && 'italic text-faint')}>{c.content}</p>
          )}
          {visible && !editing && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1 text-xs text-muted">
              <button className={clsx('btn-ghost px-2 py-1 text-xs', liked && 'text-danger')} aria-pressed={liked} onClick={() => guard(() => like.mutate(), 'Sign in to like comments')}>
                <Heart className={clsx('h-3.5 w-3.5', liked && 'fill-current')} /> {likes}
                <span className="sr-only">likes</span>
              </button>
              {depth < MAX_DEPTH && (
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => guard(() => setReplying((r) => !r), 'Sign in to reply')}>
                  <MessageSquareReply className="h-3.5 w-3.5" /> Reply
                </button>
              )}
              {mine && (
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setEditing(true)}>
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
              )}
              {canRemove && (
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setConfirm(true)}>
                  <Trash2 className="h-3.5 w-3.5" /> {mine ? 'Delete' : 'Remove'}
                </button>
              )}
              {!mine && (
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => guard(() => setReporting(true), 'Sign in to report comments')}>
                  <Flag className="h-3.5 w-3.5" /> Report
                </button>
              )}
            </div>
          )}
          {replying && (
            <div className="mt-3">
              <Composer articleId={articleId} parentId={c.id} autoFocus onDone={() => setReplying(false)} />
            </div>
          )}
          {c.replies.length > 0 && (
            <ul className="mt-5 space-y-5 border-l-2 border-line pl-4 sm:pl-5">
              {c.replies.map((r) => (
                <CommentItem key={r.id} c={r} depth={depth + 1} articleId={articleId} articleAuthorId={articleAuthorId} />
              ))}
            </ul>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={mine ? 'Delete comment?' : 'Remove comment?'}
        body={mine ? 'Your comment will be deleted. Replies to it stay visible.' : 'The comment will be hidden from readers.'}
        confirmLabel={mine ? 'Delete' : 'Remove'}
        danger
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
      <ReportDialog open={reporting} onClose={() => setReporting(false)} articleId={articleId} commentId={c.id} />
    </li>
  );
}

export function Comments({ articleId, articleAuthorId, disabled }: { articleId: string; articleAuthorId: string; disabled?: boolean }) {
  const user = useAuth((s) => s.user);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['comments', articleId],
    queryFn: async () => (await api.get<{ comments: CommentNode[]; total: number }>(`/comments/article/${articleId}`)).data,
  });

  // Live: refresh when someone else comments or a comment is removed.
  useEffect(() => {
    const socket = getSocket(useAuth.getState().accessToken);
    socket.emit('article:join', articleId);
    const refresh = () => qc.invalidateQueries({ queryKey: ['comments', articleId] });
    socket.on('comment:new', refresh);
    socket.on('comment:removed', refresh);
    return () => {
      socket.emit('article:leave', articleId);
      socket.off('comment:new', refresh);
      socket.off('comment:removed', refresh);
    };
  }, [articleId, qc]);

  return (
    <section id="comments" className="scroll-mt-24">
      <h2 className="font-serif text-2xl font-semibold">
        Responses {q.data ? <span className="text-faint">({q.data.total})</span> : null}
      </h2>
      <div className="mt-5">
        {disabled ? (
          <p className="text-sm text-muted">Comments open once the article is published.</p>
        ) : user ? (
          <Composer articleId={articleId} />
        ) : (
          <p className="rounded-lg bg-sunken px-4 py-3 text-sm text-muted">
            <Link to={`/login?next=${encodeURIComponent(location.pathname)}`} className="font-medium text-accent underline">
              Sign in
            </Link>{' '}
            to join the conversation.
          </p>
        )}
      </div>
      <div className="mt-8">
        {q.isPending ? (
          <RowSkeleton rows={3} />
        ) : q.isError ? (
          <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        ) : q.data.comments.length === 0 ? (
          <p className="text-sm text-muted">No responses yet. Start the conversation.</p>
        ) : (
          <ul className="space-y-7">
            {q.data.comments.map((c) => (
              <CommentItem key={c.id} c={c} depth={1} articleId={articleId} articleAuthorId={articleAuthorId} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
