import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PageMeta } from '@/lib/types';

export function Pagination({ meta, onPage }: { meta?: PageMeta; onPage: (p: number) => void }) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <nav className="mt-8 flex items-center justify-between gap-4 text-sm" aria-label="Pagination">
      <button className="btn-outline" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
        <ChevronLeft className="h-4 w-4" /> Previous
      </button>
      <span className="text-muted">
        Page {meta.page} of {meta.totalPages}
      </span>
      <button className="btn-outline" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>
        Next <ChevronRight className="h-4 w-4" />
      </button>
    </nav>
  );
}
