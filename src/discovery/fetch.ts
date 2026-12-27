// Fetches robots.txt, sitemaps and pages for discovery, without a browser.
// Redirects are followed by hand so every hop can be checked against the
// request filter, robots.txt and the scope before it is requested.

import { setTimeout as sleep } from 'node:timers/promises';

export interface Fetched {
  /** The URL after redirects. */
  url: string;
  status: number;
  contentType: string;
  body: Buffer;
}

export interface FetchOptions {
  userAgent: string;
  timeoutMs: number;
  /** Largest body read, in bytes; longer bodies are cut. */
  maxBytes: number;
  /** Return a reason to refuse the URL (first request or redirect), or undefined to allow it. */
  check?: (url: string) => string | undefined;
  /** Called before each request, to keep requests apart. */
  waitTurn?: () => Promise<void>;
  accept?: string;
  acceptLanguage?: string;
}

export class FetchRefused extends Error {
  override name = 'FetchRefused';
  constructor(
    readonly url: string,
    readonly reason: string,
  ) {
    super(`${url}: ${reason}`);
  }
}

const MAX_REDIRECTS = 5;

async function readLimited(response: Response, maxBytes: number): Promise<Buffer> {
  if (!response.body) return Buffer.alloc(0);
  const chunks: Buffer[] = [];
  let total = 0;
  const reader = response.body.getReader() as ReadableStreamDefaultReader<Uint8Array>;
  for (;;) {
    const result = await reader.read();
    if (result.done) break;
    const chunk = Buffer.from(result.value);
    chunks.push(chunk);
    total += chunk.length;
    if (total >= maxBytes) {
      await reader.cancel().catch(() => undefined);
      break;
    }
  }
  return Buffer.concat(chunks).subarray(0, maxBytes);
}

/** Fetches a URL with GET. Throws FetchRefused when check refuses a hop. */
export async function fetchUrl(start: string, options: FetchOptions): Promise<Fetched> {
  let url = start;
  for (let hop = 0; ; hop++) {
    const refused = options.check?.(url);
    if (refused !== undefined) throw new FetchRefused(url, refused);
    await options.waitTurn?.();
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, options.timeoutMs);
    try {
      const response = await fetch(url, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'user-agent': options.userAgent,
          accept: options.accept ?? 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          ...(options.acceptLanguage ? { 'accept-language': options.acceptLanguage } : {}),
        },
      });
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location !== null) {
        await response.body?.cancel().catch(() => undefined);
        if (hop >= MAX_REDIRECTS) throw new Error('too many redirects');
        const next = new URL(location, url);
        next.hash = '';
        url = next.href;
        continue;
      }
      const body = await readLimited(response, options.maxBytes);
      return {
        url,
        status: response.status,
        contentType: response.headers.get('content-type') ?? '',
        body,
      };
    } catch (err) {
      if (controller.signal.aborted) {
        throw new Error(
          `no answer within ${String(Math.round(options.timeoutMs / 1000))} seconds`,
          { cause: err },
        );
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Keeps request starts at least `delay` milliseconds apart, across all
 * callers. The delay can be raised later, for example by a robots.txt
 * Crawl-delay.
 */
export function politeStarter(delayMs: number): {
  waitTurn: () => Promise<void>;
  raiseDelay: (ms: number) => void;
  delay: () => number;
} {
  let delay = delayMs;
  let next = 0;
  return {
    waitTurn: async () => {
      const now = Date.now();
      const start = Math.max(now, next);
      next = start + delay;
      if (start > now) await sleep(start - now);
    },
    raiseDelay: (ms) => {
      if (ms > delay) delay = ms;
    },
    delay: () => delay,
  };
}
