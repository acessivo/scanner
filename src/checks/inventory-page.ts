// The script that takes the page inventory (SCANNER.md section 8, "Inventory
// driven prompts"). Plain JavaScript in a string, like the other page
// scripts. It only reads the page.

import { HELPERS } from '../browser/consent-page.js';

/**
 * Lists what the manual guidelines point auditors at: images, media,
 * headings, landmarks, links, controls, form fields, widgets, pointer
 * interactions, timing, content on hover, documents, tables and languages.
 * Each list keeps the first `max` items in document order and counts all.
 */
export const INVENTORY = String.raw`({ max }) => {
  ${HELPERS}
  const clip = (s, n = 160) => {
    const t = (s || '').replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, n - 1) + '…' : t;
  };
  const textOf = (el) => clip(el.innerText || el.textContent || '');
  const byIds = (ids) =>
    (ids || '').split(/\s+/).filter(Boolean)
      .map((id) => document.getElementById(id))
      .filter(Boolean)
      .map((n) => (n.innerText || n.textContent || '').trim())
      .join(' ');
  // A simplified accessible name: aria-labelledby, aria-label, alt, labels,
  // then the text and title. Good enough to judge names by eye.
  const nameOf = (el) => {
    const by = byIds(el.getAttribute('aria-labelledby'));
    if (by.trim()) return clip(by);
    const aria = el.getAttribute('aria-label');
    if (aria && aria.trim()) return clip(aria);
    if (el.matches('img, area, input[type=image]')) {
      const alt = el.getAttribute('alt');
      if (alt !== null) return clip(alt);
    }
    if (el.labels && el.labels.length > 0) {
      return clip([...el.labels].map((l) => l.innerText || l.textContent || '').join(' '));
    }
    if (el.matches('input[type=button], input[type=submit], input[type=reset]')) return clip(el.value);
    if (!el.matches('input, select, textarea')) {
      // Text of the element, with the alt text of images inside it.
      let t = '';
      const walk = (n) => {
        for (const c of n.childNodes) {
          if (c.nodeType === 3) t += c.textContent;
          else if (c.nodeType === 1) {
            if (c.matches('img[alt]')) t += ' ' + c.getAttribute('alt') + ' ';
            else if (!c.matches('[aria-hidden=true], script, style')) walk(c);
          }
        }
      };
      walk(el);
      if (t.trim()) return clip(t);
    }
    const title = el.getAttribute('title');
    if (title && title.trim()) return clip(title);
    const placeholder = el.getAttribute('placeholder');
    return placeholder ? clip(placeholder) : '';
  };
  const hidden = (el) => !visible(el) || el.closest('[aria-hidden=true], [inert]') !== null;
  const lists = {};
  const counts = {};
  const add = (key, item) => {
    counts[key] = (counts[key] || 0) + 1;
    lists[key] = lists[key] || [];
    if (lists[key].length < max) lists[key].push(item);
  };
  const elements = all(document);

  // Images: img, role=img, svg with a name or role, input type=image, CSS background images left out.
  for (const el of elements) {
    if (!el.matches('img, [role=img], svg, input[type=image], area[href]')) continue;
    if (el.matches('svg') && el.closest('[role=img], button, a') && !el.matches('[role=img]')) continue;
    if (el.matches('svg') && !el.matches('[role=img]') && !el.getAttribute('aria-label') && !el.querySelector('title')) {
      if (el.getAttribute('aria-hidden') === 'true' || hidden(el)) continue;
    }
    if (hidden(el) && !el.matches('area')) continue;
    const r = el.getBoundingClientRect();
    const alt = el.hasAttribute('alt') ? el.getAttribute('alt') : null;
    const role = el.getAttribute('role');
    const decorative = alt === '' || role === 'presentation' || role === 'none';
    const name = el.matches('svg') && !el.getAttribute('aria-label') && el.querySelector('title')
      ? clip(el.querySelector('title').textContent)
      : nameOf(el);
    add('images', {
      selector: cssPath(el),
      tag: el.tagName.toLowerCase(),
      ...(el.currentSrc || el.getAttribute('src') ? { src: clip(el.currentSrc || el.getAttribute('src'), 300) } : {}),
      alt,
      name,
      decorative,
      width: Math.round(r.width),
      height: Math.round(r.height),
      inLink: el.closest('a[href], button') !== null,
    });
  }

  // Video, audio and embedded players.
  const players = /youtube|youtu\.be|vimeo|dailymotion|wistia|brightcove|jwplayer|soundcloud|spotify|kaltura|twitch|facebook\.com\/plugins\/video/i;
  for (const el of elements) {
    let kind;
    if (el.matches('video')) kind = 'video';
    else if (el.matches('audio')) kind = 'audio';
    else if (el.matches('iframe, embed, object') && players.test(el.getAttribute('src') || el.getAttribute('data') || '')) kind = 'embedded player';
    else continue;
    const tracks = el.matches('video, audio')
      ? [...el.querySelectorAll('track')].map((t) => ({ kind: t.kind || 'subtitles', ...(t.srclang ? { lang: t.srclang } : {}), ...(t.label ? { label: clip(t.label, 80) } : {}) }))
      : [];
    add('media', {
      selector: cssPath(el),
      kind,
      ...(el.currentSrc || el.getAttribute('src') ? { src: clip(el.currentSrc || el.getAttribute('src'), 300) } : {}),
      name: nameOf(el),
      autoplay: el.hasAttribute('autoplay') || /[?&]autoplay=1/.test(el.getAttribute('src') || ''),
      controls: el.matches('iframe, embed, object') ? true : el.hasAttribute('controls'),
      muted: el.matches('video, audio') ? el.muted : false,
      tracks,
    });
  }

  // Headings, including role=heading, in document order.
  for (const el of elements) {
    if (!el.matches('h1, h2, h3, h4, h5, h6, [role=heading]') || hidden(el)) continue;
    const level = el.matches('[role=heading]')
      ? Number(el.getAttribute('aria-level')) || 2
      : Number(el.tagName.slice(1));
    add('headings', { selector: cssPath(el), level, text: nameOf(el) });
  }

  // Landmarks: the HTML elements that map to landmark roles, and explicit roles.
  const landmarkRole = (el) => {
    const role = el.getAttribute('role');
    if (role && /^(banner|navigation|main|complementary|contentinfo|search|form|region)$/.test(role)) return role;
    if (role) return null;
    const sectioning = el.parentElement && el.parentElement.closest('article, aside, main, nav, section');
    switch (el.tagName) {
      case 'HEADER': return sectioning ? null : 'banner';
      case 'FOOTER': return sectioning ? null : 'contentinfo';
      case 'NAV': return 'navigation';
      case 'MAIN': return 'main';
      case 'ASIDE': return 'complementary';
      case 'SEARCH': return 'search';
      case 'FORM': return nameOf(el) && (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) ? 'form' : null;
      case 'SECTION': return el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') ? 'region' : null;
      default: return null;
    }
  };
  for (const el of elements) {
    if (hidden(el)) continue;
    const role = landmarkRole(el);
    if (!role) continue;
    const name = el.getAttribute('aria-label') || byIds(el.getAttribute('aria-labelledby'));
    add('landmarks', { selector: cssPath(el), role, name: clip(name || '') });
  }

  // Links, with where they go; documents are listed separately as well.
  const docs = /\.(pdf|docx?|xlsx?|pptx?|odt|ods|odp|rtf|epub|csv)(?:[?#]|$)/i;
  for (const el of elements) {
    if (!el.matches('a[href], [role=link], area[href]') || (hidden(el) && !el.matches('area'))) continue;
    const href = el.getAttribute('href') || '';
    let url = href;
    try { url = new URL(href, location.href).href; } catch {}
    const item = { selector: cssPath(el), name: nameOf(el), href: clip(url, 300), newWindow: el.getAttribute('target') === '_blank' };
    add('links', item);
    const m = docs.exec(url.split('#')[0]);
    if (m) add('documents', { selector: item.selector, name: item.name, href: item.href, type: m[1].toLowerCase() });
  }

  // Buttons and other controls, with the visible text when it differs from the name.
  const controlSel = 'button, input[type=button], input[type=submit], input[type=reset], input[type=image], summary, [role=button], [role=checkbox], [role=switch], [role=radio], [role=tab], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=option], [role=slider], [role=spinbutton], [role=combobox], [role=treeitem]';
  for (const el of elements) {
    if (!el.matches(controlSel) || hidden(el)) continue;
    const name = nameOf(el);
    const visibleText = el.matches('input') ? clip(el.value) : textOf(el);
    add('controls', {
      selector: cssPath(el),
      role: el.getAttribute('role') || (el.matches('summary') ? 'summary' : 'button'),
      name,
      visibleText,
    });
  }

  // Form fields: label, required state, autocomplete and instructions.
  for (const el of elements) {
    if (!el.matches('input:not([type=hidden]):not([type=button]):not([type=submit]):not([type=reset]):not([type=image]), select, textarea, [role=textbox], [role=searchbox], [contenteditable=true]') || hidden(el)) continue;
    const ac = el.getAttribute('autocomplete');
    const described = byIds(el.getAttribute('aria-describedby'));
    add('forms', {
      selector: cssPath(el),
      type: el.matches('select') ? 'select' : el.matches('textarea') ? 'textarea' : el.matches('input') ? (el.getAttribute('type') || 'text').toLowerCase() : el.getAttribute('role') || 'editable',
      label: nameOf(el),
      hasLabelElement: !!(el.labels && el.labels.length > 0),
      required: el.required === true || el.getAttribute('aria-required') === 'true',
      ...(ac ? { autocomplete: clip(ac, 80) } : {}),
      ...(described.trim() ? { instructions: clip(described) } : {}),
      ...(el.getAttribute('placeholder') ? { placeholder: clip(el.getAttribute('placeholder'), 80) } : {}),
    });
  }

  // Widgets whose keyboard and screen reader behaviour needs testing.
  const widget = (el) => {
    if (el.matches('dialog, [role=dialog], [role=alertdialog]')) return 'dialog';
    if (el.matches('[role=menu], [role=menubar]')) return 'menu';
    if (el.matches('[role=tablist]')) return 'tabs';
    if (el.matches('details')) return 'disclosure';
    if (el.matches('[aria-expanded]') && el.matches('button, [role=button], a')) return 'disclosure';
    if (el.matches('[aria-roledescription~=carousel i], [aria-roledescription~=slider i], .carousel, .slider, .swiper, .slick-slider, .splide, .glide, .flickity-enabled')) return 'carousel';
    if (el.matches('[aria-live]:not([aria-live=off]), [role=alert], [role=status], [role=log], [role=marquee], [role=timer], output')) return 'live region';
    if (el.matches('[role=tree], [role=grid], [role=treegrid], [role=listbox]')) return 'composite widget';
    return null;
  };
  for (const el of elements) {
    const kind = widget(el);
    if (!kind) continue;
    // Closed dialogs and live regions are often hidden until used; keep them.
    if (hidden(el) && kind !== 'dialog' && kind !== 'live region') continue;
    add('dynamic', { selector: cssPath(el), kind, name: nameOf(el), shown: visible(el) });
  }

  // Pointer: drag and drop, and elements set up for gestures.
  for (const el of elements) {
    if (hidden(el)) continue;
    let what = null;
    if (el.getAttribute('draggable') === 'true') what = 'draggable';
    else if (el.matches('[role=slider], input[type=range]')) what = 'slider';
    else if (el.matches('canvas') && el.getBoundingClientRect().width > 100) what = 'canvas';
    else if (getComputedStyle(el).touchAction === 'none') what = 'custom touch handling';
    if (what) add('pointer', { selector: cssPath(el), kind: what, name: nameOf(el) });
  }

  // Timing: meta refresh, and text that warns of a time limit.
  for (const m of document.querySelectorAll('meta[http-equiv=refresh i]')) {
    add('timing', { selector: cssPath(m), kind: 'meta refresh', text: clip(m.getAttribute('content') || '', 80) });
  }
  const timeWords = /\b(session (will )?(time|expire)|time(d)? out|expires? in|remaining time|time remaining|countdown|you have \d+ (minutes|seconds))\b|sessão expira|tempo restante|la sesión|temps restant|sitzung läuft/i;
  for (const el of elements) {
    if (!el.matches('[role=timer], [role=alert], [role=status], p, div, span, strong') || hidden(el)) continue;
    if (el.children.length > 3) continue;
    const t = textOf(el);
    if (t.length > 0 && t.length < 200 && timeWords.test(t)) add('timing', { selector: cssPath(el), kind: 'time limit wording', text: t });
  }

  // Content on hover or focus: title tooltips and role=tooltip.
  for (const el of elements) {
    if (el.matches('[role=tooltip]')) add('hover', { selector: cssPath(el), kind: 'tooltip', text: textOf(el) });
    else if (el.hasAttribute('title') && el.getAttribute('title').trim() && !el.matches('iframe, abbr, link, style, html, head, title') && visible(el)) {
      add('hover', { selector: cssPath(el), kind: 'title attribute', text: clip(el.getAttribute('title')) });
    } else if (el.matches('[aria-describedby]') && visible(el)) {
      const target = document.getElementById((el.getAttribute('aria-describedby') || '').split(/\s+/)[0]);
      if (target && !visible(target)) add('hover', { selector: cssPath(el), kind: 'hidden description', text: clip(target.textContent) });
    }
  }

  // Data tables.
  for (const el of elements) {
    if (!el.matches('table, [role=table], [role=grid]') || hidden(el)) continue;
    if (el.matches('[role=presentation], [role=none]')) continue;
    const rows = el.querySelectorAll('tr, [role=row]').length;
    const headers = el.querySelectorAll('th, [role=columnheader], [role=rowheader]').length;
    const caption = el.querySelector('caption');
    add('tables', {
      selector: cssPath(el),
      caption: caption ? textOf(caption) : nameOf(el),
      rows,
      headers,
      layout: headers === 0 && rows > 0,
    });
  }

  // Languages: the page's and those of parts.
  const pageLang = document.documentElement.getAttribute('lang') || '';
  for (const el of elements) {
    if (el === document.documentElement || !el.hasAttribute('lang') || hidden(el)) continue;
    add('language', { selector: cssPath(el), lang: el.getAttribute('lang'), text: textOf(el) });
  }

  return { pageLang, lists, counts };
}`;
