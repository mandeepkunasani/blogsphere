import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import clsx from 'clsx';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/stores/auth';
import { useRequireAuth } from '@/hooks/useRequireAuth';

export function FollowButton({ userId, initial, onChange, size = 'md' }: { userId: string; initial: boolean; onChange?: (following: boolean, followers: number) => void; size?: 'sm' | 'md' }) {
  const me = useAuth((s) => s.user);
  const guard = useRequireAuth();
  const [following, setFollowing] = useState(initial);
  const m = useMutation({
    mutationFn: (follow: boolean) => (follow ? api.post(`/users/${userId}/follow`) : api.delete(`/users/${userId}/follow`)),
    onMutate: (follow) => setFollowing(follow),
    onSuccess: (res) => {
      setFollowing(res.data.following);
      onChange?.(res.data.following, res.data.followers);
    },
    onError: (e, follow) => {
      setFollowing(!follow);
      toast.error(errorMessage(e));
    },
  });
  if (me?.id === userId) return null;
  return (
    <button
      className={clsx(following ? 'btn-outline' : 'btn-ink', size === 'sm' && 'px-3 py-1 text-xs')}
      aria-pressed={following}
      disabled={m.isPending}
      onClick={() => guard(() => m.mutate(!following), 'Sign in to follow writers')}
    >
      {following ? 'Following' : 'Follow'}
    </button>
  );
}
