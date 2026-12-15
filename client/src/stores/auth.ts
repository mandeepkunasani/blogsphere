import { create } from 'zustand';
import type { Role, User } from '@/lib/types';

interface AuthState {
  user: User | null;
  accessToken: string | null;
  /** False until the first silent refresh finishes, so routes don't flash a sign-in redirect. */
  ready: boolean;
  setSession: (user: User, accessToken: string) => void;
  setUser: (user: User) => void;
  clear: () => void;
  markReady: () => void;
}

export const useAuth = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  ready: false,
  setSession: (user, accessToken) => set({ user, accessToken }),
  setUser: (user) => set({ user }),
  clear: () => set({ user: null, accessToken: null }),
  markReady: () => set({ ready: true }),
}));

const RANK: Record<Role, number> = { READER: 0, AUTHOR: 1, EDITOR: 2, ADMIN: 3 };
export const hasRole = (user: User | null | undefined, min: Role) => Boolean(user && RANK[user.role] >= RANK[min]);
