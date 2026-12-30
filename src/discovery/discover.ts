// Finds the pages to scan: reads robots.txt and sitemaps, follows links
// from the start pages up to a depth, and chooses a sample (sample.ts).

import { fetchUrl, FetchRefused } from './fetch.js';
import type { politeStarter } from './fetch.js';
import { outlinePage } from './html.js';
import { ALLOW_ALL, DISALLOW_ALL, parseRobots } from './robots.js';
import type { Robots } from './robots.js';
import { selectSample, seededRandom } from './sample.js';
import type { Candidate, SampledPage, Template } from './sample.js';
import { createScope } from './scope.js';
import type { OutOfScope } from './scope.js';
import { maybeGunzip, parseSitemap } from './sitemap.js';

export interface RobotsFile {
  origin: string;
  status: 'found' | 'missing' | 'unreachable';
  /** Crawl-delay in seconds, when the file sets one for the scanner. */
  crawlDelay?: number;
}

export interface SkippedUrl {
  url: string;
  reason: string;
}

/** How the pages were found and chosen; part of the results. */
export interface DiscoveryInfo {
  /**
   * "list": only the given URLs; "crawl": links followed from them;
   * "in-browser": pages a person opened in their own browser (written by
   * tools such as the Acessivo Audit extension, never by the scanner).
   */
  mode: 'list' | 'crawl' | 'in-browser';
  startUrls: string[];
  maxPages: number;
  depth: number;
  include: string[];
  exclude: string[];
  robots: 'respected' | 'ignored';
  robotsFiles: RobotsFile[];
  /** Sitemaps read. */
  sitemaps: string[];
  /** Pages fetched to find links. */
  pagesFetched: number;
  /** Pages found in scope, from which the sample was chosen. */
  pagesFound: number;
  /** Seed of the random part of the sample; give it again to repeat the sample. */
  seed: number;
  templates: Template[];
  /** Pages left out and why: robots.txt, exclusions, action links, errors. */
  skipped: SkippedUrl[];
  /** Total skipped, when the list above was cut. */
  skippedTotal: number;
}

export interface DiscoverOptions {
  startUrls: string[];
  /** Link depth to follow; 0 scans only the given URLs. */
  depth: number;
  maxPages: number;
  include: string[];
  exclude: string[];
  /** Sitemaps to read, besides the ones robots.txt lists. */
  sitemaps: string[];
  respectRobots: boolean;
  seed: number;
  userAgent: string;
  /** Accept-Language header for plain requests, the same as the browser sends. */
  acceptLanguage?: string;
  timeoutMs: number;
  /** Starts requests apart; shared with the scan so the delay holds across both. */
  starter: ReturnType<typeof politeStarter>;
  concurrency: number;
  requestFilter?: (url: string) => boolean;
  /** Renders a page in the browser, for pages whose links are added by scripts. */
  render?: (url: string) => Promise<string | undefined>;
  onProgress?: (fetched: number, found: number) => void;
  log?: (line: string) => void;
}

export interface Discovery {
  pages: SampledPage[];
  info: DiscoveryInfo;
  /**
   * Given pages that could not be read while following links (an error, an
   * HTTP error status, not HTML). They stay in the sample, as a scan
   * reports them as pages that could not be scanned.
   */
  unreachable: SkippedUrl[];
}

const MAX_SKIPPED_LISTED = 200;
const MAX_CANDIDATES = 5_000;
const MAX_SITEMAPS = 10;
const MAX_CRAWL_DELAY_SECONDS = 30;
const PAGE_BYTES = 5 * 1024 * 1024;
const SITEMAP_BYTES = 20 * 1024 * 1024;

const OUT_OF_SCOPE: Record<OutOfScope, string> = {
  'other-origin': 'on another site',
  'not-included': 'not matched by --include',
  excluded: 'matched by --exclude',
  action: 'looks like an action link (for example log out or delete), never followed',
  file: 'a file, not a web page',
};

/** How many pages discovery fetches to find links, for a sample of maxPages. */
export function fetchBudget(maxPages: number): number {
  return Math.min(1_000, Math.max(20, maxPages * 2));
}

