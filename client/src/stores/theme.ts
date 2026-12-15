import { create } from 'zustand';

type Theme = 'light' | 'dark';
const initial: Theme = typeof document !== 'undefined' && document.documentElement.classList.contains('dark') ? 'dark' : 'light';

export const useTheme = create<{ theme: Theme; toggle: () => void }>((set, get) => ({
  theme: initial,
  toggle: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    document.documentElement.classList.toggle('dark', next === 'dark');
    try {
      localStorage.setItem('bs-theme', next);
    } catch {
      /* storage unavailable */
    }
    set({ theme: next });
  },
}));
