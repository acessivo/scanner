// A small, forgiving reader for HTML as served, enough to find links, the
// region each link is in, and a rough outline of the page structure used to
// group pages into templates. It is not a full HTML parser.

export type LinkRegion = 'navigation' | 'header' | 'footer' | 'main' | 'other';

export interface FoundLink {
  /** Absolute URL without the fragment. */
  url: string;
  /** Visible text of the link, with spaces collapsed. */
  text: string;
  region: LinkRegion;
}

export interface PageOutline {
  title: string;
  links: FoundLink[];
  /**
   * Landmarks and main content elements present, in a fixed order, for
   * example "header nav main h1 form footer". Pages built from the same
   * template usually share it.
   */
  structure: string;
  /** Whether the page has robots meta "nofollow". */
  nofollow: boolean;
}

const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);

/** Elements whose content is not markup. */
const RAW = new Set(['script', 'style', 'template', 'textarea', 'title', 'noscript', 'svg']);

const STRUCTURE = [
  'header',
  'nav',
  'search',
  'main',
  'aside',
  'article',
  'h1',
  'form',
  'table',
  'video',
  'audio',
  'iframe',
  'footer',
];

const ROLE_TO_TAG: Record<string, string> = {
  banner: 'header',
  navigation: 'nav',
  search: 'search',
  main: 'main',
  complementary: 'aside',
  contentinfo: 'footer',
  article: 'article',
  form: 'form',
};

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X')) {
      const n = parseInt(code.slice(2), 16);
      return Number.isFinite(n) && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    if (code.startsWith('#')) {
      const n = parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

function parseAttributes(source: string): Map<string, string> {
  const attrs = new Map<string, string>();
  const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const m of source.matchAll(re)) {
    const name = (m[1] ?? '').toLowerCase();
    if (!attrs.has(name)) attrs.set(name, decodeEntities(m[2] ?? m[3] ?? m[4] ?? ''));
  }
  return attrs;
}

interface OpenElement {
  name: string;
  /** The landmark it stands for: its own name, or the one its role gives. */
  as: string;
}

function regionOf(stack: OpenElement[]): LinkRegion {
  for (let i = stack.length - 1; i >= 0; i--) {
    const tag = stack[i]?.as;
    if (tag === 'nav') return 'navigation';
    if (tag === 'footer') return 'footer';
    if (tag === 'header') return 'header';
    if (tag === 'main') return 'main';
  }
  return 'other';
}

/** Resolves an href against the base URL; undefined for non http(s) links. */
export function resolveLink(href: string, base: string): string | undefined {
  const trimmed = href.trim();
  if (trimmed === '' || trimmed.startsWith('#')) return undefined;
  let url: URL;
  try {
    url = new URL(trimmed, base);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
  url.hash = '';
  return url.href;
}

interface OpenLink {
  url: string;
  region: LinkRegion;
  text: string;
  label: string;
}

function finish(link: OpenLink): FoundLink {
  const label = link.label.replace(/\s+/g, ' ').trim();
  return {
    url: link.url,
    text: label !== '' ? label : link.text.replace(/\s+/g, ' ').trim(),
    region: link.region,
  };
}

export function outlinePage(html: string, pageUrl: string): PageOutline {
  let base = pageUrl;
  let title = '';
  let nofollow = false;
  const links: FoundLink[] = [];
  const present = new Set<string>();
  const stack: OpenElement[] = [];
  let open: OpenLink | undefined;

  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<!?\/?([a-zA-Z][^\s/>]*)([^>]*)>|([^<]+)|</g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const whole = m[0];
    const text = m[3];
    if (text !== undefined || whole === '<') {
      if (open) open.text += decodeEntities(text ?? '<');
      continue;
    }
    if (m[1] === undefined || whole.startsWith('<!')) continue;
    const name = m[1].toLowerCase();
    const closing = whole.startsWith('</');
    const attrsSource = m[2] ?? '';

    if (closing) {
      if (name === 'a' && open) {
        links.push(finish(open));
        open = undefined;
      }
      const index = stack.findLastIndex((e) => e.name === name);
      if (index >= 0) stack.length = index;
      continue;
    }

    const attrs = parseAttributes(attrsSource);
    const role = (attrs.get('role') ?? '').trim().toLowerCase().split(/\s+/)[0] ?? '';
    const landmark = ROLE_TO_TAG[role];
    if (STRUCTURE.includes(name)) present.add(name);
    if (landmark) present.add(landmark);

    if (name === 'base' && attrs.has('href')) {
      const resolved = resolveLink(attrs.get('href') ?? '', pageUrl);
      if (resolved) base = resolved;
    } else if (name === 'meta' && (attrs.get('name') ?? '').toLowerCase() === 'robots') {
      if (/\bnofollow\b|\bnone\b/i.test(attrs.get('content') ?? '')) nofollow = true;
    }

    if (RAW.has(name) && !attrsSource.trimEnd().endsWith('/')) {
      // Skip to the closing tag; keep the title text.
      const end = html.toLowerCase().indexOf(`</${name}`, re.lastIndex);
      const content = html.slice(re.lastIndex, end < 0 ? html.length : end);
      if (name === 'title' && title === '') {
        title = decodeEntities(content).replace(/\s+/g, ' ').trim();
      }
      if (end < 0) break;
      re.lastIndex = end;
      continue;
    }

    if (name === 'a') {
      if (open) {
        links.push(finish(open));
        open = undefined;
      }
      const rel = (attrs.get('rel') ?? '').toLowerCase();
      const href = attrs.get('href');
      const url =
        href === undefined || /\bnofollow\b/.test(rel) ? undefined : resolveLink(href, base);
      if (url) {
        const label = attrs.get('aria-label') ?? '';
        open = { url, region: regionOf(stack), text: '', label };
      }
      continue;
    }
    if (name === 'img' && open?.text.trim() === '') {
      open.text += attrs.get('alt') ?? '';
    }
    if (VOID.has(name) || attrsSource.trimEnd().endsWith('/')) continue;
    stack.push({ name, as: landmark ?? name });
  }
  if (open) {
    links.push(finish(open));
  }

  return {
    title,
    links,
    structure: STRUCTURE.filter((tag) => present.has(tag)).join(' '),
    nofollow,
  };
}
