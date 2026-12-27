// Scripts that run inside the scanned page for the motion, language, skip
// link and site checks (SCANNER.md section 6). Plain JavaScript in strings,
// like browser/consent-page.ts. They only read the page.

import { HELPERS } from '../browser/consent-page.js';

const CONTENT_HELPERS = String.raw`
  ${HELPERS}
  const openTag = (el) => {
    const html = el.outerHTML || '';
    const open = html.slice(0, html.indexOf('>') + 1);
    return open.length > 0 && open.length < 400 ? open : html.slice(0, 400);
  };
  const text = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const pathOf = (href) => {
    try {
      const u = new URL(href, location.href);
      if (u.origin !== location.origin) return u.href;
      return u.pathname.replace(/\/index\.html?$/, '/') + u.search;
    } catch { return href; }
  };
`;

/**
 * Moving, blinking and playing content after load: media playing (with
 * sound or not), long or endless animations, marquees, and carousels whose
 * slides change on their own within waitMs. Waits only when the page has
 * something that looks like a carousel.
 */
export const MOTION = String.raw`async ({ waitMs }) => {
  ${CONTENT_HELPERS}
  const out = { audio: [], moving: [] };
  for (const m of document.querySelectorAll('video, audio')) {
    const playing = !m.paused && !m.ended && m.currentTime > 0;
    // Browsers often block sound that starts without a click, so media set to play on its own counts too.
    const wantsToPlay = playing || m.autoplay;
    if (!wantsToPlay) continue;
    const long = !Number.isFinite(m.duration) || m.duration > 3 || m.loop;
    const sound = !m.muted && m.volume > 0;
    if (sound && long) {
      out.audio.push({ selector: cssPath(m), html: openTag(m), controls: m.controls, playing, duration: Number.isFinite(m.duration) ? Math.round(m.duration) : null });
    }
    if (!playing) continue;
    if (m.tagName === 'VIDEO' && visible(m) && (!Number.isFinite(m.duration) || m.duration > 5 || m.loop)) {
      out.moving.push({ selector: cssPath(m), html: openTag(m), what: 'video', controls: m.controls });
    }
  }
  for (const m of document.querySelectorAll('marquee')) {
    if (visible(m)) out.moving.push({ selector: cssPath(m), html: openTag(m), what: 'marquee', controls: false });
  }
  const seen = new Set();
  for (const a of document.getAnimations ? document.getAnimations() : []) {
    if (out.moving.length >= 20) break;
    if (a.playState !== 'running' || !a.effect) continue;
    const target = a.effect.target;
    if (!target || target.nodeType !== 1 || seen.has(target) || !visible(target)) continue;
    const t = a.effect.getComputedTiming();
    const endless = t.iterations === Infinity;
    if (!endless && !(t.activeDuration > 5000)) continue;
    // Changes of colour or opacity only can still blink; transforms and positions move.
    seen.add(target);
    out.moving.push({ selector: cssPath(target), html: openTag(target), what: endless ? 'endless animation' : 'animation longer than five seconds', controls: false });
  }
  const carousels = [...document.querySelectorAll('[aria-roledescription=carousel i], [class*=carousel i], [class*=slider i], [class*=swiper i], [class*=slick i], [class*=slideshow i]')]
    .filter((el) => visible(el) && !el.parentElement.closest('[aria-roledescription=carousel i], [class*=carousel i], [class*=slider i], [class*=swiper i], [class*=slick i], [class*=slideshow i]'))
    .slice(0, 5);
  if (carousels.length > 0) {
    const look = (el) => [...el.querySelectorAll('*')].slice(0, 60).map((c) => {
      const r = c.getBoundingClientRect();
      return Math.round(r.left) + ',' + Math.round(r.top) + ',' + (visible(c) ? 1 : 0) + ',' + getComputedStyle(c).opacity;
    }).join(';') + '|' + text(el).slice(0, 200);
    const before = carousels.map(look);
    // Compared every half second, since slides that cycle can be back to the first at any one moment.
    const changed = carousels.map(() => false);
    for (let waited = 0; waited < waitMs && changed.some((c) => !c); waited += 500) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(500, waitMs - waited)));
      carousels.forEach((el, i) => {
        if (look(el) !== before[i]) changed[i] = true;
      });
    }
    carousels.forEach((el, i) => {
      if (!changed[i]) return;
      const pause = [...el.querySelectorAll('button, [role=button]'), ...(el.parentElement ? el.parentElement.querySelectorAll('button, [role=button]') : [])]
        .some((b) => /pause|stop|parar|pausa|arr[eê]t|anhalten/i.test(label(b)));
      out.moving.push({ selector: cssPath(el), html: openTag(el), what: 'carousel', controls: pause });
    });
  }
  return out;
}`;

