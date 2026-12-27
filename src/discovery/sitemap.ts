// Sitemaps (https://www.sitemaps.org/protocol.html): a urlset lists pages,
// a sitemapindex lists other sitemaps. Read with a regular expression for
// <loc> elements, which is all the scanner needs.

import { gunzipSync } from 'node:zlib';

import { decodeEntities } from './html.js';

export interface ParsedSitemap {
  /** Page URLs, when the file is a urlset. */
  urls: string[];
  /** Other sitemap URLs, when the file is a sitemapindex. */
  sitemaps: string[];
}

/** Decompresses gzip content (sitemap.xml.gz), leaving other content as it is. */
export function maybeGunzip(body: Buffer): Buffer {
  return body.length > 2 && body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body) : body;
}

export function parseSitemap(xml: string): ParsedSitemap {
  const isIndex = /<(?:[\w-]+:)?sitemapindex[\s>]/i.test(xml);
  const locs: string[] = [];
  for (const m of xml.matchAll(
    /<(?:[\w-]+:)?loc>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/(?:[\w-]+:)?loc>/gi,
  )) {
    const value = decodeEntities((m[1] ?? '').trim());
    try {
      const url = new URL(value);
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        url.hash = '';
        locs.push(url.href);
      }
    } catch {
      // Not an absolute URL: skip it.
    }
  }
  return isIndex ? { urls: [], sitemaps: locs } : { urls: locs, sitemaps: [] };
}
