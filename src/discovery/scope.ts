// Which URLs a scan may visit: the origins of the start URLs, or the
// --include patterns when given, minus the --exclude patterns, minus links
// that look like actions or point to files that are not web pages.

import { UsageError } from '../errors.js';

export interface UrlPattern {
  source: string;
  test: (url: URL) => boolean;
}

/**
 * Compiles a URL pattern. "*" matches any characters. A pattern starting
 * with "/" is matched against the path and query of URLs on the start
 * origins; any other pattern is matched against the whole URL, so it can
 * name other origins.
 */
export function compilePattern(source: string, origins: string[]): UrlPattern {
  const trimmed = source.trim();
  if (trimmed === '') throw new UsageError('A URL pattern cannot be empty.');
  const relative = trimmed.startsWith('/');
  if (!relative && !/^https?:\/\//i.test(trimmed)) {
    throw new UsageError(
      `URL patterns start with / (a path on the start site) or with http:// or https://, not "${source}".`,
    );
  }
  const regex = new RegExp(
    `^${trimmed
      .split('*')
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*')}$`,
    relative ? '' : 'i',
  );
  return {
    source: trimmed,
    test: relative
      ? (url) => origins.includes(url.origin) && regex.test(url.pathname + url.search)
      : (url) => regex.test(url.href),
  };
}

/** Links whose address suggests that following them changes something. */
const ACTION =
  /(?:^|[/_.?&=-])(?:log-?out|sign-?out|log-?off|delete|remove|destroy|unsubscribe|cancel-subscription|add-to-cart|add_to_cart)(?:$|[/_.?&=-])/i;

/** Files that are not web pages: listed apart, never loaded as pages. */
const FILE =
  /\.(?:pdf|docx?|xlsx?|pptx?|odt|ods|odp|rtf|csv|txt|xml|json|zip|gz|tar|rar|7z|exe|dmg|msi|apk|jpe?g|png|gif|webp|avif|svg|ico|bmp|tiff?|mp3|mp4|m4a|m4v|mov|avi|wmv|webm|ogg|ogv|wav|flac|woff2?|ttf|otf|eot|css|js|mjs|map|ics|vcf|epub)$/i;

export type OutOfScope = 'other-origin' | 'not-included' | 'excluded' | 'action' | 'file';

export interface Scope {
  origins: string[];
  include: UrlPattern[];
  exclude: UrlPattern[];
  /** Why the URL is out of scope, or undefined when it is in scope. */
  check: (url: string) => OutOfScope | undefined;
}

export function isFileUrl(url: URL): boolean {
  return FILE.test(url.pathname);
}

export function createScope(startUrls: string[], include: string[], exclude: string[]): Scope {
  const origins = [...new Set(startUrls.map((u) => new URL(u).origin))];
  const inc = include.map((p) => compilePattern(p, origins));
  const exc = exclude.map((p) => compilePattern(p, origins));
  return {
    origins,
    include: inc,
    exclude: exc,
    check: (raw) => {
      const url = new URL(raw);
      if (inc.length > 0) {
        if (!inc.some((p) => p.test(url))) {
          return origins.includes(url.origin) ? 'not-included' : 'other-origin';
        }
      } else if (!origins.includes(url.origin)) {
        return 'other-origin';
      }
      if (exc.some((p) => p.test(url))) return 'excluded';
      if (isFileUrl(url)) return 'file';
      if (ACTION.test(url.pathname + url.search)) return 'action';
      return undefined;
    },
  };
}
