import { createHash } from 'node:crypto';

/**
 * Removes the parts of a selector that change between builds of the same
 * page: hashes in generated class names and ids (five or more hexadecimal
 * characters including a digit). Positions such as nth-child are kept, since
 * they are often all that tells elements apart.
 */
export function normalizeSelector(selector: string): string {
  return selector
    .replace(/([.#][A-Za-z_-]*?)[-_]?(?=[0-9a-f]*\d)[0-9a-f]{5,}\b/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The path and query of a URL, without the origin or fragment. */
export function urlPath(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname + u.search;
  } catch {
    return url;
  }
}

function hash(parts: string[]): string {
  return createHash('sha256').update(parts.join('\u0000')).digest('hex').slice(0, 16);
}

/**
 * Stable identity of an issue across scans: engine, rule, outcome, criteria
 * and page path. States are left out, so an issue keeps its identity when it
 * starts or stops showing in one of them.
 */
export function issueFingerprint(
  engine: string,
  ruleId: string,
  outcome: string,
  criteria: string[],
  pageUrl: string,
  component?: string,
): string {
  const parts = [engine, ruleId, outcome, criteria.join(','), urlPath(pageUrl)];
  return hash(component ? [...parts, component] : parts);
}

/** Stable identity of one element of an issue across scans. */
export function nodeFingerprint(issue: string, selector: string): string {
  return hash([issue, normalizeSelector(selector)]);
}
