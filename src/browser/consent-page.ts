// Scripts that run inside the scanned page, for cookie banners and pop-ups.
// They are plain JavaScript in strings because the project has no DOM types;
// each is a function expression called with one JSON argument through
// runInPage. They only read the page, except HIDE and MARK_CONTROL, which
// change it on purpose (hiding a banner, tagging a control to activate).

import type { Frame } from 'playwright';

/** Shared helpers, placed at the start of every script. */
export const HELPERS = String.raw`
  const visible = (el) => {
    if (!el || !el.getClientRects || el.getClientRects().length === 0) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0;
  };
  // Every element under root, including inside open shadow roots.
  const all = (root) => {
    const out = [];
    const walk = (node) => {
      for (const el of node.querySelectorAll('*')) {
        out.push(el);
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    walk(root);
    return out;
  };
  const norm = (text) =>
    (text || '').toLowerCase().replace(/[×✕✖×✕✖]/g, ' ').replace(/\s+/g, ' ').trim();
  const label = (el) =>
    norm(el.getAttribute('aria-label') || el.innerText || el.value || el.getAttribute('title') || '');
  // A CSS selector for an element in the light DOM of its document.
  const cssPath = (el) => {
    if (el.id && document.querySelectorAll('#' + CSS.escape(el.id)).length === 1) {
      return '#' + CSS.escape(el.id);
    }
    const parts = [];
    for (let node = el; node && node.nodeType === 1 && node !== document.documentElement; node = node.parentElement) {
      if (node.id && document.querySelectorAll('#' + CSS.escape(node.id)).length === 1) {
        parts.unshift('#' + CSS.escape(node.id));
        return parts.join(' > ');
      }
      const tag = node.tagName.toLowerCase();
      const same = node.parentElement
        ? [...node.parentElement.children].filter((c) => c.tagName === node.tagName)
        : [];
      parts.unshift(same.length > 1 ? tag + ':nth-of-type(' + (same.indexOf(node) + 1) + ')' : tag);
    }
    return parts.length ? 'html > ' + parts.join(' > ') : 'html';
  };
  const controls = (root) =>
    all(root).filter(
      (el) =>
        (el.matches('button, a[href], input[type=button], input[type=submit], [role=button], [role=link]')) &&
        visible(el),
    );
  const viewportArea = () => innerWidth * innerHeight;
  const covers = (el, share) => {
    const r = el.getBoundingClientRect();
    const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    return w * h >= viewportArea() * share;
  };
`;

/**
 * Finds a cookie banner by its look: a visible dialog, or a fixed or sticky
 * element, whose text names cookies or consent and which holds controls.
 * Returns the outermost match, or null.
 */
export const DETECT_HEURISTIC = String.raw`(words) => {
  ${HELPERS}
  const strong = words.map(norm);
  const candidates = [];
  for (const el of all(document)) {
    if (el.closest('header, nav, footer, [role=banner], [role=navigation], [role=contentinfo]') &&
        !el.matches('[role=dialog], [role=alertdialog], dialog')) continue;
    const s = getComputedStyle(el);
    const dialog = el.matches('[role=dialog], [role=alertdialog], dialog[open]');
    if (!dialog && s.position !== 'fixed' && s.position !== 'sticky') continue;
    if (!visible(el) || !covers(el, 0.02)) continue;
    const text = norm(el.innerText);
    if (text.length === 0 || text.length > 4000) continue;
    if (!strong.some((w) => text.includes(w))) continue;
    if (controls(el).length === 0) continue;
    candidates.push(el);
  }
  const outer = candidates.filter((el) => !candidates.some((o) => o !== el && o.contains(el)));
  const el = outer[0];
  if (!el) return null;
  return { selector: cssPath(el) };
}`;

/**
 * Tags the best matching choice control inside the banner with
 * data-acessivo-control, so Playwright can find it even inside shadow roots.
 * Returns its label, or null.
 */
