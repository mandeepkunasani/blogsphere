import { initials } from '@/lib/format';
import clsx from 'clsx';

export function Avatar({ name, src, size = 32, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  const style = { width: size, height: size, fontSize: Math.max(10, size * 0.38) };
  if (src) {
    return <img src={src} alt="" width={size} height={size} loading="lazy" style={style} className={clsx('shrink-0 rounded-full object-cover bg-sunken', className)} />;
  }
  return (
    <span aria-hidden style={style} className={clsx('inline-flex shrink-0 items-center justify-center rounded-full bg-ink font-semibold text-paper', className)}>
      {initials(name)}
    </span>
  );
}
