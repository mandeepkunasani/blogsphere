import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/stores/auth';
import { getSocket } from '@/lib/socket';
import type { Notification } from '@/lib/types';

/** Live notifications: toast + refresh the bell when the server pushes one. */
export function useRealtimeNotifications() {
  const token = useAuth((s) => s.accessToken);
  const userId = useAuth((s) => s.user?.id);
  const qc = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    const socket = getSocket(token);
    const onNotification = (n: Notification) => {
      toast(n.message);
      qc.invalidateQueries({ queryKey: ['notifications'] });
    };
    socket.on('notification', onNotification);
    return () => {
      socket.off('notification', onNotification);
    };
    // Reconnect only when the user changes, not on every token refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
}
