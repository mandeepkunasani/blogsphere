import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, hasRole } from '@/stores/auth';
import type { Role } from '@/lib/types';
import { PageLoader } from '@/components/ui/States';

/** Client-side guard for UX only — every permission is enforced again by the API. */
export function RequireAuth({ children, role }: { children: ReactNode; role?: Role }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <PageLoader />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (role && !hasRole(user, role)) return <Navigate to="/dashboard" replace state={{ denied: true }} />;
  return <>{children}</>;
}

export function GuestOnly({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready) return <PageLoader />;
  if (user) return <Navigate to="/" replace />;
  return <>{children}</>;
}
