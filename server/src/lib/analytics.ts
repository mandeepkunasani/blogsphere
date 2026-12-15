import { sha256 } from './crypto.ts';
import { env } from '../config/env.ts';
import type { DeviceType } from '../generated/prisma/client.ts';

const BOT_RE = /bot|crawler|spider|crawling|preview|facebookexternalhit|slurp|headless|lighthouse/i;

export const isBot = (ua = '') => BOT_RE.test(ua);

export function deviceFromUA(ua = ''): DeviceType {
  if (!ua) return 'UNKNOWN';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) return 'TABLET';
  if (/mobi|iphone|ipod|android.*mobile|windows phone|blackberry/i.test(ua)) return 'MOBILE';
  if (/windows|macintosh|linux|cros/i.test(ua)) return 'DESKTOP';
  return 'UNKNOWN';
}

/** Hostname of the referrer, or null for direct / same-site traffic. */
export function referrerHost(referrer: string | undefined, ownHosts: string[]) {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).hostname.replace(/^www\./, '');
    return ownHosts.includes(host) ? null : host.slice(0, 120);
  } catch {
    return null;
  }
}

/**
 * Privacy-conscious visitor id: the IP and user agent are hashed together with a salt that
 * rotates daily, so a reader can be counted once per day but not tracked across days,
 * and no IP address is ever stored.
 */
export function visitorHash(ip: string, ua: string, date = new Date()) {
  const day = date.toISOString().slice(0, 10);
  return sha256(`${env.ANALYTICS_SALT}:${day}:${ip}:${ua}`);
}

export type RangeKey = 'today' | '7d' | '30d' | '90d' | 'custom';

/** Date ranges are whole UTC days, so every server and client agrees on "today". */
export function resolveRange(range: RangeKey, from?: string, to?: string) {
  const end = new Date();
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  switch (range) {
    case 'today':
      break;
    case '7d':
      start.setUTCDate(start.getUTCDate() - 6);
      break;
    case '30d':
      start.setUTCDate(start.getUTCDate() - 29);
      break;
    case '90d':
      start.setUTCDate(start.getUTCDate() - 89);
      break;
    case 'custom': {
      const f = from ? new Date(from) : null;
      const t = to ? new Date(to) : null;
      if (!f || Number.isNaN(f.getTime()) || !t || Number.isNaN(t.getTime()) || f > t) {
        throw new Error('INVALID_RANGE');
      }
      f.setUTCHours(0, 0, 0, 0);
      t.setUTCHours(23, 59, 59, 999);
      return { start: f, end: t };
    }
  }
  return { start, end };
}
