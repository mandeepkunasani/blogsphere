import DOMPurify from 'dompurify';

/**
 * Article HTML is sanitized on the server before it is stored. We sanitize again in the
 * browser as defence in depth, in case anything bypassed the API.
 */
export const safeHtml = (html: string) =>
  DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'script', 'iframe', 'form', 'input', 'object', 'embed'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick'],
    ADD_ATTR: ['target'],
  });
