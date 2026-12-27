// Scripts that run inside the scanned page to mark it "covered by a pop-up"
// or "behind a gate" (SCANNER.md section 5). Like those in consent-page.ts,
// they are plain JavaScript in strings, called through runInPage, and only
// read the page.

import { HELPERS } from './consent-page.js';

/** Shared by both scripts: dialogs and overlays, and a short label for them. */
const OVERLAY_HELPERS = String.raw`
  const isDialog = (el) => el.matches('[role=dialog], [role=alertdialog], dialog[open]');
  const isOverlay = (el) => {
    if (isDialog(el)) return true;
    const p = getComputedStyle(el).position;
    return p === 'fixed' || p === 'sticky';
  };
  const inChrome = (el) =>
    !!el.closest('header, nav, footer, [role=banner], [role=navigation], [role=contentinfo]') && !isDialog(el);
  const share = (el) => {
    const r = el.getBoundingClientRect();
    const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    return viewportArea() > 0 ? (w * h) / viewportArea() : 0;
  };
  const nameOf = (el) => {
    const aria = (el.getAttribute('aria-label') || '').trim();
    if (aria) return aria;
    const ids = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    const byId = ids.map((id) => document.getElementById(id)?.textContent || '').join(' ').trim();
    if (byId) return byId;
    const heading = el.querySelector('h1, h2, h3, h4, [role=heading]');
    const text = (heading ? heading.innerText : el.innerText) || '';
    return text.replace(/\s+/g, ' ').trim();
  };
  const short = (text) => (text.length > 80 ? text.slice(0, 77).trimEnd() + '...' : text);
`;

/**
 * Finds a pop-up that covers most of the viewport or holds focus: a visible
 * modal dialog, or a dialog, fixed or sticky element covering at least
 * `share` of the viewport. Leaves out the elements matching `exclude` (a
 * cookie banner left in place), page chrome, empty backdrops and full
 * screen containers that hold the page itself. Returns the outermost one,
 * or null.
 */
export const COVERED = String.raw`({ exclude, minShare }) => {
  ${HELPERS}
  ${OVERLAY_HELPERS}
  const skip = exclude.flatMap((s) => { try { return [...document.querySelectorAll(s)]; } catch { return []; } });
  const excluded = (el) => skip.some((x) => x === el || x.contains(el) || el.contains(x));
  const bodyText = norm(document.body ? document.body.innerText : '').length;
  const holdsPage = (el) =>
    !!el.querySelector('main, [role=main]') ||
    (bodyText > 200 && norm(el.innerText).length > bodyText * 0.6);
  const modal = (el) => {
    try { if (el.matches(':modal')) return true; } catch {}
    return isDialog(el) && el.getAttribute('aria-modal') === 'true';
  };
  const found = [];
  for (const el of all(document)) {
    if (!isOverlay(el) || inChrome(el) || excluded(el)) continue;
    if (!visible(el)) continue;
    const text = norm(el.innerText);
    if (text === '' && controls(el).length === 0) continue;
    const s = share(el);
    const m = modal(el) && s > 0;
    if (!m && s < minShare) continue;
    if (holdsPage(el)) continue;
    found.push({ el, share: s, modal: m });
  }
  const outer = found.filter((f) => !found.some((o) => o !== f && o.el.contains(f.el)));
  const best = outer.sort((a, b) => Number(b.modal) - Number(a.modal) || b.share - a.share)[0];
  if (!best) return null;
  const name = short(nameOf(best.el));
  return {
    selector: cssPath(best.el),
    share: Math.round(best.share * 100),
    modal: best.modal,
    ...(name ? { label: name } : {}),
  };
}`;

/**
 * Finds an age gate, a paywall or a sign-in wall: a visible block holding a
 * control whose text has one of the phrases, or a dialog or overlay with a
 * password field. Age gates and sign-in walls must be a dialog or overlay,
 * or cover a third of the viewport. Returns the kind, the phrase found and
 * a selector, or null.
 */
export const GATE = String.raw`({ age, paywall }) => {
  ${HELPERS}
  ${OVERLAY_HELPERS}
  const ageWords = age.map(norm);
  const payWords = paywall.map(norm);
  const blocks = all(document).filter((el) => {
    if (!visible(el) || inChrome(el)) return false;
    const text = norm(el.innerText);
    return text.length > 0 && text.length <= 1500;
  });
  // The smallest block for each phrase is the most precise selector.
  const smallest = (list) =>
    list.filter((el) => !list.some((o) => o !== el && el.contains(o)))[0];
  const big = (el) => isOverlay(el) || share(el) >= 0.33 ||
    !!el.closest('[role=dialog], [role=alertdialog], dialog[open]');
  for (const [kind, words, needsBig] of [['age', ageWords, true], ['paywall', payWords, false]]) {
    for (const w of words) {
      const hits = blocks.filter((el) => norm(el.innerText).includes(w));
      // The block, or a block around it, must hold a control to answer it.
      const answerable = hits.filter((el) => {
        for (let n = el; n && n !== document.body; n = n.parentElement) {
          if (controls(n).length > 0 || n.querySelector('input, select')) return true;
          if (norm(n.innerText).length > 1500) return false;
        }
        return false;
      });
      const shown = needsBig
        ? answerable.filter((el) => {
            for (let n = el; n && n !== document.body; n = n.parentElement) if (big(n)) return true;
            return false;
          })
        : answerable;
      const el = smallest(shown);
      if (el) return { kind, phrase: w, selector: cssPath(el) };
    }
  }
  for (const input of all(document).filter((el) => el.matches('input[type=password]') && visible(el))) {
    for (let n = input.parentElement; n && n !== document.body; n = n.parentElement) {
      if (isOverlay(n) && share(n) >= 0.33 && !inChrome(n)) {
        return { kind: 'sign-in', selector: cssPath(n) };
      }
    }
  }
  return null;
}`;
