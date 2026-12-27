import type { Issue, IssueNode, StateName } from './types.js';

/** An issue found on a page in one state, before it is placed in the scan. */
export type StateIssue = Omit<
  Issue,
  'id' | 'page' | 'pageUrl' | 'states' | 'fingerprint' | 'nodes'
> & {
  nodes: Omit<IssueNode, 'fingerprint' | 'states'>[];
};

/** An issue found on a page in one or more states. */
export type MergedIssue = Omit<StateIssue, 'nodes'> & {
  states: StateName[];
  nodes: Omit<IssueNode, 'fingerprint'>[];
};

/** Display names of the engines, for messages merged into another engine's issue. */
const ENGINE_LABELS: Record<string, string> = {
  'axe-core': 'axe-core',
  'ibm-equal-access': 'IBM Equal Access',
};

const STRENGTH = { fail: 2, 'needs-review': 1 } as const;

export interface EngineMergeStats {
  /** Elements the second engine reported that the first had already reported for the same criterion. */
  merged: number;
  /** Elements only the second engine reported. */
  added: number;
}

/**
 * Merges a second engine's issues into the first engine's, on one page in
 * one state: an element both engines report for a shared success
 * criterion is reported once, under the first engine's issue, with the
 * second engine's message added to the element and its rule listed in
 * alsoFoundBy. This happens only when the first engine's outcome is at
 * least as strong (a failure absorbs a "needs review", not the other way).
 * Elements only the second engine reports stay in its own issues.
 */
export function mergeEngines(
  first: StateIssue[],
  second: StateIssue[],
  stats: EngineMergeStats = { merged: 0, added: 0 },
): StateIssue[] {
  const out = first.map((i) => ({ ...i, nodes: i.nodes.map((n) => ({ ...n })) }));
  const rest: StateIssue[] = [];
  for (const issue of second) {
    const left: StateIssue['nodes'] = [];
    for (const node of issue.nodes) {
      const target = issue.bestPractice
        ? undefined
        : out.find(
            (t) =>
              !t.bestPractice &&
              t.component === issue.component &&
              STRENGTH[t.outcome] >= STRENGTH[issue.outcome] &&
              t.criteria.some((c) => issue.criteria.includes(c)) &&
              t.nodes.some((n) => n.selector === node.selector),
          );
      const same = target?.nodes.find((n) => n.selector === node.selector);
      if (!target || !same) {
        left.push(node);
        continue;
      }
      const label = ENGINE_LABELS[issue.engine] ?? issue.engine;
      if (node.summary)
        same.summary = `${same.summary}\n\n${label} (${issue.ruleId}): ${node.summary}`;
      const also = target.alsoFoundBy ?? [];
      if (!also.some((a) => a.engine === issue.engine && a.ruleId === issue.ruleId)) {
        also.push({
          engine: issue.engine,
          ruleId: issue.ruleId,
          help: issue.help,
          helpUrl: issue.helpUrl,
        });
      }
      target.alsoFoundBy = also;
      stats.merged += 1;
    }
    if (!issue.bestPractice) stats.added += left.length;
    if (left.length > 0) rest.push({ ...issue, nodes: left });
  }
  return [...out, ...rest];
}

function issueKey(i: StateIssue): string {
  return [i.engine, i.ruleId, i.outcome, i.component ?? ''].join('\u0000');
}

/**
 * Merges the issues found on one page in each state, so an element that
 * fails in several states is reported once, with the states it fails in.
 * Issues are the same when engine, rule and outcome match; elements are the
 * same when their selectors match. The first state's evidence is kept, and a
 * later state's screenshot is used when the first has none.
 */
export function mergeStates(perState: { state: StateName; issues: StateIssue[] }[]): MergedIssue[] {
  const merged = new Map<string, MergedIssue>();
  for (const { state, issues } of perState) {
    for (const issue of issues) {
      const key = issueKey(issue);
      let target = merged.get(key);
      if (!target) {
        target = { ...issue, states: [], nodes: [] };
        merged.set(key, target);
      }
      for (const a of issue.alsoFoundBy ?? []) {
        const also = target.alsoFoundBy ?? [];
        if (!also.some((b) => b.engine === a.engine && b.ruleId === a.ruleId)) also.push(a);
        target.alsoFoundBy = also;
      }
      if (!target.states.includes(state)) target.states.push(state);
      for (const node of issue.nodes) {
        const same = target.nodes.find((n) => n.selector === node.selector);
        if (!same) {
          target.nodes.push({ ...node, states: [state] });
          continue;
        }
        if (!same.states.includes(state)) same.states.push(state);
        if (!same.screenshot && node.screenshot) same.screenshot = node.screenshot;
      }
    }
  }
  return [...merged.values()];
}
