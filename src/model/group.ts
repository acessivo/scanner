import { issueFingerprint, nodeFingerprint, normalizeSelector } from './fingerprint.js';
import type { Issue, IssueNode, StateName } from './types.js';
import { STATE_NAMES } from './types.js';

type PlacedIssue = Omit<Issue, 'id'>;

/** What makes two issues the same kind of issue, regardless of the page. */
function kindKey(i: PlacedIssue): string {
  return [i.engine, i.ruleId, i.outcome, i.criteria.join(','), i.component ?? ''].join('\u0000');
}

/**
 * What makes two elements on different pages the same element: the same
 * normalized selector and the same HTML (whitespace collapsed). Both must
 * match, so content that only shares a position in the layout, such as the
 * first paragraph of the main content, is not taken for a shared element.
 */
function elementKey(n: IssueNode): string {
  return [normalizeSelector(n.selector), n.html.replace(/\s+/g, ' ').trim()].join('\u0000');
}

/** The scanner's states in their usual order, then in-browser states in the order found. */
function byStateOrder(states: Iterable<StateName>): StateName[] {
  const set = new Set(states);
  const own: StateName[] = STATE_NAMES.filter((s) => set.has(s));
  return [...own, ...[...set].filter((s) => !own.includes(s))];
}

/**
 * Groups elements that an issue reports on more than one page, such as a
 * header logo or a footer link, into one site-wide issue that lists the
 * pages (SCANNER.md section 5, "Results model"). Each site-wide issue holds
 * every shared element of one rule and outcome; the elements are removed
 * from the issues of each page, and a page issue left with no element is
 * dropped. The first page's evidence (snippet, screenshot, message) is
 * kept. The page counts of each page are not changed: an element shared
 * with other pages is still a failure on that page.
 */
export function groupSiteWide(issues: PlacedIssue[], pageUrls: Map<number, string>): PlacedIssue[] {
  // Pages each element is reported on, per kind of issue.
  const pagesOf = new Map<string, Set<number>>();
  for (const issue of issues) {
    const kind = kindKey(issue);
    for (const node of issue.nodes) {
      const key = `${kind}\u0001${elementKey(node)}`;
      const pages = pagesOf.get(key) ?? new Set<number>();
      pages.add(issue.page);
      pagesOf.set(key, pages);
    }
  }
  const shared = (issue: PlacedIssue, node: IssueNode): boolean =>
    (pagesOf.get(`${kindKey(issue)}\u0001${elementKey(node)}`)?.size ?? 0) > 1;

  interface Group {
    first: PlacedIssue;
    nodes: Map<string, { node: IssueNode; pages: Set<number>; states: Set<StateName> }>;
    alsoFoundBy: NonNullable<Issue['alsoFoundBy']>;
  }
  const groups = new Map<string, Group>();
  const pageIssues: PlacedIssue[] = [];
  const ordered = [...issues].sort((a, b) => a.page - b.page);
  for (const issue of ordered) {
    const own: IssueNode[] = [];
    for (const node of issue.nodes) {
      if (!shared(issue, node)) {
        own.push(node);
        continue;
      }
      const kind = kindKey(issue);
      let group = groups.get(kind);
      if (!group) {
        group = { first: issue, nodes: new Map(), alsoFoundBy: [] };
        groups.set(kind, group);
      }
      for (const a of issue.alsoFoundBy ?? []) {
        if (!group.alsoFoundBy.some((b) => b.engine === a.engine && b.ruleId === a.ruleId)) {
          group.alsoFoundBy.push(a);
        }
      }
      const key = elementKey(node);
      const entry = group.nodes.get(key);
      if (!entry) {
        group.nodes.set(key, { node, pages: new Set([issue.page]), states: new Set(node.states) });
        continue;
      }
      entry.pages.add(issue.page);
      for (const s of node.states) entry.states.add(s);
      if (!entry.node.screenshot && node.screenshot) {
        entry.node = { ...entry.node, screenshot: node.screenshot };
      }
    }
    if (own.length === issue.nodes.length) pageIssues.push(issue);
    else if (own.length > 0) {
      pageIssues.push({ ...issue, nodes: own, states: byStateOrder(own.flatMap((n) => n.states)) });
    }
  }

  const siteWide: PlacedIssue[] = [...groups.values()].map(({ first, nodes, alsoFoundBy }) => {
    const pages = [...new Set([...nodes.values()].flatMap((e) => [...e.pages]))].sort(
      (a, b) => a - b,
    );
    const page = pages[0] ?? first.page;
    const fingerprint = issueFingerprint(
      first.engine,
      first.ruleId,
      first.outcome,
      first.criteria,
      '',
      first.component,
      true,
    );
    const groupNodes: IssueNode[] = [...nodes.values()].map((e) => ({
      ...e.node,
      states: byStateOrder(e.states),
      pages: [...e.pages].sort((a, b) => a - b),
      fingerprint: nodeFingerprint(fingerprint, e.node.selector),
    }));
    const rest: PlacedIssue = { ...first };
    delete rest.alsoFoundBy;
    return {
      ...rest,
      ...(alsoFoundBy.length > 0 ? { alsoFoundBy } : {}),
      fingerprint,
      page,
      pageUrl: pageUrls.get(page) ?? first.pageUrl,
      pages,
      states: byStateOrder(groupNodes.flatMap((n) => n.states)),
      nodes: groupNodes,
    };
  });
  return [...siteWide, ...pageIssues];
}
