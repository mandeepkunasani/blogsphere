import { Link } from 'react-router-dom';

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="group inline-flex items-baseline font-serif text-[1.6rem] font-semibold tracking-tight text-ink">
      <span className="marked px-0.5">BlogSphere</span>
    </Link>
  );
}
