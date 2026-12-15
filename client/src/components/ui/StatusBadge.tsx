import clsx from 'clsx';
import { STATUS_LABEL } from '@/lib/format';
import type { ArticleStatus } from '@/lib/types';

const TONE: Record<ArticleStatus, string> = {
  DRAFT: 'bg-sunken text-muted',
  PENDING_REVIEW: 'bg-warn/15 text-warn',
  PUBLISHED: 'bg-success/15 text-success',
  SCHEDULED: 'bg-accent-soft text-accent',
  ARCHIVED: 'bg-sunken text-faint',
  REJECTED: 'bg-danger/10 text-danger',
};

export function StatusBadge({ status }: { status: ArticleStatus }) {
  return <span className={clsx('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium', TONE[status])}>{STATUS_LABEL[status]}</span>;
}