export const MARK_CONTROL = String.raw`({ selector, words, avoid }) => {
  ${HELPERS}
  const banner = document.querySelector(selector);
  if (!banner) return null;
  const escape = (w) => w.replace(/[.*+?^$\{\}()|[\]\\]/g, '\\$&');
  // 3: the whole label; 2: the start of it; 1: a whole word or phrase in a short label.
  const score = (text, w) =>
    text === w ? 3 : text.startsWith(w + ' ') ? 2
      : text.length <= 40 && new RegExp('(^|[^\\p{L}\\p{N}])' + escape(w) + '($|[^\\p{L}\\p{N}])', 'u').test(text) ? 1 : 0;
  const wanted = words.map(norm);
  const avoided = avoid.map(norm);
  let best = null;
  let bestScore = 0;
  const roots = banner.shadowRoot ? [banner.shadowRoot, banner] : [banner];
  for (const el of roots.flatMap(controls)) {
    const text = label(el);
    if (!text) continue;
    // In accept mode, "accept only necessary" is a way to decline, not to accept.
    if (avoided.some((w) => score(text, w) >= 2)) continue;
    for (const w of wanted) {
      const s = score(text, w);
      if (s > bestScore) {
        best = el;
        bestScore = s;
      }
    }
  }
  if (!best) return null;
  for (const old of all(document).filter((e) => e.hasAttribute('data-acessivo-control'))) {
    old.removeAttribute('data-acessivo-control');
  }
  best.setAttribute('data-acessivo-control', '');
  // The label as written, for the report.
  return (best.getAttribute('aria-label') || best.innerText || best.value || '').replace(/\s+/g, ' ').trim();
}`;

/** Removes the tag MARK_CONTROL added. */
export const UNMARK_CONTROL = String.raw`() => {
  ${HELPERS}
  for (const el of all(document).filter((e) => e.hasAttribute('data-acessivo-control'))) {
    el.removeAttribute('data-acessivo-control');
  }
  return true;
}`;

/** What assistive technologies are told about the banner. */
export const SEMANTICS = String.raw`(selector) => {
  ${HELPERS}
  const banner = document.querySelector(selector);
  if (!banner) return null;
  const dialogEl = banner.matches('[role=dialog], [role=alertdialog], dialog')
    ? banner
    : banner.querySelector('[role=dialog], [role=alertdialog], dialog') ||
      (banner.shadowRoot && banner.shadowRoot.querySelector('[role=dialog], [role=alertdialog], dialog'));
  const named = (el) => {
    if (!el) return false;
    if (norm(el.getAttribute('aria-label'))) return true;
    const ids = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    const root = el.getRootNode();
    return ids.some((id) => norm((root.getElementById ? root.getElementById(id) : document.getElementById(id))?.textContent));
  };
  let isModal = false;
  try { isModal = !!dialogEl && dialogEl.matches(':modal'); } catch {}
  const ariaModal = !!dialogEl && dialogEl.getAttribute('aria-modal') === 'true';
  // A backdrop: another fixed element covering most of the screen, with no text.
  const backdrop = [...document.querySelectorAll('body *')].some(
    (el) => !banner.contains(el) && !el.contains(banner) && getComputedStyle(el).position === 'fixed' &&
      visible(el) && covers(el, 0.9) && norm(el.innerText) === '',
  );
  const looksModal = covers(banner, 0.9) || backdrop || isModal || ariaModal;
  // The rest of the page hidden from assistive technologies.
  const others = [...document.body.children].filter((el) => !el.contains(banner) && visible(el));
  const backgroundHidden = others.length > 0 && others.every((el) => el.inert || el.closest('[aria-hidden=true], [inert]'));
  return {
    hasDialogRole: !!dialogEl,
    named: named(dialogEl),
    isModal,
    ariaModal,
    looksModal,
    backgroundHidden,
  };
}`;

/** Whether the focused element is the banner or inside it. */
export const FOCUS_IN = String.raw`(selector) => {
  const banner = document.querySelector(selector);
  if (!banner || !document.activeElement) return false;
  return banner.contains(document.activeElement) || banner === document.activeElement;
}`;

