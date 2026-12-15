import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/stores/auth';

/** Returns a guard: runs the action when signed in, otherwise sends the reader to sign in and back. */
export function useRequireAuth() {
  const user = useAuth((s) => s.user);
  const navigate = useNavigate();
  const location = useLocation();
  return (action: () => void, message = 'Sign in to do that') => {
    if (user) return action();
    toast(message);
    navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
  };
}
