// Chooses the pages to scan from the pages found, following the sampling
// steps of W3C WCAG-EM (https://www.w3.org/TR/WCAG-EM/#step3): the start
// and home pages, common pages (contact, accessibility statement, legal,
// search, sign-in), one page of each template, the pages linked from the
// navigation and footer, then a random sample. Every page gets the reasons
// it was chosen.

import type { LinkRegion } from './html.js';

export interface Candidate {
  url: string;
  /** Link steps from a start page; 0 for start pages. */
  depth: number;
  given: boolean;
  home: boolean;
  /** Regions of the pages found that link to it. */
  regions: Set<LinkRegion>;
  /** Texts of the links to it. */
  linkTexts: Set<string>;
  /** Page structure, when the page was fetched (see outlinePage). */
  structure?: string;
  fromSitemap: boolean;
}

export interface Template {
  /** For example "URL pattern /blog/*" or "layout of /about". */
  label: string;
  pages: number;
  /** The page of this template chosen for the sample, when one was. */
  sampled?: string;
}

export interface SampledPage {
  url: string;
  reasons: string[];
}

export interface Sample {
  pages: SampledPage[];
  templates: Template[];
}

interface Kind {
  reason: string;
  pattern: RegExp;
}

/** Common pages, by words in their address or link text (with a few non-English words). */
export const COMMON_PAGES: Kind[] = [
  {
    reason: 'accessibility statement',
    pattern: /accessib|acessib|accesib|barrierefrei|toegankelijk|dostępn/i,
  },
  { reason: 'contact page', pattern: /contact|contato|contatti|kontakt|contáctenos/i },
  {
    reason: 'legal page',
    pattern:
      /privacy|privacidad|privacidade|datenschutz|confidentialit|terms|condi[cç]|cookie|legal|imprint|impressum|mentions-l/i,
  },
  { reason: 'search page', pattern: /search|pesquis|busca|recherche|suche|cerca/i },
  {
    reason: 'sign-in page',
    pattern: /log-?in|sign-?in|signin|account|entrar|iniciar-sesi|connexion|anmelden|accedi/i,
  },
];

/** A small, seeded random number generator (mulberry32), so samples can be repeated. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Path segments that are identifiers rather than names. */
function segmentPattern(segment: string): string {
  if (/^\d+$/.test(segment)) return ':number';
  if (/^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(segment)) {
    return ':id';
  }
  return segment;
}

/**
 * The template a page probably belongs to: pages two or more levels deep
 * share the template of their folder (/blog/a and /blog/b: "URL pattern
 * /blog/*"); top level pages are grouped by their structure when known.
 */
export function templateOf(candidate: Candidate): string {
  const url = new URL(candidate.url);
  const segments = url.pathname.split('/').filter((s) => s !== '');
  if (segments.length >= 2) {
    return `URL pattern /${segments.slice(0, -1).map(segmentPattern).join('/')}/*`;
  }
  if (candidate.structure !== undefined) {
    return candidate.structure === ''
      ? 'layout with no landmarks'
      : `layout with ${candidate.structure.split(' ').join(', ')}`;
  }
  return `URL pattern ${url.pathname}`;
}

function matchesKind(c: Candidate, kind: Kind): boolean {
  const url = new URL(c.url);
  return (
    kind.pattern.test(url.pathname + url.search) ||
    [...c.linkTexts].some((t) => kind.pattern.test(t))
  );
}

/** Prefers pages linked from navigation or the footer, then shallow pages, then the order found. */
function rank(c: Candidate): number {
  const linked = c.regions.has('navigation') || c.regions.has('footer') || c.regions.has('header');
  return (linked ? 0 : 1000) + c.depth;
}

export function selectSample(
  candidates: Candidate[],
  maxPages: number,
  random: () => number,
  givenReason = 'start page',
): Sample {
  const chosen = new Map<string, SampledPage>();
  const order = candidates.map((c, i) => ({ c, i }));
  const byRank = [...order].sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i).map((x) => x.c);

  const templates = new Map<string, Candidate[]>();
  for (const c of candidates) {
    const key = templateOf(c);
    templates.set(key, [...(templates.get(key) ?? []), c]);
  }
  const templateOfUrl = new Map(candidates.map((c) => [c.url, templateOf(c)]));
  const represented = new Set<string>();

  const add = (c: Candidate, reason: string, force = false): void => {
    const existing = chosen.get(c.url);
    if (existing) {
      if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
      return;
    }
    if (!force && chosen.size >= maxPages) return;
    chosen.set(c.url, { url: c.url, reasons: [reason] });
    represented.add(templateOfUrl.get(c.url) ?? '');
  };

  // Given URLs are always scanned, even beyond maxPages.
  for (const c of candidates.filter((c) => c.given)) add(c, givenReason, true);
  for (const c of candidates.filter((c) => c.home)) add(c, 'home page');
  for (const kind of COMMON_PAGES) {
    const found = byRank.find((c) => matchesKind(c, kind));
    if (found) add(found, kind.reason);
  }
  const bySize = [...templates.entries()].sort((a, b) => b[1].length - a[1].length);
  for (const [key, members] of bySize) {
    if (represented.has(key)) continue;
    const first = [...members].sort((a, b) => rank(a) - rank(b))[0];
    if (first) {
      add(
        first,
        `one page of the ${key} (${String(members.length)} ${members.length === 1 ? 'page' : 'pages'} found)`,
      );
    }
  }
  for (const c of byRank.filter((c) => c.regions.has('navigation')))
    add(c, 'linked from the navigation');
  for (const c of byRank.filter((c) => c.regions.has('header')))
    add(c, 'linked from the page header');
  for (const c of byRank.filter((c) => c.regions.has('footer'))) add(c, 'linked from the footer');

  const rest = candidates.filter((c) => !chosen.has(c.url));
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = rest[i];
    const b = rest[j];
    if (a && b) {
      rest[i] = b;
      rest[j] = a;
    }
  }
  for (const c of rest) add(c, 'random sample');

  // Also say when a chosen page is linked from the navigation or footer.
  for (const c of candidates) {
    const page = chosen.get(c.url);
    if (!page) continue;
    if (c.regions.has('navigation')) add(c, 'linked from the navigation');
    if (c.regions.has('footer')) add(c, 'linked from the footer');
    if (c.fromSitemap && page.reasons.length === 1 && page.reasons[0] === 'random sample') {
      page.reasons.push('listed in the sitemap');
    }
  }

  // The first chosen page of each template stands for it.
  const sampledTemplate = new Map<string, string>();
  for (const page of chosen.values()) {
    const t = templateOfUrl.get(page.url);
    if (t === undefined || sampledTemplate.has(t)) continue;
    sampledTemplate.set(t, page.url);
    const size = templates.get(t)?.length ?? 0;
    if (size > 1 && !page.reasons.some((r) => r.startsWith('one page of'))) {
      page.reasons.push(`one page of the ${t} (${String(size)} pages found)`);
    }
  }
  return {
    pages: [...chosen.values()],
    templates: bySize.map(([label, members]) => {
      const sampled = sampledTemplate.get(label);
      return { label, pages: members.length, ...(sampled === undefined ? {} : { sampled }) };
    }),
  };
}
