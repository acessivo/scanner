// robots.txt parsing and matching, following RFC 9309: the group for the
// most specific matching user agent wins, and within it the longest matching
// rule wins, with Allow winning a tie. "*" matches any characters and "$"
// anchors the end of the path.

/** The product token the scanner looks for in robots.txt user-agent lines. */
export const ROBOTS_AGENT = 'AcessivoScanner';

interface Rule {
  allow: boolean;
  pattern: string;
  regex: RegExp;
}

interface Group {
  agents: string[];
  rules: Rule[];
  crawlDelay?: number;
}

export interface Robots {
  /** Whether the path (with its query string) may be fetched. */
  isAllowed: (pathAndQuery: string) => boolean;
  /** Crawl-delay in seconds for the matched group, when given. */
  crawlDelay?: number;
  /** Sitemap URLs listed anywhere in the file. */
  sitemaps: string[];
  /** The user-agent the matched group named, or undefined when no group matched. */
  matchedAgent?: string;
}

/** Robots rules that allow everything, for a missing robots.txt (HTTP 4xx). */
export const ALLOW_ALL: Robots = { isAllowed: () => true, sitemaps: [] };

/** Robots rules that disallow everything, for an unreachable robots.txt (HTTP 5xx). */
export const DISALLOW_ALL: Robots = { isAllowed: () => false, sitemaps: [] };

/** Percent-encodes characters outside the URL path set so patterns and paths compare alike. */
function normalizePath(path: string): string {
  let out = '';
  for (const ch of path) {
    // Keep existing escapes, encode anything non ASCII or a space.
    out += /[\x21-\x7e]/.test(ch) ? ch : encodeURIComponent(ch);
  }
  // Compare escapes case-insensitively.
  return out.replace(/%[0-9a-f]{2}/gi, (m) => m.toUpperCase());
}

function compile(pattern: string): RegExp {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const source = normalizePath(body)
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${source}${anchored ? '$' : ''}`);
}

/** Specific length of a rule for "longest match wins": wildcards do not count. */
function weight(pattern: string): number {
  return pattern.replace(/\*/g, '').replace(/\$$/, '').length;
}

export function parseRobots(text: string, agent = ROBOTS_AGENT): Robots {
  const groups: Group[] = [];
  const sitemaps: string[] = [];
  let current: Group | undefined;
  let lastWasAgent = false;

  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (line === '') continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === 'sitemap') {
      if (value !== '') sitemaps.push(value);
      continue;
    }
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === 'allow' || key === 'disallow') {
      // An empty Disallow allows everything: it adds no rule.
      if (value === '') continue;
      current.rules.push({ allow: key === 'allow', pattern: value, regex: compile(value) });
    } else if (key === 'crawl-delay') {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds >= 0) current.crawlDelay = seconds;
    }
  }

  // The longest user-agent value that the agent's product token starts
  // with wins; "*" is the fallback. Groups naming the same agent merge.
  const token = agent.toLowerCase();
  let best = '';
  for (const g of groups) {
    for (const a of g.agents) {
      if (a !== '*' && token.startsWith(a) && a.length > best.length) best = a;
    }
  }
  const chosen = best === '' ? '*' : best;
  const matched = groups.filter((g) => g.agents.includes(chosen));
  if (matched.length === 0) return { isAllowed: () => true, sitemaps };

  const rules = matched.flatMap((g) => g.rules);
  const delays = matched.flatMap((g) => (g.crawlDelay === undefined ? [] : [g.crawlDelay]));
  const isAllowed = (pathAndQuery: string): boolean => {
    const path = normalizePath(pathAndQuery === '' ? '/' : pathAndQuery);
    // /robots.txt is always allowed.
    if (path === '/robots.txt') return true;
    let winner: Rule | undefined;
    for (const rule of rules) {
      if (!rule.regex.test(path)) continue;
      if (
        !winner ||
        weight(rule.pattern) > weight(winner.pattern) ||
        (weight(rule.pattern) === weight(winner.pattern) && rule.allow && !winner.allow)
      ) {
        winner = rule;
      }
    }
    return winner?.allow ?? true;
  };
  return {
    isAllowed,
    sitemaps,
    matchedAgent: chosen,
    ...(delays.length > 0 ? { crawlDelay: Math.max(...delays) } : {}),
  };
}
