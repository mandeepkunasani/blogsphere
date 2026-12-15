import { describe, expect, it } from 'vitest';
import { compact, countWords, readingTime, STATUS_LABEL } from './format';
import { safeHtml } from './sanitize';

describe('format helpers', () => {
  it('counts words and reading time like the server does', () => {
    expect(countWords('')).toBe(0);
    expect(countWords(' a  b\nc ')).toBe(3);
    expect(readingTime(0)).toBe(1);
    expect(readingTime(238 * 3)).toBe(3);
  });
  it('formats compact numbers', () => {
    expect(compact(950)).toBe('950');
    expect(compact(12_400)).toBe('12.4K');
  });
  it('labels every status', () => {
    expect(Object.keys(STATUS_LABEL)).toHaveLength(6);
  });
});

describe('safeHtml', () => {
  it('removes scripts and event handlers but keeps formatting', () => {
    const out = safeHtml('<p onclick="x()">Hi <strong>there</strong><script>alert(1)</script><img src=x onerror=alert(1)></p>');
    expect(out).toContain('<strong>there</strong>');
    expect(out).not.toMatch(/script|onclick|onerror/);
  });
});
