import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { AxeBuilder } from '@axe-core/playwright';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { run } from '../src/cli/run.js';
import {
  AUDIT_SCHEMA_VERSION,
  auditPageIssues,
  auditView,
  checkAudit,
  combinedResult,
  hasGaps,
  issueFingerprint,
  renderAuditCsv,
  renderAuditHtml,
  renderAuditMarkdown,
  renderAuditReports,
} from '../src/core.js';
import type { AuditFile, Issue, ScanResults, StateIssue } from '../src/core.js';
import { scan, writeReports } from '../src/index.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

// The audit file (schema/audit.v1.json) and the manual audit report
// (SCANNER.md milestone 3b), as the Acessivo Audit extension writes the
// file: a scan of one page, that page linked and checked again in the
// browser, a signed-in page the scanner never saw, and a page left out of
// the sample.

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const T = '2026-12-28T10:00:00.000Z';

let server: FixtureServer;
let outDir: string;
let scanned: ScanResults;

beforeAll(async () => {
  server = await startFixtureServer();
  outDir = mkdtempSync(join(tmpdir(), 'acessivo-audit-'));
  scanned = await scan({
    urls: [`${server.origin}/images.html`],
    outDir,
    depth: 0,
    delayMs: 0,
    waitAfterLoadMs: 0,
    states: [],
  });
  await writeReports(scanned, outDir, ['json']);
}, 120_000);

afterAll(async () => {
  await server.close();
  rmSync(outDir, { recursive: true, force: true });
});

/** An issue of the scan as a run in the browser gives it, before it is placed. */
function asStateIssue(issue: Issue): StateIssue {
  return {
    engine: issue.engine,
    ruleId: issue.ruleId,
    outcome: issue.outcome,
    impact: issue.impact,
    criteria: issue.criteria,
    bestPractice: issue.bestPractice,
    description: issue.description,
    help: issue.help,
    helpUrl: issue.helpUrl,
    nodes: issue.nodes.map((n) => ({ selector: n.selector, html: n.html, summary: n.summary })),
  };
}

const STATE_INFO = {
  viewport: { width: 1280, height: 720 },
  screen: { width: 1280, height: 720 },
  deviceScaleFactor: 1,
  isMobile: false,
  hasTouch: false,
  colorScheme: 'light',
  reducedMotion: 'no-preference',
  forcedColors: 'none',
  userAgent: 'Mozilla/5.0 Chrome/150.0.0.0',
  signedIn: true,
} as const;

const ENGINE = { name: 'axe-core', version: '4.11.0', rulesRun: 90 };

const SIGNED_IN_ISSUE: StateIssue = {
  engine: 'axe-core',
  ruleId: 'button-name',
  outcome: 'fail',
  impact: 'critical',
  criteria: ['4.1.2'],
  bestPractice: false,
  description: 'Ensure buttons have discernible text',
  help: 'Buttons must have discernible text',
  helpUrl: 'https://dequeuniversity.com/rules/axe/4.11/button-name',
  nodes: [{ selector: '#menu > button', html: '<button><svg></svg></button>', summary: 'Fix' }],
};

