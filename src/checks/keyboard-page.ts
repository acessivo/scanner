// Scripts that run inside the scanned page for the keyboard walk
// (SCANNER.md section 6). Plain JavaScript in strings, like
// browser/consent-page.ts, since the project has no DOM types. They only
// read the page, except FOCUS_SHEET, which adds and removes an overlay of
// numbered badges for the focus order screenshot.

import { HELPERS } from '../browser/consent-page.js';

/** Helpers shared by the keyboard scripts. */
const KEY_HELPERS = String.raw`
  ${HELPERS}
  const state = (window.__acessivoKeys = window.__acessivoKeys || { ids: new WeakMap(), next: 1, base: new WeakMap() });
  const idOf = (el) => {
    if (!state.ids.has(el)) state.ids.set(el, state.next++);
    return state.ids.get(el);
  };
  // The focused element, through open shadow roots.
  const deepActive = () => {
    let el = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    return el;
  };
  // A selector for an element, through open shadow roots (parts joined with " >>> ").
  const pathOf = (el) => {
    const parts = [];
    let node = el;
    while (node) {
      const root = node.getRootNode();
      if (root === document) {
        parts.unshift(cssPath(node));
        break;
      }
      const host = root.host;
      const within = [];
      for (let n = node; n && n !== host && n.nodeType === 1; n = n.parentNode && n.parentNode.nodeType === 1 ? n.parentNode : null) {
        const same = n.parentNode ? [...n.parentNode.children].filter((c) => c.tagName === n.tagName) : [];
        within.unshift(same.length > 1 ? n.tagName.toLowerCase() + ':nth-of-type(' + (same.indexOf(n) + 1) + ')' : n.tagName.toLowerCase());
      }
      parts.unshift(within.join(' > '));
      node = host;
    }
    return parts.join(' >>> ');
  };
  const openTag = (el) => {
    const html = el.outerHTML || '';
    const open = html.slice(0, html.indexOf('>') + 1);
    return open.length > 0 && open.length < 400 ? open : html.slice(0, 400);
  };
  const PROPS = [
    'outline-style', 'outline-width', 'outline-color', 'outline-offset', 'box-shadow',
    'border-top-color', 'border-bottom-color', 'border-left-color', 'border-right-color',
    'border-top-width', 'border-bottom-width', 'background-color', 'background-image',
    'color', 'text-decoration-line', 'text-decoration-thickness', 'transform', 'opacity', 'filter',
  ];
  const styleOf = (el) => {
    const s = getComputedStyle(el);
    const parts = PROPS.map((p) => s.getPropertyValue(p));
    for (const pseudo of ['::before', '::after']) {
      const ps = getComputedStyle(el, pseudo);
      if (ps.content && ps.content !== 'none') parts.push(PROPS.map((p) => ps.getPropertyValue(p)).join('|'));
    }
    return parts.join('|');
  };
  // How the element and what is around it look: itself, its parent and up to ten descendants.
  const lookOf = (el) => {
    const parts = [styleOf(el)];
    if (el.parentElement) parts.push(styleOf(el.parentElement));
    let n = 0;
    for (const child of el.querySelectorAll('*')) {
      if (n++ >= 10) break;
      parts.push(styleOf(child));
    }
    return parts.join('#');
  };
  const TABBABLE =
    'a[href], area[href], button, input:not([type=hidden]), select, textarea, iframe, summary, [tabindex], [contenteditable=""], [contenteditable=true], audio[controls], video[controls]';
`;

/**
 * Records how every element that can take focus looks without focus, so
 * the walk can tell whether focus changes how it looks without moving focus
 * away and back. Also moves focus to the start of the page.
 */
export const KEY_PREPARE = String.raw`() => {
  ${KEY_HELPERS}
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  window.scrollTo(0, 0);
  let n = 0;
  for (const el of all(document)) {
    if (!el.matches(TABBABLE) || el.tabIndex < 0) continue;
    state.base.set(el, lookOf(el));
    n++;
  }
  return n;
}`;

