// SARIF 2.1.0 output (results.sarif), so code scanning tools such as GitHub
// code scanning can show the issues (SCANNER.md section 7).

import type { Issue, ScanResults } from '../model/types.js';
import { criterionLabel, outcomeLabel, pagesText, statesText } from './text.js';

/** GitHub code scanning rejects a whole file with more results than this in a run. */
export const MAX_RESULTS_PER_RUN = 25_000;

const ENGINE_INFO: Record<string, { name: string; informationUri: string }> = {
  'axe-core': { name: 'axe-core', informationUri: 'https://github.com/dequelabs/axe-core' },
  'ibm-equal-access': {
    name: 'IBM Equal Access Accessibility Checker',
    informationUri: 'https://github.com/IBMa/equal-access',
  },
  'acessivo-scanner': {
    name: 'Acessivo Scanner checks',
    informationUri: 'https://github.com/acessivo/scanner',
  },
};

type Level = 'error' | 'warning' | 'note';

/** Failures are errors, items needing review warnings, best practices notes. */
function levelOf(issue: Issue): Level {
  if (issue.bestPractice) return 'note';
  return issue.outcome === 'fail' ? 'error' : 'warning';
}

function severityOf(level: Level): 'error' | 'warning' | 'recommendation' {
  return level === 'note' ? 'recommendation' : level;
}

/** Tags for filtering: "accessibility", the criteria ("WCAG 1.1.1") and the outcome. */
function tagsOf(issue: Issue): string[] {
  return [
    'accessibility',
    ...issue.criteria.map((c) => `WCAG ${c}`),
    ...(issue.bestPractice ? ['best-practice'] : []),
  ];
}

interface Rule {
  id: string;
  name: string;
  shortDescription: { text: string };
  fullDescription: { text: string };
  helpUri: string;
  help: { text: string; markdown: string };
  defaultConfiguration: { level: Level };
  properties: {
    tags: string[];
    precision: 'high' | 'medium';
    'problem.severity': 'error' | 'warning' | 'recommendation';
  };
}

function ruleOf(issue: Issue, results: ScanResults): Rule {
  const level = levelOf(issue);
  const criteria = issue.criteria.map((c) => criterionLabel(c, results));
  const about =
    criteria.length > 0 ? `Success criteria: ${criteria.join('; ')}.` : 'Best practice.';
  return {
    id: issue.ruleId,
    name: issue.ruleId,
    shortDescription: { text: issue.help },
    fullDescription: { text: issue.description },
    helpUri: issue.helpUrl,
    help: {
      text: `${issue.description} ${about} ${issue.helpUrl}`,
      markdown: `${issue.description}\n\n${about}\n\n[Rule documentation](${issue.helpUrl})`,
    },
    defaultConfiguration: { level },
    properties: {
      tags: tagsOf(issue),
      // Automated failures are reliable; items needing review are prompts.
      precision: issue.outcome === 'fail' ? 'high' : 'medium',
      'problem.severity': severityOf(level),
    },
  };
}