/** The audit, as the extension would export it, with the scan's screenshots as evidence. */
function makeAudit(complete = false): AuditFile {
  const pageUrl = scanned.pages[0]?.url ?? '';
  const scanEvidence = Object.fromEntries(
    [...new Set(scanned.issues.flatMap((i) => i.nodes.flatMap((n) => n.screenshot ?? [])))].map(
      (path, i) => [path, `scan-${String(i + 1)}`],
    ),
  );
  const audit: AuditFile = {
    schemaVersion: AUDIT_SCHEMA_VERSION,
    tool: {
      name: 'Acessivo Audit',
      version: '0.3.0',
      homepage: 'https://acessivo.com',
      repository: 'https://github.com/acessivo/extension',
      scannerVersion: scanned.tool.version,
    },
    id: 'audit-1',
    createdAt: T,
    updatedAt: T,
    start: 'scan',
    details: {
      siteName: 'Fixture shop',
      baseUrls: [`${server.origin}/`],
      inScope: 'The public pages and the account area.',
      outOfScope: 'Third-party payment pages.',
      auditor: 'Ana Auditor',
      date: '2026-12-28',
      environment: 'Windows 11, NVDA 2026.4 with Firefox 150',
      personalData: true,
    },
    selection: {
      profiles: ['uk-public-sector'],
      wcagVersion: '2.2',
      level: 'AA',
      bestPractices: false,
    },
    pages: [
      {
        id: 'p1',
        url: pageUrl,
        title: 'Images',
        addedAt: T,
        reachedBy: '',
        gates: [],
        inSample: true,
        reasons: ['common'],
        reasonNote: 'From the scan: home page',
        scanPage: 1,
        runs: [
          {
            id: 'r1',
            state: 'in-browser',
            stateInfo: { name: 'in-browser', ...STATE_INFO },
            ranAt: T,
            url: pageUrl,
            title: 'Images',
            engine: ENGINE,
            applied: ['image-alt', 'button-name'],
            issues: scanned.issues.slice(0, 1).map(asStateIssue),
            framesNotChecked: [],
          },
        ],
        results: {
          '1.1.1': { result: 'fail', notes: 'The logo has no text alternative.', updatedAt: T },
          '1.4.3': { result: 'pass', notes: '', updatedAt: T },
        },
      },
      {
        id: 'p2',
        url: `${server.origin}/account/`,
        title: 'Your account',
        addedAt: T,
        reachedBy: 'Signed in as a test customer',
        gates: ['sign-in'],
        inSample: true,
        reasons: ['essential'],
        reasonNote: '',
        runs: [
          {
            id: 'r2',
            state: 'in-browser-menu-expanded',
            stateInfo: { name: 'in-browser-menu-expanded', label: 'Menu expanded', ...STATE_INFO },
            ranAt: T,
            url: `${server.origin}/account/`,
            title: 'Your account',
            engine: ENGINE,
            applied: ['button-name'],
            issues: [SIGNED_IN_ISSUE],
            framesNotChecked: [{ url: 'https://pay.example/', reason: 'no access to its origin' }],
          },
        ],
        results: { '1.1.1': { result: 'not-applicable', notes: '', updatedAt: T } },
      },
      {
        id: 'p3',
        url: `${server.origin}/links.html`,
        title: 'Links',
        addedAt: T,
        reachedBy: '',
        gates: [],
        inSample: false,
        reasons: [],
        reasonNote: '',
        runs: [],
        results: {},
      },
    ],
    processes: [
      {
        id: 'buy',
        name: 'Check out',
        description: 'From the basket to the order confirmation.',
        steps: [
          { pageId: 'p1', name: 'Choose a product' },
          { pageId: 'p2', name: 'Review the order' },
        ],
      },
    ],
    findings: [],
    reviews: [],
    requirements: [
      {
        standard: 'uk-psbar',
        requirement: 'statement-published',
        result: 'not-met',
        notes: 'No accessibility statement is linked.',
        updatedAt: T,
      },
    ],
    evidence: [
      ...Object.entries(scanEvidence).map(([path, id]) => ({
        id,
        type: 'image/png',
        file: path,
        createdAt: T,
        redacted: false,
      })),
      {
        id: 'shot-1',
        type: 'image/png',
        file: 'evidence/shot-1.png',
        createdAt: T,
        redacted: true,
        caption: 'The account menu with focus on a button that has no visible focus indicator',
        url: `${server.origin}/account/`,
      },
    ],
    scan: { results: scanned, source: 'images-scan.zip', importedAt: T, evidence: scanEvidence },
  };

  const [p1, p2] = audit.pages;
  if (!p1 || !p2) throw new Error('no pages');
  const first = auditPageIssues(audit, p1)[0];
  const signedIn = auditPageIssues(audit, p2)[0];
  if (!first || !signedIn) throw new Error('no automated results to review');
  audit.findings = [
    {
      id: 'f1',
      criteria: first.criteria.length > 0 ? first.criteria : ['1.1.1'],
      pageIds: ['p1'],
      elements: [{ selector: first.nodes[0]?.selector ?? 'img', html: first.nodes[0]?.html ?? '' }],
      title: 'Logo has no text alternative',
      description: 'The logo image has no alt attribute.\nScreen readers read the file name.',
      userImpact: 'Blind people do not know whose site this is.',
      severity: 'serious',
      foundWith: 'NVDA 2026.4 with Firefox 150',
      steps: '1. Open the page.\n2. Read the header with a screen reader.',
      recommendation: 'Give the logo alt text naming the organisation.',
      transcript: 'graphic, logo-final-v2.png',
      evidence: [],
      fromIssue: first.fingerprint,
      fingerprint: first.fingerprint,
      createdAt: T,
      updatedAt: T,
    },
    {
      id: 'f2',
      criteria: ['2.4.7'],
      pageIds: ['p1', 'p2'],
      elements: [
        { selector: '#menu > button', html: '<button>Menu</button>', role: 'button', name: 'Menu' },
      ],
      title: 'No visible focus on the menu button',
      description: 'The menu button shows no focus indicator.',
      userImpact: 'Keyboard users lose track of where they are.',
      severity: 'moderate',
      foundWith: 'Keyboard, Firefox 150',
      steps: 'Tab to the menu button.',
      recommendation: 'Add a visible focus style.',
      transcript: '',
      evidence: ['shot-1'],
      fingerprint: issueFingerprint(
        'manual',
        '#menu > button',
        'fail',
        ['2.4.7'],
        '',
        undefined,
        true,
      ),
      createdAt: T,
      updatedAt: T,
    },
  ];
  audit.reviews = [
    {
      fingerprint: first.fingerprint,
      pageId: 'p1',
      decision: 'confirmed',
      reason: '',
      findingId: 'f1',
      decidedAt: T,
    },
    {
      fingerprint: signedIn.fingerprint,
      pageId: 'p2',
      decision: 'rejected',
      reason: 'The button is named by aria-labelledby, which the rule missed.',
      decidedAt: T,
    },
  ];
  audit.retest = {
    earlier: {
      id: 'audit-0',
      date: '2026-06-01',
      siteName: 'Fixture shop',
      auditor: 'Ana Auditor',
    },
    findings: [
      {
        fingerprint: '0123456789abcdef',
        title: 'Form fields without labels',
        criteria: ['1.3.1', '3.3.2'],
        severity: 'serious',
        pageUrls: [`${server.origin}/forms.html`],
        status: 'fixed',
        notes: 'Every field has a label now.',
        evidence: [],
        updatedAt: T,
      },
      {
        fingerprint: audit.findings[1]?.fingerprint ?? '',
        title: 'No visible focus on the menu button',
        criteria: ['2.4.7'],
        severity: 'moderate',
        pageUrls: [pageUrl],
        status: 'not-fixed',
        notes: '',
        evidence: [],
        findingId: 'f2',
        updatedAt: T,
      },
    ],
  };
  if (complete) {
    // Every criterion tested on every page in the sample, every result
    // reviewed, every requirement checked and an outcome for every target.
    const view = auditView(audit);
    for (const p of audit.pages.filter((pg) => pg.inSample)) {
      for (const c of view.criteria)
        p.results[c.id] ??= { result: 'pass', notes: '', updatedAt: T };
    }
    for (const ai of view.sample.flatMap((p) => p.issues)) {
      if (!ai.review) {
        const pageId = view.pages[ai.issue.page - 1]?.page.id ?? '';
        audit.reviews.push({
          fingerprint: ai.issue.fingerprint,
          pageId,
          decision: 'rejected',
          reason: 'Checked by hand.',
          decidedAt: T,
        });
      }
    }
    audit.requirements = view.standards.flatMap((s) =>
      s.requirements.map((r) => ({
        standard: s.standard.id,
        requirement: r.requirement.id,
        result: 'met' as const,
        notes: '',
        updatedAt: T,
      })),
    );
    audit.outcome = {
      conformance: [
        { target: 'wcag', outcome: 'partially-conforms', note: '' },
        ...view.standards.map((s) => ({
          target: s.standard.id,
          outcome: 'partially-conforms' as const,
          note: '',
        })),
      ],
      summary: 'Mostly accessible.',
      recordedAt: T,
    };
    for (const item of audit.retest.findings)
      if (item.status === 'to-retest') item.status = 'fixed';
  }
  return audit;
}