/** What the focused element is and how focus shows on it, after a press of Tab. */
export const KEY_STEP = String.raw`async ({ exclude }) => {
  ${KEY_HELPERS}
  // Wait for the scrolling that focus starts (smooth scrolling included) to end, for up to a second.
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
  let last = '';
  for (let i = 0; i < 60; i++) {
    await frame();
    const now = scrollX + ',' + scrollY;
    if (now === last) break;
    last = now;
  }
  const el = deepActive();
  if (!el || el === document.body || el === document.documentElement) return { kind: 'none' };
  const id = idOf(el);
  const tag = el.tagName.toLowerCase();
  const selector = pathOf(el);
  const r = el.getBoundingClientRect();
  const rect = { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height };
  const name = label(el).slice(0, 80);
  const excluded = exclude.some((sel) => {
    try {
      const b = document.querySelector(sel);
      return b && (b === el || b.contains(el));
    } catch { return false; }
  });
  if (tag === 'iframe') return { kind: 'frame', id, selector, html: openTag(el), name, rect, excluded };
  const s = getComputedStyle(el);
  const area = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
  const hidden = r.width * r.height < 1 || area < 1 || s.visibility === 'hidden' || Number(s.opacity) === 0;
  // Focus visible: does the element, its parent or its first descendants look different with focus?
  const base = state.base.get(el);
  const indicator = base === undefined ? null : base !== lookOf(el);
  // Focus not obscured: points of the element on screen, all covered by fixed or sticky content.
  let obscuredBy = null;
  if (!hidden) {
    const xs = [r.left + 2, (r.left + r.right) / 2, r.right - 2].map((x) => Math.min(Math.max(x, 0), innerWidth - 1));
    const ys = [r.top + 2, (r.top + r.bottom) / 2, r.bottom - 2].map((y) => Math.min(Math.max(y, 0), innerHeight - 1));
    let covered = 0;
    let total = 0;
    let by = null;
    for (const x of xs) for (const y of ys) {
      total++;
      const hit = document.elementFromPoint(x, y);
      if (!hit || hit === el || el.contains(hit) || hit.contains(el)) continue;
      let fixed = null;
      for (let n = hit; n && n.nodeType === 1; n = n.parentElement) {
        const p = getComputedStyle(n).position;
        if (p === 'fixed' || p === 'sticky') { fixed = n; break; }
      }
      if (!fixed || fixed.contains(el)) continue;
      covered++;
      by = by || fixed;
    }
    if (total > 0 && covered === total && by) obscuredBy = { selector: pathOf(by), label: label(by).slice(0, 60) };
  }
  const dialog = el.closest('dialog[open], [aria-modal=true]') !== null;
  return { kind: 'element', id, selector, html: openTag(el), name, tag, rect, hidden, indicator, obscuredBy, dialog, excluded, tabindex: el.tabIndex };
}`;

/**
 * Elements that look clickable (a pointer cursor) but cannot take focus, and
 * have nothing inside or around them that can: they may work only with a
 * mouse. Returns the outermost of each, at most `max`.
 */
export const POINTER_ONLY = String.raw`({ max }) => {
  ${KEY_HELPERS}
  const FOCUSABLE = TABBABLE + ', label, option';
  const out = [];
  for (const el of all(document)) {
    if (out.length >= max) break;
    if (!visible(el) || el === document.body || el === document.documentElement) continue;
    const s = getComputedStyle(el);
    if (s.cursor !== 'pointer') continue;
    const parent = el.parentElement;
    if (parent && getComputedStyle(parent).cursor === 'pointer') continue;
    if (el.matches(FOCUSABLE) || el.closest(FOCUSABLE) || el.querySelector(FOCUSABLE)) continue;
    if (el.matches(':disabled, [aria-disabled=true], [role=presentation], [role=none]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width * r.height < 16) continue;
    out.push({ selector: pathOf(el), html: openTag(el), name: label(el).slice(0, 80) });
  }
  return out;
}`;

/** Adds numbered badges at the focus stops, for the focus order screenshot. */
export const FOCUS_SHEET = String.raw`({ stops }) => {
  const layer = document.createElement('div');
  layer.id = '__acessivo-focus-sheet';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
  stops.forEach((s, i) => {
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;box-sizing:border-box;border:2px solid #c00000;';
    box.style.left = s.x + 'px';
    box.style.top = s.y + 'px';
    box.style.width = Math.max(4, s.width) + 'px';
    box.style.height = Math.max(4, s.height) + 'px';
    const badge = document.createElement('div');
    badge.textContent = String(i + 1);
    badge.style.cssText = 'position:absolute;left:-2px;top:-20px;min-width:18px;padding:1px 4px;font:bold 12px/16px sans-serif;color:#fff;background:#c00000;border-radius:3px;text-align:center;';
    box.appendChild(badge);
    layer.appendChild(box);
  });
  document.body.appendChild(layer);
  return true;
}`;

export const FOCUS_SHEET_REMOVE = String.raw`() => {
  const layer = document.getElementById('__acessivo-focus-sheet');
  if (layer) layer.remove();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  window.scrollTo(0, 0);
  return true;
}`;
