// Serves fixtures/site on a local port, for the tests and for looking at the
// fixture pages in a browser (npm run fixtures).
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const fixtureRoot = fileURLToPath(new URL('../fixtures/site/', import.meta.url));

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wav': 'audio/wav',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
};

export interface FixtureServer {
  /** Origin with no trailing slash, for example http://127.0.0.1:53211 */
  origin: string;
  /** Paths requested so far, in order, with their query strings. */
  requests: string[];
  close: () => Promise<void>;
}

/** Resolves a request path to a file inside the fixture root, or undefined. */
export function resolveFixturePath(urlPath: string): string | undefined {
  let path: string;
  try {
    path = decodeURIComponent(urlPath.split('?')[0] ?? '/');
  } catch {
    return undefined;
  }
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(fixtureRoot, path));
  return file.startsWith(fixtureRoot.endsWith(sep) ? fixtureRoot : fixtureRoot + sep)
    ? file
    : undefined;
}

/** Starts the server on 127.0.0.1. Port 0 picks a free port. */
export async function startFixtureServer(port = 0): Promise<FixtureServer> {
  const requests: string[] = [];
  let origin = '';
  const server = createServer((req, res) => {
    requests.push(req.url ?? '/');
    const path = (req.url ?? '/').split('?')[0];
    // A page that refuses every visitor, as bot protection does.
    if (path === '/blocked') {
      res.writeHead(403, { 'content-type': 'text/html; charset=utf-8' });
      res.end(
        '<!doctype html><html lang="en"><title>Forbidden</title><h1>Access denied</h1></html>',
      );
      return;
    }
    // A page that asks for sign-in, and one that sends visitors to a sign-in page.
    if (path === '/markers/members') {
      res.writeHead(401, {
        'content-type': 'text/html; charset=utf-8',
        'www-authenticate': 'Basic realm="members"',
      });
      res.end('<!doctype html><html lang="en"><title>Sign in</title><h1>Sign in</h1></html>');
      return;
    }
    if (path === '/markers/expired') {
      res.writeHead(401, { 'content-type': 'text/html; charset=utf-8' });
      res.end(
        '<!doctype html><html lang="en"><title>Session expired</title><h1>Please sign in again</h1></html>',
      );
      return;
    }
    if (path === '/markers/orders' || path === '/markers/account') {
      res.writeHead(302, { location: `/markers/login.html?next=${path}` }).end();
      return;
    }
    // A page that shows the request headers in its title, for the tests.
    if (path === '/echo/headers') {
      const h = req.headers;
      const title = [
        `accept-language=${String(h['accept-language'])}`,
        `sec-ch-ua=${String(h['sec-ch-ua'])}`,
        `sec-ch-ua-mobile=${String(h['sec-ch-ua-mobile'])}`,
        `user-agent=${String(h['user-agent'])}`,
      ].join('; ');
      const escaped = title.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(
        `<!doctype html><html lang="en"><title>${escaped}</title><main><h1>Headers</h1></main></html>`,
      );
      return;
    }
    const file = resolveFixturePath(req.url ?? '/');
    if (file === undefined || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(file === undefined ? 400 : 405).end();
      return;
    }
    readFile(file).then(
      (raw) => {
        // robots.txt and sitemap.xml need absolute URLs, so they name {{origin}}.
        const body = /\.(xml|txt)$/.test(file)
          ? Buffer.from(raw.toString('utf8').replaceAll('{{origin}}', origin))
          : raw;
        res.writeHead(200, {
          'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
          'content-length': body.length,
        });
        res.end(req.method === 'HEAD' ? undefined : body);
      },
      () => {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
      },
    );
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  const { port: actual } = server.address() as AddressInfo;
  origin = `http://127.0.0.1:${String(actual)}`;
  return {
    origin,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      }),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await startFixtureServer(Number(process.env.PORT ?? 4173));
  console.log(`Fixture site: ${server.origin}/`);
  console.log('Press Control+C to stop.');
}