function validator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats.default(ajv);
  const read = (name: string): object =>
    JSON.parse(readFileSync(new URL(`../schema/${name}`, import.meta.url), 'utf8')) as object;
  ajv.addSchema(read('results.v1.json'));
  return ajv.compile(read('audit.v1.json'));
}

describe('the audit schema', () => {
  it('accepts an audit as the extension writes it', () => {
    const validate = validator();
    expect(validate(makeAudit()), JSON.stringify(validate.errors)).toBe(true);
    expect(validate(makeAudit(true)), JSON.stringify(validate.errors)).toBe(true);
  });

  it('refuses wrong values', () => {
    const validate = validator();
    const badState = makeAudit();
    (badState.pages[1]?.runs[0] as { state: string }).state = 'menu-expanded';
    expect(validate(badState)).toBe(false);

    const noFingerprint = makeAudit() as unknown as { findings: Record<string, unknown>[] };
    delete noFingerprint.findings[0]?.fingerprint;
    expect(validate(noFingerprint)).toBe(false);

    const badResult = makeAudit();
    (badResult.pages[0]?.results['1.1.1'] as { result: string }).result = 'passed';
    expect(validate(badResult)).toBe(false);

    const badEvidence = makeAudit();
    (badEvidence.evidence[0] as { file: string }).file = '../secret.png';
    expect(validate(badEvidence)).toBe(false);
  });

  it('is read by checkAudit, which refuses other files', () => {
    expect(checkAudit(JSON.parse(JSON.stringify(makeAudit()))).id).toBe('audit-1');
    expect(() => checkAudit(scanned)).toThrow(/not an audit file/);
    expect(() => checkAudit({ ...makeAudit(), schemaVersion: '2.0.0' })).toThrow(/version 1/);
    const noFindings: Partial<AuditFile> = makeAudit();
    delete noFindings.findings;
    expect(() => checkAudit(noFindings)).toThrow(/its findings are missing/);
  });
});