/** The SARIF log for the scan: one run per engine, one result per element. */
export function sarifLog(results: ScanResults): object {
  // Every engine that ran gets a run, even with no results, so a clean scan clears old alerts.
  const engines = [
    ...new Set([...results.engines.map((e) => e.name), ...results.issues.map((i) => i.engine)]),
  ];
  const versions = new Map(results.engines.map((e) => [e.name, e.version]));
  const runs = engines.map((engine) => {
    const issues = results.issues.filter((i) => i.engine === engine);
    const rules: Rule[] = [];
    const ruleIndex = new Map<string, number>();
    const out: object[] = [];
    let left = 0;
    for (const issue of issues) {
      // A rule can report failures and items needing review; the first seen sets its defaults.
      if (!ruleIndex.has(issue.ruleId)) {
        ruleIndex.set(issue.ruleId, rules.length);
        rules.push(ruleOf(issue, results));
      }
      for (const node of issue.nodes) {
        if (out.length >= MAX_RESULTS_PER_RUN) {
          left += 1;
          continue;
        }
        const onPages = node.pages ?? issue.pages;
        const where = [
          onPages ? `site-wide, ${pagesText(onPages)}` : `page ${String(issue.page)}`,
          ...(issue.component ? [`in the ${issue.component}`] : []),
          node.states.length > 0 ? statesText(node.states) : '',
        ]
          .filter(Boolean)
          .join(', ');
        out.push({
          ruleId: issue.ruleId,
          ruleIndex: ruleIndex.get(issue.ruleId),
          level: levelOf(issue),
          ...(issue.baseline && issue.baseline.status !== 'not-compared'
            ? { baselineState: issue.baseline.status === 'new' ? 'new' : 'unchanged' }
            : {}),
          message: {
            text: `${outcomeLabel(issue.outcome)}: ${issue.help} (${where}). ${node.summary}`.trim(),
          },
          locations: [
            {
              physicalLocation: {
                artifactLocation: { uri: issue.pageUrl },
                // Web pages have no source lines; the element is in logicalLocations.
                region: { startLine: 1, snippet: { text: node.html } },
              },
              logicalLocations: [{ fullyQualifiedName: node.selector, kind: 'element' }],
            },
          ],
          // A site-wide element is located on its first page; the others are related.
          ...(onPages && onPages.length > 1
            ? {
                relatedLocations: onPages.slice(1).map((n, index) => ({
                  id: index + 1,
                  physicalLocation: {
                    artifactLocation: {
                      uri: results.pages.find((p) => p.number === n)?.url ?? issue.pageUrl,
                    },
                    region: { startLine: 1 },
                  },
                  logicalLocations: [{ fullyQualifiedName: node.selector, kind: 'element' }],
                  message: { text: `Also on page ${String(n)}` },
                })),
              }
            : {}),
          partialFingerprints: {
            // GitHub uses this key to recognise a result across scans; the
            // scanner's own fingerprint is stable across builds of the page.
            primaryLocationLineHash: `${node.fingerprint}:1`,
            'acessivoIssue/v1': issue.fingerprint,
            'acessivoElement/v1': node.fingerprint,
          },
          properties: {
            issue: issue.id,
            page: issue.page,
            ...(onPages ? { pages: onPages } : {}),
            ...(issue.baseline ? { baseline: issue.baseline.status } : {}),
            outcome: issue.outcome,
            impact: issue.impact,
            criteria: issue.criteria,
            states: node.states,
            ...(issue.component ? { component: issue.component } : {}),
            ...(issue.alsoFoundBy
              ? { alsoFoundBy: issue.alsoFoundBy.map((x) => `${x.engine} ${x.ruleId}`) }
              : {}),
            ...(node.xpath ? { xpath: node.xpath } : {}),
            ...(node.screenshot ? { screenshot: node.screenshot } : {}),
          },
        });
      }
    }
    const info = ENGINE_INFO[engine] ?? { name: engine, informationUri: results.tool.repository };
    return {
      tool: {
        driver: {
          name: info.name,
          ...(versions.get(engine) ? { version: versions.get(engine) } : {}),
          informationUri: info.informationUri,
          rules,
        },
      },
      invocations: [
        {
          executionSuccessful: true,
          startTimeUtc: results.startedAt,
          endTimeUtc: results.finishedAt,
        },
      ],
      automationDetails: { id: `acessivo-scanner/${engine}/` },
      properties: {
        scanner: `${results.tool.name} ${results.tool.version}`,
        disclaimer: results.disclaimer,
        ...(left > 0 ? { resultsLeftOut: left } : {}),
      },
      results: out,
    };
  });
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs,
  };
}

export function renderSarif(results: ScanResults): string {
  return `${JSON.stringify(sarifLog(results), null, 2)}\n`;
}
