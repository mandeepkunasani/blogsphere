import sanitizeHtml from 'sanitize-html';

/**
 * Allow-list for HTML produced by the TipTap editor. Anything else (scripts, event handlers,
 * iframes, javascript: URLs, inline styles other than text-align) is stripped.
 */
const ARTICLE_POLICY: sanitizeHtml.IOptions = {
  allowedTags: [
    'p', 'h1', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 's', 'mark', 'a', 'ul', 'ol', 'li',
    'blockquote', 'pre', 'code', 'img', 'figure', 'figcaption', 'table', 'thead', 'tbody', 'tr',
    'th', 'td', 'colgroup', 'col', 'hr', 'br', 'span', 'sub', 'sup',
  ],
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
    code: ['class'],
    pre: ['class'],
    th: ['colspan', 'rowspan', 'colwidth', 'style'],
    td: ['colspan', 'rowspan', 'colwidth', 'style'],
    col: ['style', 'span'],
    p: ['style'],
    h1: ['style'],
    h2: ['style'],
    h3: ['style'],
    h4: ['style'],
  },
  allowedStyles: {
    '*': { 'text-align': [/^(left|right|center|justify)$/] },
    col: { width: [/^\d+(px|%)$/], 'min-width': [/^\d+(px|%)$/] },
  },
  allowedClasses: { code: [/^language-[\w-]+$/], pre: [/^language-[\w-]+$/] },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: { img: ['http', 'https'] },
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, target: '_blank', rel: 'noopener noreferrer nofollow' },
    }),
    img: (tagName, attribs) => ({ tagName, attribs: { ...attribs, loading: 'lazy' } }),
  },
};

export const sanitizeArticleHtml = (html: string) => sanitizeHtml(html, ARTICLE_POLICY);

/** Strip every tag: used for comments, newsletter text and plain-text extraction. */
export const toPlainText = (html: string) =>
  sanitizeHtml(html.replace(/<\/(p|h\d|li|blockquote|pre|tr)>/gi, '$& ').replace(/<br\s*\/?>/gi, ' '), {
    allowedTags: [],
    allowedAttributes: {},
  })
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

export const sanitizePlainText = (text: string) =>
  sanitizeHtml(text, { allowedTags: [], allowedAttributes: {}, disallowedTagsMode: 'escape' }).trim();

export const WORDS_PER_MINUTE = 238;

export function countWords(text: string) {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** Reading time in minutes: words at 238 wpm plus ~12 seconds per image, minimum 1. */
export function readingTimeMinutes(wordCount: number, imageCount = 0) {
  return Math.max(1, Math.round(wordCount / WORDS_PER_MINUTE + (imageCount * 12) / 60));
}

/** Sanitize editor output and derive every computed field stored on Article. */
export function processArticleContent(rawHtml: string) {
  const contentHtml = sanitizeArticleHtml(rawHtml ?? '');
  const contentText = toPlainText(contentHtml);
  const wordCount = countWords(contentText);
  const imageCount = (contentHtml.match(/<img\b/gi) ?? []).length;
  return { contentHtml, contentText, wordCount, readingTime: readingTimeMinutes(wordCount, imageCount) };
}

export const makeExcerpt = (text: string, max = 200) =>
  text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, '')}…`;
