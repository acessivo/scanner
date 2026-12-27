import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';

import type * as Core from '../src/core.js';
import { issueFingerprint } from '../src/model/fingerprint.js';
import { sha256Hex } from '../src/model/sha256.js';

const root = new URL('../', import.meta.url);
const entry = fileURLToPath(new URL('src/core.ts', root));
const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(new URL(path, root), 'utf8')) as unknown;

async function bundle(format: 'esm' | 'iife') {
  return build({
    entryPoints: [entry],
    bundle: true,
    platform: 'browser',
    format,
    globalName: 'core',
    write: false,
    metafile: true,
    logLevel: 'silent',
  });
}

describe('the browser-safe entry point (@acessivo/scanner/core)', () => {
  it('bundles for the browser with no Node.js modules or dependencies', async () => {
    const result = await bundle('esm');
    expect(result.errors).toEqual([]);
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs.filter((i) => i.startsWith('node:') || i.includes('node_modules'))).toEqual([]);
    expect(result.outputFiles[0]?.text ?? '').not.toMatch(/\brequire\(/);
  });

  it('runs without Node.js globals, from data given with provideData', async () => {
    const code = (await bundle('iife')).outputFiles[0]?.text ?? '';
    // A context with only what browsers also have: no process, no require.
    const context: Record<string, unknown> = { TextEncoder, URL };
    runInNewContext(`${code};globalThis.core = core;`, context);
    const core = context.core as typeof Core;

    expect(() => core.criterion('1.1.1')).toThrow(/provideData/);
    core.provideData({
      'wcag.json': readJson('data/wcag.json'),
      'axe-rules.json': readJson('data/axe-rules.json'),
    });
    expect(core.criterion('1.1.1')?.level).toBe('A');

    const issues = core.toPageIssues({
      violations: [
        {
          id: 'image-alt',
          impact: 'critical',
          tags: ['wcag2a'],
          description: 'd',
          help: 'h',
          helpUrl: 'https://dequeuniversity.com/rules/axe/4.14/image-alt?application=axeAPI',
          nodes: [
            {
              target: ['img'],
              html: '<img src="a.png">',
              failureSummary: 'Fix this',
              any: [],
              all: [],
              none: [],
            },
          ],
        },
      ],
      incomplete: [],
    } as unknown as Parameters<typeof core.toPageIssues>[0]);
    expect(issues[0]?.criteria).toContain('1.1.1');
    expect(issues[0]?.helpUrl).not.toContain('application=');

    const merged = core.mergeStates([{ state: 'desktop', issues }]);
    const placed = core.placeIssues(merged, 1, 'https://example.com/a');
    expect(placed[0]?.fingerprint).toBe(
      issueFingerprint(
        'axe-core',
        'image-alt',
        'fail',
        placed[0]?.criteria ?? [],
        'https://example.com/a',
      ),
    );
  });
});

describe('sha256Hex', () => {
  it('matches node:crypto for short, long and non-ASCII text', () => {
    const samples = ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'x'.repeat(1000)];
    samples.push('axe-core\u0000image-alt\u0000fail\u00001.1.1\u0000/café?q=ü✓');
    for (const text of samples) {
      expect(sha256Hex(text)).toBe(createHash('sha256').update(text).digest('hex'));
    }
  });
});
