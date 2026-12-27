// Scripts that run inside the scanned page for the layout checks
// (SCANNER.md section 6). Plain JavaScript in strings, like
// browser/consent-page.ts. They only read the page, except
// TEXT_SPACING_ON and TEXT_SPACING_OFF, which add and remove a style sheet.

import { HELPERS } from '../browser/consent-page.js';

const LAYOUT_HELPERS = String.raw`
  ${HELPERS}
  const openTag = (el) => {
    const html = el.outerHTML || '';
    const open = html.slice(0, html.indexOf('>') + 1);
    return open.length > 0 && open.length < 400 ? open : html.slice(0, 400);
  };
  const ownText = (el) =>
    [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
`;

/** Waits for layout to settle after a change: two animation frames and a short pause. */
export const SETTLE = String.raw`async () => {
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
  await frame();
  await frame();
  await new Promise((resolve) => setTimeout(resolve, 150));
  return true;
}`;

/**
 * Elements whose text is cut off: they hide overflow (or end text with an
 * ellipsis) and their content is larger than they are. Visually hidden
 * text (a few pixels in size) and scrolling containers are left out.
 * Returns a key per element (its selector) with its HTML.
 */
export const CLIPPED = String.raw`() => {
  ${LAYOUT_HELPERS}
  const out = [];
  for (const el of document.body ? document.body.querySelectorAll('*') : []) {
    if (out.length >= 200) break;
    if (!visible(el)) continue;
    const s = getComputedStyle(el);
    const hidesX = s.overflowX === 'hidden' || s.overflowX === 'clip';
    const hidesY = s.overflowY === 'hidden' || s.overflowY === 'clip';
    if (!hidesX && !hidesY && s.textOverflow !== 'ellipsis') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    const text = (el.innerText || '').trim();
    if (text.length < 2) continue;
    if (!ownText(el) && el.children.length > 3) continue;
    const overX = (hidesX || s.textOverflow === 'ellipsis') && el.scrollWidth > el.clientWidth + 1;
    const overY = hidesY && el.scrollHeight > el.clientHeight + 1;
    if (!overX && !overY) continue;
    out.push({ selector: cssPath(el), html: openTag(el), text: text.slice(0, 80) });
  }
  return out;
}`;

/**
 * Whether the page scrolls sideways at the current width, and the
 * elements where the overflow starts: they reach past the right edge while
 * their parent does not. At most ten.
 */
export const HORIZONTAL = String.raw`() => {
  ${LAYOUT_HELPERS}
  const width = document.documentElement.clientWidth;
  const scrollWidth = Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0);
  if (scrollWidth <= width + 1) return { scrolls: false, width, scrollWidth, offenders: [] };
  const offenders = [];
  const inScroller = (el) => {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const o = getComputedStyle(n).overflowX;
      if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true;
    }
    return false;
  };
  for (const el of document.body.querySelectorAll('*')) {
    if (offenders.length >= 10) break;
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.right + scrollX <= width + 1) continue;
    if (getComputedStyle(el).position === 'fixed') continue;
    if (inScroller(el)) continue;
    const p = el.parentElement;
    if (p && p !== document.body && p.getBoundingClientRect().right + scrollX > width + 1) continue;
    offenders.push({
      selector: cssPath(el),
      html: openTag(el),
      tag: el.tagName.toLowerCase(),
      right: Math.round(r.right + scrollX),
      // Content that may need two-dimensional layout (WCAG 1.4.10 exception).
      twoD: el.matches('table, img, picture, video, canvas, svg, iframe, pre, code, [role=grid], [role=img], [role=application]') ||
        el.closest('table, pre, [role=grid]') !== null,
    });
  }
  return { scrolls: true, width, scrollWidth, offenders };
}`;

/** The WCAG 1.4.12 text spacing values, as a style sheet that wins over the page's. */
export const TEXT_SPACING_ON = String.raw`() => {
  const style = document.createElement('style');
  style.id = '__acessivo-text-spacing';
  style.textContent =
    '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }' +
    ' p { margin-bottom: 2em !important; }';
  document.head.appendChild(style);
  return true;
}`;

export const TEXT_SPACING_OFF = String.raw`() => {
  const style = document.getElementById('__acessivo-text-spacing');
  if (style) style.remove();
  return true;
}`;

/**
 * What a page shows in the current orientation: the length of its visible
 * text, whether the page is rotated with a transform, and any visible
 * message asking to rotate the device.
 */
export const ORIENTATION = String.raw`() => {
  ${LAYOUT_HELPERS}
  const text = (document.body ? document.body.innerText : '').replace(/\s+/g, ' ').trim();
  let rotated = null;
  for (const el of [document.documentElement, document.body, document.querySelector('main')]) {
    if (!el) continue;
    const t = getComputedStyle(el).transform;
    if (t && t !== 'none') {
      const m = /matrix\(([^,]+),\s*([^,]+)/.exec(t);
      if (m && Math.abs(Number(m[1])) < 0.1 && Math.abs(Number(m[2])) > 0.9) rotated = cssPath(el);
    }
  }
  const words = /(rotate|turn) (your |the )?(device|phone|screen|tablet)|(portrait|landscape) (mode|orientation) (only|is required|required)|gire (o|seu) (dispositivo|telem[oó]vel|celular)|tournez votre|drehen sie ihr|gira (il|tu) (dispositivo|tel[eé]fono)/i;
  let message = null;
  for (const el of document.body ? document.body.querySelectorAll('*') : []) {
    if (!visible(el) || !ownText(el)) continue;
    if (words.test(el.textContent || '')) {
      message = { selector: cssPath(el), html: openTag(el), text: el.textContent.trim().slice(0, 120) };
      break;
    }
  }
  return { textLength: text.length, rotated, message };
}`;
