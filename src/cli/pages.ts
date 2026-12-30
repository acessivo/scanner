// The output of the pages command: a URL file that scan --urls-file reads
// back (one URL per line, # lines are comments), or JSON.

import type { DiscoveredPages } from '../scan.js';
import { plural } from '../reports/text.js';
import { version } from '../version.js';

/** Comment lines never hold a line break, so a URL file stays valid. */
function comment(text: string): string {
  return `# ${text.replace(/[\r\n]+/g, ' ')}`;
}

/**
 * The pages as a URL file: a header with how they were found, then each
 * URL after comment lines with its reasons, then the pages left out, as
 * comments, each URL on its own line so it can be added back by removing
 * the "# ".
 */
export function pagesText(found: DiscoveredPages): string {
  const d = found.discovery;
  const lines = [
    comment(`Pages chosen by Acessivo Scanner ${version}, as a scan with the same options would.`),
    comment(
      `Scan exactly these pages with: acessivo-scanner scan --urls-file <this file>. Lines starting with # are skipped.`,
    ),
    ...d.startUrls.map((url) => comment(`Start page: ${url}`)),
    comment(
      d.mode === 'crawl'
        ? `Depth: ${String(d.depth)}. Most pages: ${String(d.maxPages)}.`
        : `Listed pages only, no links followed. Most pages: ${String(d.maxPages)}.`,
    ),
    ...d.include.map((p) => comment(`Include: ${p}`)),
    ...d.exclude.map((p) => comment(`Exclude: ${p}`)),
    comment(`robots.txt: ${d.robots}.`),
    ...d.sitemaps.map((url) => comment(`Sitemap read: ${url}`)),
    comment(
      `Seed: ${String(d.seed)}. Give --seed ${String(d.seed)} to choose the same pages again.`,
    ),
    comment(
      `Pages found: ${String(d.pagesFound)}. Pages fetched: ${String(d.pagesFetched)}. Pages chosen: ${String(found.pages.length)}. Pages left out: ${String(d.skippedTotal)}.`,
    ),
  ];
  for (const u of found.unreachable) {
    lines.push(comment(`Could not be read: ${u.url} (${u.reason})`));
  }
  for (const page of found.pages) {
    lines.push('', ...page.reasons.map(comment), page.url);
  }
  if (d.skipped.length > 0) {
    lines.push(
      '',
      comment(
        d.skippedTotal > d.skipped.length
          ? `Pages left out, the first ${String(d.skipped.length)} of ${String(d.skippedTotal)}. Remove the "# " before a URL to add it back.`
          : 'Pages left out. Remove the "# " before a URL to add it back.',
      ),
      ...d.skipped.flatMap((s) => [comment(`Left out: ${s.reason}`), comment(s.url)]),
    );
  }
  return `${lines.join('\n')}\n`;
}

/** The pages as JSON: the pages with their reasons and the discovery object of the results. */
export function pagesJson(found: DiscoveredPages): string {
  return `${JSON.stringify(
    {
      tool: { name: '@acessivo/scanner', version },
      pages: found.pages,
      discovery: found.discovery,
      unreachable: found.unreachable,
    },
    null,
    2,
  )}\n`;
}

/** The closing summary, for standard error: "25 pages chosen from 140 found." */
export function pagesSummary(found: DiscoveredPages): string {
  return `${plural(found.pages.length, 'page')} chosen from ${String(found.discovery.pagesFound)} found.`;
}
