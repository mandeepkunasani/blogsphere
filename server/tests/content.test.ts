import { describe, expect, it } from 'vitest';
import { countWords, makeExcerpt, processArticleContent, readingTimeMinutes } from '../src/lib/content.ts';

describe('content processing', () => {
  it('computes words and reading time at 238 wpm, with a 1-minute minimum', () => {
    expect(countWords('  one two\nthree  ')).toBe(3);
    expect(readingTimeMinutes(0)).toBe(1);
    expect(readingTimeMinutes(238 * 4)).toBe(4);
    expect(readingTimeMinutes(238 * 4, 10)).toBe(6); // images add ~12 s each
  });

  it('keeps editor formatting and strips anything dangerous', () => {
    const { contentHtml, contentText, wordCount } = processArticleContent(
      '<h2 style="text-align: center; color: red">Title</h2><p>Body <a href="https://x.dev">link</a></p><table><tbody><tr><td>cell</td></tr></tbody></table><pre><code class="language-js">x</code></pre><img src="https://img.dev/a.png" onerror="x">',
    );
    expect(contentHtml).toContain('<h2 style="text-align:center">');
    expect(contentHtml).toContain('rel="noopener noreferrer nofollow"');
    expect(contentHtml).toContain('<td>cell</td>');
    expect(contentHtml).toContain('class="language-js"');
    expect(contentHtml).not.toContain('onerror');
    expect(contentText).toBe('Title Body link cell x');
    expect(wordCount).toBe(5);
  });

  it('cuts excerpts on a word boundary', () => {
    expect(makeExcerpt('alpha beta gamma delta', 12)).toBe('alpha beta…');
  });
});
