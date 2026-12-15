import { format, formatDistanceToNowStrict, isThisYear } from 'date-fns';

export const shortDate = (d: string | Date | null | undefined) => {
  if (!d) return '';
  const date = new Date(d);
  return format(date, isThisYear(date) ? 'MMM d' : 'MMM d, yyyy');
};
export const longDate = (d: string | Date | null | undefined) => (d ? format(new Date(d), 'MMMM d, yyyy') : '');
export const dateTime = (d: string | Date | null | undefined) => (d ? format(new Date(d), 'MMM d, yyyy, h:mm a') : '');
export const timeAgo = (d: string | Date) => `${formatDistanceToNowStrict(new Date(d))} ago`;

export const compact = (n: number) =>
  new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

export const WORDS_PER_MINUTE = 238;
export const countWords = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);
export const readingTime = (words: number) => Math.max(1, Math.round(words / WORDS_PER_MINUTE));

export const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Draft',
  PENDING_REVIEW: 'In review',
  PUBLISHED: 'Published',
  SCHEDULED: 'Scheduled',
  ARCHIVED: 'Archived',
  REJECTED: 'Changes requested',
};

export const initials = (name: string) =>
  name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
