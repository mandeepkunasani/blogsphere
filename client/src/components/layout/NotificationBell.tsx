import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { api } from '@/lib/api';

export function NotificationBell() {
  const { data } = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: async () => (await api.get<{ unread: number }>('/notifications/unread-count')).data.unread,
    refetchInterval: 120_000,
  });
  const n = data ?? 0;
  return (
    <Link to="/dashboard/notifications" className="btn-ghost relative px-2.5" aria-label={n ? `Notifications, ${n} unread` : 'Notifications'}>
      <Bell className="h-[18px] w-[18px]" />
      {n > 0 && (
        <span className="absolute right-1 top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
          {n > 9 ? '9+' : n}
        </span>
      )}
    </Link>
  );
}
