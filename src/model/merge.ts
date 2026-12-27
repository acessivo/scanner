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