describe('the audit view', () => {
  it('merges the scan and the browser for a linked page, and numbers results across the audit', () => {
    const view = auditView(makeAudit());
    const p1 = view.pages[0];
    const p2 = view.pages[1];
    expect(p1?.issues[0]?.source).toBe('both');
    expect(p1?.issues[0]?.issue.states).toEqual(['desktop', 'in-browser']);
    expect(p2?.issues[0]?.source).toBe('browser');
    const ids = view.pages.flatMap((p) => p.issues.map((i) => i.issue.id));
    expect(ids).toEqual(ids.map((_, i) => i + 1));
    expect(view.sample.map((p) => p.number)).toEqual([1, 2]);
  });

  it('gives each criterion the auditor’s result across the sample', () => {
    const view = auditView(makeAudit());
    const c = (id: string) => view.criteria.find((x) => x.id === id);
    expect(c('1.1.1')?.result).toBe('fail');
    expect(c('1.4.3')?.result).toBe('not-tested');
    expect(c('2.4.7')?.findings).toEqual([2]);
    expect(combinedResult(['pass', 'not-applicable'])).toBe('pass');
    expect(combinedResult(['not-applicable', 'not-applicable'])).toBe('not-applicable');
    expect(combinedResult(['pass', 'not-tested'])).toBe('not-tested');
  });

  it('sorts automated results by the auditor’s decision, and links findings to them', () => {
    const view = auditView(makeAudit());
    expect(view.automated.confirmed).toHaveLength(1);
    expect(view.automated.rejected).toHaveLength(1);
    const f1 = view.findings.find((f) => f.finding.id === 'f1');
    expect(f1?.confirms).toEqual([view.automated.confirmed[0]?.issue.id]);
  });

  it('finds the gaps, and none once the audit is complete', () => {
    const draft = auditView(makeAudit());
    expect(hasGaps(draft.gaps)).toBe(true);
    expect(draft.gaps.outcomeMissing).toBe(true);
    expect(draft.gaps.notTested).toBeGreaterThan(0);
    const done = auditView(makeAudit(true));
    expect(done.gaps).toEqual({
      notTested: 0,
      unreviewed: 0,
      requirementsNotTested: 0,
      outcomeMissing: false,
      toRetest: 0,
    });
  });

  it('compares with the earlier audit in a retest', () => {
    const r = auditView(makeAudit()).retest;
    expect(r?.fixed.map((i) => i.title)).toEqual(['Form fields without labels']);
    expect(r?.notFixed).toHaveLength(1);
    // f1 is new; f2 was in the earlier audit.
    expect(r?.newFindings).toEqual([1]);
  });
});

