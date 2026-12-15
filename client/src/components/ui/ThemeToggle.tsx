import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/stores/theme';

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button className="btn-ghost px-2.5" onClick={toggle} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title="Toggle theme">
      {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
    </button>
  );
}