function pathAndQuery(url: string): string {
  const u = new URL(url);
  return u.pathname + u.search;
}

export async function discover(options: DiscoverOptions): Promise<Discovery> {
  const log = options.log ?? (() => undefined);
  const scope = createScope(options.startUrls, options.include, options.exclude);
  const crawling = options.depth > 0;
  const robotsFiles: RobotsFile[] = [];
  const robotsByOrigin = new Map<string, Promise<Robots>>();
  const skipped: SkippedUrl[] = [];
  let skippedTotal = 0;
  const skippedUrls = new Set<string>();
  const skip = (url: string, reason: string): void => {
    if (skippedUrls.has(url)) return;
    skippedUrls.add(url);
    skippedTotal += 1;
    if (skipped.length < MAX_SKIPPED_LISTED) skipped.push({ url, reason });
    log(`Skipped: ${url} (${reason})`);
  };
  const filterReason = (url: string): string | undefined =>
    options.requestFilter && !options.requestFilter(url)
      ? 'blocked by the request filter'
      : undefined;

  const baseFetch = {
    userAgent: options.userAgent,
    ...(options.acceptLanguage ? { acceptLanguage: options.acceptLanguage } : {}),
    timeoutMs: options.timeoutMs,
    waitTurn: options.starter.waitTurn,
  };

  const robotsFor = (origin: string): Promise<Robots> => {
    if (!options.respectRobots) return Promise.resolve(ALLOW_ALL);
    let found = robotsByOrigin.get(origin);
    if (!found) {
      found = (async () => {
        const url = `${origin}/robots.txt`;
        try {
          const r = await fetchUrl(url, {
            ...baseFetch,
            maxBytes: 512 * 1024,
            accept: 'text/plain,*/*;q=0.8',
            check: filterReason,
          });
          if (r.status >= 500) {
            robotsFiles.push({ origin, status: 'unreachable' });
            log(
              `robots.txt for ${origin} answered HTTP ${String(r.status)}: treated as disallowing everything (RFC 9309).`,
            );
            return DISALLOW_ALL;
          }
          if (r.status >= 400) {
            robotsFiles.push({ origin, status: 'missing' });
            log(`No robots.txt for ${origin} (HTTP ${String(r.status)}): every page allowed.`);
            return ALLOW_ALL;
          }
          const robots = parseRobots(r.body.toString('utf8'));
          const delay = robots.crawlDelay;
          robotsFiles.push({
            origin,
            status: 'found',
            ...(delay === undefined ? {} : { crawlDelay: delay }),
          });
          log(
            `Read robots.txt for ${origin}${robots.matchedAgent ? `, rules for user-agent ${robots.matchedAgent}` : ', no rules for the scanner'}.`,
          );
          if (delay !== undefined) {
            const ms = Math.min(delay, MAX_CRAWL_DELAY_SECONDS) * 1000;
            if (ms > options.starter.delay()) {
              options.starter.raiseDelay(ms);
              log(
                `Crawl-delay of ${String(delay)} seconds in robots.txt: requests now start at least ${String(ms / 1000)} seconds apart.`,
              );
            }
          }
          return robots;
        } catch (err) {
          robotsFiles.push({ origin, status: 'unreachable' });
          log(
            `robots.txt for ${origin} could not be read (${err instanceof Error ? err.message : String(err)}): treated as disallowing everything (RFC 9309).`,
          );
          return DISALLOW_ALL;
        }
      })();
      robotsByOrigin.set(origin, found);
    }
    return found;
  };

  const robotsAllows = async (url: string): Promise<boolean> =>
    (await robotsFor(new URL(url).origin)).isAllowed(pathAndQuery(url));

  // Read robots.txt for the start origins first, so a Crawl-delay applies
  // from the first page.
  for (const origin of scope.origins) await robotsFor(origin);

  const candidates = new Map<string, Candidate>();
  const addCandidate = (
    url: string,
    fields: Partial<Candidate> & { depth: number },
  ): Candidate | undefined => {
    const existing = candidates.get(url);
    if (existing) {
      existing.depth = Math.min(existing.depth, fields.depth);
      if (fields.given) existing.given = true;
      if (fields.home) existing.home = true;
      if (fields.fromSitemap) existing.fromSitemap = true;
      return existing;
    }
    if (candidates.size >= MAX_CANDIDATES) return undefined;
    const c: Candidate = {
      url,
      depth: fields.depth,
      given: fields.given ?? false,
      home: fields.home ?? false,
      regions: new Set(),
      linkTexts: new Set(),
      fromSitemap: fields.fromSitemap ?? false,
    };
    candidates.set(url, c);
    return c;
  };

  // Given URLs are scanned whatever the scope, but robots.txt still applies.
  for (const url of options.startUrls) {
    if (!(await robotsAllows(url))) {
      skip(url, 'disallowed by robots.txt');
      continue;
    }
    addCandidate(url, { depth: 0, given: true, home: crawling && new URL(url).pathname === '/' });
  }

  /** Adds a discovered URL when it is in scope and allowed. */
  const consider = async (
    url: string,
    depth: number,
    fromSitemap: boolean,
  ): Promise<Candidate | undefined> => {
    if (candidates.has(url)) return addCandidate(url, { depth, fromSitemap });
    // Already left out, for example a page that answered with an error.
    if (skippedUrls.has(url)) return undefined;
    const out = scope.check(url);
    if (out !== undefined) {
      // Other sites and files are common and expected: logged, not listed.
      if (out === 'other-origin' || out === 'file') return undefined;
      skip(url, OUT_OF_SCOPE[out]);
      return undefined;
    }
    if (!(await robotsAllows(url))) {
      skip(url, 'disallowed by robots.txt');
      return undefined;
    }
    return addCandidate(url, { depth, fromSitemap });
  };

  const sitemapsRead: string[] = [];
  let pagesFetched = 0;
  const unreachable: SkippedUrl[] = [];

  if (crawling) {
    for (const origin of scope.origins) {
      const home = `${origin}/`;
      const c = await consider(home, 0, false);
      if (c) c.home = true;
    }
  }

  // Sitemaps: the ones given, the ones robots.txt lists, or /sitemap.xml.
  if (crawling || options.sitemaps.length > 0) {
    const queue: string[] = [...options.sitemaps];
    if (crawling) {
      for (const origin of scope.origins) {
        const listed = (await robotsFor(origin)).sitemaps;
        queue.push(...(listed.length > 0 ? listed : [`${origin}/sitemap.xml`]));
      }
    }
    const seen = new Set<string>();
    while (queue.length > 0 && sitemapsRead.length < MAX_SITEMAPS) {
      const sitemapUrl = queue.shift() ?? '';
      if (seen.has(sitemapUrl)) continue;
      seen.add(sitemapUrl);
      try {
        const r = await fetchUrl(sitemapUrl, {
          ...baseFetch,
          maxBytes: SITEMAP_BYTES,
          accept: 'application/xml,text/xml;q=0.9,*/*;q=0.8',
          check: filterReason,
        });
        if (r.status >= 400) {
          log(`Sitemap ${sitemapUrl}: HTTP ${String(r.status)}, not used.`);
          continue;
        }
        const parsed = parseSitemap(maybeGunzip(r.body).toString('utf8'));
        sitemapsRead.push(sitemapUrl);
        queue.push(...parsed.sitemaps);
        let added = 0;
        for (const url of parsed.urls) {
          if (await consider(url, 1, true)) added += 1;
        }
        log(
          `Sitemap ${sitemapUrl}: ${String(parsed.urls.length)} pages listed, ${String(added)} in scope.`,
        );
      } catch (err) {
        log(
          `Sitemap ${sitemapUrl} could not be read: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  // Follow links, level by level, within the fetch budget.
  if (crawling) {
    const budget = fetchBudget(options.maxPages);
    const fetched = new Set<string>();
    for (let level = 0; level < options.depth; level++) {
      // Pages found through links first, then the ones only in a sitemap.
      const batch = [...candidates.values()]
        .filter((c) => c.depth === level && !fetched.has(c.url))
        .sort((a, b) => Number(a.fromSitemap && !a.given) - Number(b.fromSitemap && !b.given));
      if (batch.length === 0) break;
      let next = 0;
      const worker = async (): Promise<void> => {
        for (;;) {
          if (fetched.size >= budget) return;
          const c = batch[next++];
          if (!c) return;
          fetched.add(c.url);
          await crawlOne(c, level);
          pagesFetched += 1;
          options.onProgress?.(pagesFetched, candidates.size);
        }
      };
      await Promise.all(Array.from({ length: options.concurrency }, () => worker()));
      if (fetched.size >= budget) {
        log(
          `Stopped following links after ${String(budget)} pages (the limit for a sample of ${String(options.maxPages)} pages).`,
        );
        break;
      }
    }
  }

  async function crawlOne(c: Candidate, level: number): Promise<void> {
    let r;
    try {
      r = await fetchUrl(c.url, {
        ...baseFetch,
        maxBytes: PAGE_BYTES,
        check: (url) => {
          const blocked = filterReason(url);
          if (blocked) return blocked;
          if (url === c.url) return undefined;
          const out = scope.check(url);
          return out === undefined ? undefined : `redirects to a page ${OUT_OF_SCOPE[out]}`;
        },
      });
    } catch (err) {
      const reason =
        err instanceof FetchRefused
          ? err.reason
          : `could not be fetched: ${err instanceof Error ? err.message : String(err)}`;
      if (c.given) unreachable.push({ url: c.url, reason });
      else {
        candidates.delete(c.url);
        skip(c.url, reason);
      }
      return;
    }
    if (r.url !== c.url && !(await robotsAllows(r.url))) {
      const reason = 'redirects to a page disallowed by robots.txt';
      if (c.given) unreachable.push({ url: c.url, reason });
      else {
        candidates.delete(c.url);
        skip(c.url, reason);
      }
      return;
    }
    if (r.status >= 400 || !/html/i.test(r.contentType)) {
      const reason =
        r.status >= 400
          ? `HTTP status ${String(r.status)}`
          : `not an HTML page (${r.contentType || 'no content type'})`;
      if (c.given) unreachable.push({ url: c.url, reason });
      else {
        candidates.delete(c.url);
        skip(c.url, reason);
      }
      return;
    }
    let target = c;
    if (r.url !== c.url && !c.given) {
      // Keep the page under the address it redirects to.
      candidates.delete(c.url);
      const merged = addCandidate(r.url, {
        depth: c.depth,
        home: c.home,
        fromSitemap: c.fromSitemap,
      });
      if (!merged) return;
      for (const region of c.regions) merged.regions.add(region);
      for (const text of c.linkTexts) merged.linkTexts.add(text);
      target = merged;
    }
    let html = r.body.toString('utf8');
    let outline = outlinePage(html, r.url);
    if (outline.links.length === 0 && options.render && /<script/i.test(html)) {
      const rendered = await options.render(r.url).catch(() => undefined);
      if (rendered !== undefined) {
        html = rendered;
        outline = outlinePage(html, r.url);
        log(`Read the links of ${r.url} after running its scripts.`);
      }
    }
    target.structure = outline.structure;
    if (outline.nofollow) {
      log(`Not following the links of ${r.url}: its robots meta tag says nofollow.`);
      return;
    }
    for (const link of outline.links) {
      const found = await consider(link.url, level + 1, false);
      if (!found || found.url === target.url) continue;
      found.regions.add(link.region);
      if (link.text !== '') found.linkTexts.add(link.text);
    }
  }

  const sample = selectSample(
    [...candidates.values()],
    options.maxPages,
    seededRandom(options.seed),
    crawling ? 'start page' : 'listed to scan',
  );
  return {
    pages: sample.pages,
    info: {
      mode: crawling ? 'crawl' : 'list',
      startUrls: options.startUrls,
      maxPages: options.maxPages,
      depth: options.depth,
      include: options.include,
      exclude: options.exclude,
      robots: options.respectRobots ? 'respected' : 'ignored',
      robotsFiles,
      sitemaps: sitemapsRead,
      pagesFetched,
      pagesFound: candidates.size,
      seed: options.seed,
      templates: crawling ? sample.templates : [],
      skipped,
      skippedTotal,
    },
    unreachable,
  };
}