/** Moves focus back to the start of the page, as for a new visitor. */
export const FOCUS_RESET = String.raw`() => {
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  window.scrollTo(0, 0);
  return true;
}`;

/** Whether the banner is still showing. */
export const STILL_SHOWING = String.raw`(selector) => {
  ${HELPERS}
  const banner = document.querySelector(selector);
  if (!banner || !visible(banner)) return false;
  const r = banner.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}`;

/**
 * Hides a banner without answering it: removes it and any backdrop, and
 * undoes the usual side effects (scrolling locked, the rest of the page made
 * inert or hidden from assistive technologies).
 */
export const HIDE = String.raw`(selector) => {
  ${HELPERS}
  const banner = selector ? document.querySelector(selector) : null;
  if (banner) banner.remove();
  for (const el of [...document.querySelectorAll('body *')]) {
    if (getComputedStyle(el).position === 'fixed' && visible(el) && covers(el, 0.9) && norm(el.innerText) === '') {
      el.remove();
    }
  }
  for (const el of [document.documentElement, document.body]) {
    if (getComputedStyle(el).overflow === 'hidden' || getComputedStyle(el).overflowY === 'hidden') {
      el.style.setProperty('overflow', 'visible', 'important');
    }
    if (getComputedStyle(el).position === 'fixed') el.style.setProperty('position', 'static', 'important');
  }
  for (const el of document.body.children) {
    if (el.inert) el.inert = false;
    if (el.getAttribute('aria-hidden') === 'true') el.removeAttribute('aria-hidden');
  }
  return true;
}`;

/**
 * The pop-up a close control belongs to: its nearest dialog, or its nearest
 * fixed or sticky ancestor. Returns a selector, or null.
 */
export const POPUP_CONTAINER = String.raw`(selector) => {
  ${HELPERS}
  const control = document.querySelector(selector);
  if (!control) return null;
  for (let el = control.parentElement; el && el !== document.body; el = el.parentElement) {
    const s = getComputedStyle(el);
    if (el.matches('[role=dialog], [role=alertdialog], dialog') || s.position === 'fixed' || s.position === 'sticky') {
      return cssPath(el);
    }
  }
  return null;
}`;

/** Whether the page has the IAB Transparency and Consent Framework API. */
export const HAS_TCF = String.raw`() => typeof window.__tcfapi === 'function'`;

/** Whether the given global, such as "OneTrust", exists. */
export const HAS_GLOBAL = String.raw`(path) => {
  let value = window;
  for (const part of path.split('.')) {
    if (value == null) return false;
    value = value[part];
  }
  return value != null;
}`;

/**
 * Calls platform functions in order, such as "OneTrust.RejectAll", with
 * their arguments, waiting for any promise. False when one is missing.
 */
export const CALL_FUNCTIONS = String.raw`async (calls) => {
  for (const call of calls) {
    const parts = call.function.split('.');
    let owner = window;
    for (const part of parts.slice(0, -1)) {
      if (owner == null) return false;
      owner = owner[part];
    }
    const fn = owner == null ? undefined : owner[parts[parts.length - 1]];
    if (typeof fn !== 'function') return false;
    await fn.apply(owner, call.args || []);
  }
  return true;
}`;

/** The outer HTML of an element, cut to a readable length. */
export const OUTER_HTML = String.raw`(selector) => {
  const el = document.querySelector(selector);
  if (!el) return '';
  const html = el.outerHTML;
  const open = html.slice(0, html.indexOf('>') + 1);
  return open.length > 0 && open.length < 400 ? open : html.slice(0, 400);
}`;

/** Runs one of the scripts above in a frame, with one JSON argument. */
export async function runInPage<T>(frame: Frame, script: string, arg?: unknown): Promise<T> {
  return frame.evaluate<T>(`(${script})(${JSON.stringify(arg ?? null)})`);
}