describe('the audit report', () => {
  it('says the same in HTML and Markdown, marks a draft, and keeps person and automation apart', () => {
    const audit = makeAudit();
    const html = renderAuditHtml(audit, { generator: 'Acessivo Scanner 9.9.9' });
    const md = renderAuditMarkdown(audit);
    for (const text of [html, md]) {
      expect(text).toContain('Accessibility retest report: Fixture shop');
      expect(text).toContain('this audit is not complete, so this report is a draft');
      expect(text).toContain('Results by success criterion');
      expect(text).toContain('Logo has no text alternative');
      expect(text).toContain('Confirmed by the auditor');
      expect(text).toContain('Not reviewed: automated only');
      expect(text).toContain('The button is named by aria-labelledby, which the rule missed.');
      expect(text).toContain('Form fields without labels');
      expect(text).toContain('Process: Check out');
      expect(text).toContain('in the browser, menu expanded');
      expect(text).toContain('UK Public Sector Bodies');
      expect(text).toContain('No accessibility statement is linked.');
      expect(text).toContain(
        `Audit recorded with Acessivo Audit 0.3.0 and Acessivo Scanner ${scanned.tool.version}`,
      );
    }
    expect(html).toContain('Report generated by Acessivo Scanner 9.9.9');
    expect(html).toContain('alt="The account menu with focus on a button');
    expect(html).toContain('src="evidence/shot-1.png"');
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
  });

  it('is not a draft once the audit is complete', () => {
    const audit = makeAudit(true);
    for (const text of [renderAuditHtml(audit), renderAuditMarkdown(audit)]) {
      expect(text).not.toContain('report is a draft');
      expect(text).toContain('Partially conforms');
      expect(text).toContain('Mostly accessible.');
    }
  });

  it('lists findings in findings.csv, one row each', () => {
    const csv = renderAuditCsv(makeAudit()).trimEnd().split('\r\n');
    expect(csv[0]).toMatch(/^finding,title,criteria,severity/);
    expect(csv).toHaveLength(3);
    expect(csv[1]).toContain('confirmed automated result');
    expect(csv[2]).toContain('evidence/shot-1.png');
    expect(csv[2]).toContain('not-fixed');
  });

  it('gives every format with renderAuditReports', () => {
    expect(renderAuditReports(makeAudit()).map((r) => r.file)).toEqual([
      'report.html',
      'report.md',
      'findings.csv',
      'audit.json',
    ]);
  });

  it.each(['light', 'dark'] as const)(
    'has no axe-core violations in report.html, in the %s colour scheme',
    async (colorScheme) => {
      const file = join(outDir, 'audit-report.html');
      writeFileSync(file, renderAuditHtml(makeAudit()));
      const browser = await chromium.launch();
      try {
        const context = await browser.newContext({ colorScheme });
        const page = await context.newPage();
        await page.goto(pathToFileURL(file).href);
        const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        const summary = results.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
        );
        expect(summary).toEqual([]);
        await page.setViewportSize({ width: 320, height: 640 });
        expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(
          320,
        );
      } finally {
        await browser.close();
      }
    },
    60_000,
  );
});

describe('acessivo-scanner report', () => {
  async function cli(argv: string[]): Promise<{ code: number; out: string[]; err: string[] }> {
    const out: string[] = [];
    const err: string[] = [];
    const code = await run(argv, { stdout: (t) => out.push(t), stderr: (t) => err.push(t) });
    return { code, out, err };
  }

  it('writes the audit report next to audit.json, and says it is a draft', async () => {
    const file = join(outDir, 'audit.json');
    writeFileSync(file, `${JSON.stringify(makeAudit(), null, 2)}\n`);
    const { code, out } = await cli(['report', file]);
    expect(code).toBe(0);
    for (const name of ['report.html', 'report.md', 'findings.csv'])
      expect(existsSync(join(outDir, name))).toBe(true);
    expect(out.join('\n')).toMatch(/Draft: the audit has gaps/);
    expect(readFileSync(join(outDir, 'report.html'), 'utf8')).toContain(
      'Accessibility retest report',
    );
  });

  it('writes to another folder with --out, copying the evidence', async () => {
    const other = join(outDir, 'elsewhere');
    const { code, out } = await cli([
      'report',
      join(outDir, 'audit.json'),
      '--out',
      other,
      '--formats',
      'md,json',
      '--json',
    ]);
    expect(code).toBe(0);
    const printed = JSON.parse(out.join('\n')) as { kind: string; files: string[]; draft: boolean };
    expect(printed.kind).toBe('audit');
    expect(printed.draft).toBe(true);
    expect(printed.files.map((f) => f.replace(/^.*[\\/]/, ''))).toEqual([
      'report.md',
      'audit.json',
    ]);
    expect(existsSync(join(other, 'evidence'))).toBe(true);
  });

  it('writes the scan reports again from a results.json', async () => {
    const other = join(outDir, 'again');
    const { code } = await cli([
      'report',
      join(outDir, 'results.json'),
      '--out',
      other,
      '--formats',
      'html,csv',
      '--no-manual',
    ]);
    expect(code).toBe(0);
    expect(existsSync(join(other, 'report.html'))).toBe(true);
    expect(existsSync(join(other, 'issues.csv'))).toBe(true);
    expect(existsSync(join(other, 'manual'))).toBe(false);
  });

  it('refuses unknown formats and files that are neither', async () => {
    const bad = await cli(['report', join(outDir, 'audit.json'), '--formats', 'sarif']);
    expect(bad.code).toBe(2);
    expect(bad.err.join('\n')).toMatch(/--formats for an audit.json/);
    const other = join(outDir, 'other.json');
    writeFileSync(other, '{"hello": 1}');
    expect((await cli(['report', other])).code).toBe(2);
    expect((await cli(['report'])).code).toBe(2);
  });
});
