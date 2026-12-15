import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { api } from '@/lib/api';
import { useDebounce } from '@/hooks/useDebounce';

interface Suggestions {
  articles: { id: string; title: string; slug: string }[];
  authors: { id: string; name: string; username: string }[];
  categories: { id: string; name: string; slug: string }[];
  tags: { id: string; name: string; slug: string }[];
}

/** Header search with type-ahead suggestions (keyboard navigable). */
export function SearchBox({ className = '' }: { className?: string }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const debounced = useDebounce(q.trim(), 200);
  const navigate = useNavigate();
  const box = useRef<HTMLDivElement>(null);

  const { data } = useQuery({
    queryKey: ['suggest', debounced],
    queryFn: async () => (await api.get<Suggestions>('/search/suggest', { params: { q: debounced } })).data,
    enabled: debounced.length >= 2,
    staleTime: 30_000,
  });

  const options = data
    ? [
        ...data.articles.map((a) => ({ key: a.id, label: a.title, hint: 'Article', to: `/article/${a.slug}` })),
        ...data.authors.map((a) => ({ key: a.id, label: a.name, hint: 'Writer', to: `/u/${a.username}` })),
        ...data.categories.map((c) => ({ key: c.id, label: c.name, hint: 'Category', to: `/category/${c.slug}` })),
        ...data.tags.map((t) => ({ key: t.id, label: `#${t.name}`, hint: 'Tag', to: `/tag/${t.slug}` })),
      ]
    : [];

  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const go = (to: string) => {
    setOpen(false);
    setQ('');
    navigate(to);
  };

  return (
    <div ref={box} className={`relative ${className}`}>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (active >= 0 && options[active]) return go(options[active].to);
          if (q.trim()) go(`/search?q=${encodeURIComponent(q.trim())}`);
        }}
      >
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((i) => Math.min(options.length - 1, i + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => Math.max(-1, i - 1));
            } else if (e.key === 'Escape') setOpen(false);
          }}
          placeholder="Search articles, writers, topics"
          aria-label="Search"
          aria-expanded={open && options.length > 0}
          aria-controls="search-suggestions"
          aria-activedescendant={active >= 0 ? `sugg-${active}` : undefined}
          role="combobox"
          className="w-full rounded-full border border-transparent bg-sunken py-2 pl-9 pr-4 text-sm placeholder:text-faint focus:border-line focus:bg-surface focus:outline-none"
        />
      </form>
      {open && debounced.length >= 2 && options.length > 0 && (
        <ul id="search-suggestions" role="listbox" className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-xl">
          {options.map((o, i) => (
            <li
              key={o.key + o.hint}
              id={`sugg-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                go(o.to);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-2 text-sm ${i === active ? 'bg-sunken' : ''}`}
            >
              <span className="truncate">{o.label}</span>
              <span className="shrink-0 text-xs text-faint">{o.hint}</span>
            </li>
          ))}
          <li
            role="option"
            aria-selected={false}
            onMouseDown={(e) => {
              e.preventDefault();
              go(`/search?q=${encodeURIComponent(q.trim())}`);
            }}
            className="cursor-pointer border-t border-line px-4 py-2 text-sm font-medium text-accent hover:bg-sunken"
          >
            See all results for “{q.trim()}”
          </li>
        </ul>
      )}
    </div>
  );
}