/**
 * Skip links among the first focusable elements: in-page links whose
 * target does not exist on the page.
 */
export const SKIP_LINKS = String.raw`() => {
  ${CONTENT_HELPERS}
  const first = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [tabindex]')]
    .filter((el) => el.tabIndex >= 0)
    .slice(0, 5);
  const out = [];
  for (const el of first) {
    if (el.tagName !== 'A') continue;
    const href = el.getAttribute('href') || '';
    if (!href.startsWith('#') || href.length < 2) continue;
    let id = href.slice(1);
    try { id = decodeURIComponent(id); } catch { /* keep as written */ }
    if (document.getElementById(id) || document.getElementsByName(id).length > 0) continue;
    out.push({ selector: cssPath(el), html: openTag(el), target: href, name: label(el) });
  }
  return out;
}`;

/**
 * Passages of text with the language that applies to them (the nearest
 * lang attribute), and the page's language with a sample of its text.
 */
export const TEXT_BLOCKS = String.raw`() => {
  ${CONTENT_HELPERS}
  const pageLang = document.documentElement.getAttribute('lang') || '';
  const blocks = [];
  for (const el of document.querySelectorAll('p, li, blockquote, dd, td, figcaption, h1, h2, h3, h4, h5, h6')) {
    if (blocks.length >= 200) break;
    if (!visible(el) || el.closest('pre, code, script, style, [translate=no]')) continue;
    // Leave out blocks inside a block already taken.
    if (el.parentElement && el.parentElement.closest('p, li, blockquote, dd, td, figcaption')) continue;
    const t = text(el);
    if (t.split(' ').length < 20) continue;
    const owner = el.closest('[lang]');
    blocks.push({ selector: cssPath(el), html: openTag(el), lang: owner ? owner.getAttribute('lang') : '', text: t.slice(0, 1500) });
  }
  const main = document.querySelector('main, [role=main]') || document.body;
  return { pageLang, pageText: main ? text(main).slice(0, 5000) : '', blocks };
}`;

/**
 * What the site checks compare across pages: the title, the navigation
 * landmarks with their links in order, and the links and buttons in the
 * header, navigation and footer with their names and targets.
 */
export const PAGE_FACTS = String.raw`() => {
  ${CONTENT_HELPERS}
  const NAV = 'nav, [role=navigation]';
  const AREAS = 'header, nav, footer, [role=banner], [role=navigation], [role=contentinfo]';
  const navs = [...document.querySelectorAll(NAV)]
    .filter((n) => visible(n) && !n.parentElement.closest(NAV))
    .slice(0, 10)
    .map((n, index) => ({
      selector: cssPath(n),
      html: openTag(n),
      name: (n.getAttribute('aria-label') || '').trim().toLowerCase(),
      index,
      links: [...n.querySelectorAll('a[href]')].filter(visible).slice(0, 80).map((a) => ({ path: pathOf(a.href), text: text(a).toLowerCase() })),
    }));
  const repeated = [];
  for (const el of document.querySelectorAll('a[href], button')) {
    if (repeated.length >= 200) break;
    if (!el.closest(AREAS) || !visible(el)) continue;
    const name = label(el);
    if (!name) continue;
    repeated.push({
      selector: cssPath(el),
      html: openTag(el),
      target: el.tagName === 'A' ? pathOf(el.href) : 'button:' + (el.getAttribute('aria-controls') || el.getAttribute('type') || ''),
      name,
    });
  }
  const titleEl = document.querySelector('title');
  return { title: document.title, titleHtml: titleEl ? titleEl.outerHTML.slice(0, 300) : '<title></title>', path: pathOf(location.href), navs, controls: repeated };
}`;
