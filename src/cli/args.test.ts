import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { UsageError } from '../errors.js';
import { parseCommand } from './args.js';

describe('parseCommand', () => {
  it('shows help with no arguments and for --help', async () => {
    expect(await parseCommand([])).toEqual({ command: 'help' });
    expect(await parseCommand(['--help'])).toEqual({ command: 'help' });
    expect(await parseCommand(['scan', '--help'])).toEqual({ command: 'help', topic: 'scan' });
    expect(await parseCommand(['help', 'scan'])).toEqual({ command: 'help', topic: 'scan' });
  });

  it('leaves the profile, WCAG version and level to the scan, and uses every format by default', async () => {
    const cmd = await parseCommand(['scan', 'https://example.com/']);
    expect(cmd).toMatchObject({
      command: 'scan',
      urls: ['https://example.com/'],
      formats: ['html', 'md', 'json', 'csv', 'sarif'],
      screenshots: true,
    });
    expect(cmd).not.toHaveProperty('profiles');
    expect(cmd).not.toHaveProperty('wcagVersion');
    expect(cmd).not.toHaveProperty('level');
  });

  it('reads profiles, comma separated or repeated, and refuses unknown ones', async () => {
    expect(
      await parseCommand([
        'scan',
        'https://example.com/',
        '--profile',
        'UK-public-sector, eu-eaa',
        '--profile',
        'us-508',
      ]),
    ).toMatchObject({ profiles: ['uk-public-sector', 'eu-eaa', 'us-508'] });
    await expect(
      parseCommand(['scan', 'https://example.com/', '--profile', 'uk,mars']),
    ).rejects.toThrow(/--profile takes .*wcag22-aa.*; unknown: mars\./);
  });

  it('reads the profiles and standards commands', async () => {
    expect(await parseCommand(['profiles'])).toEqual({ command: 'profiles', json: false });
    expect(await parseCommand(['standards', '--json'])).toEqual({
      command: 'standards',
      json: true,
    });
    expect(await parseCommand(['profiles', '--help'])).toEqual({
      command: 'help',
      topic: 'profiles',
    });
  });

  it('reads options', async () => {
    const cmd = await parseCommand([
      'scan',
      'https://example.com/',
      '--wcag',
      '2.1',
      '--level',
      'aaa',
      '--formats',
      'md,json',
      '--fail-on',
      'Serious',
      '--delay',
      '0.25',
      '--timeout',
      '10',
      '--concurrency',
      '4',
      '--viewport',
      '375x667',
      '--no-screenshots',
      '--locale',
      'pt-PT',
      '--timezone',
      'Europe/Lisbon',
      '--browser-channel',
      'chrome',
      '--headed',
      '--no-scroll',
    ]);
    expect(cmd).toMatchObject({
      locale: 'pt-PT',
      timezone: 'Europe/Lisbon',
      browserChannel: 'chrome',
      headed: true,
      scroll: false,
      wcagVersion: '2.1',
      level: 'AAA',
      formats: ['md', 'json'],
      failOn: 'serious',
      delayMs: 250,
      timeoutMs: 10_000,
      concurrency: 4,
      viewport: { width: 375, height: 667 },
      screenshots: false,
    });
  });

  it('reads the browser plugin options', async () => {
    expect(
      await parseCommand([
        'scan',
        'https://a.example/',
        '--stealth',
        '--browser-plugin',
        'puppeteer-extra-plugin-adblocker',
        '--browser-plugin',
        '@scope/plugin',
      ]),
    ).toMatchObject({
      stealth: true,
      browserPlugins: ['puppeteer-extra-plugin-adblocker', '@scope/plugin'],
    });
    expect(await parseCommand(['scan', 'https://a.example/'])).toMatchObject({
      stealth: false,
      browserPlugins: [],
    });
  });

  it('reads the states to scan', async () => {
    const states = async (value: string) =>
      (
        (await parseCommand(['scan', 'https://a.example/', '--states', value])) as {
          states: string[];
        }
      ).states;
    expect(await states('dark, Mobile')).toEqual(['mobile', 'dark']);
    expect(await states('none')).toEqual([]);
    expect(await states('all')).toEqual(['mobile', 'dark', 'reduced-motion', 'forced-colors']);
    expect(await parseCommand(['scan', 'https://a.example/'])).not.toHaveProperty('states');
  });

  it('reads the cookie banner options', async () => {
    const cmd = await parseCommand([
      'scan',
      'https://a.example/',
      '--consent',
      'Hide',
      '--consent-selector',
      '#no-thanks',
      '--dismiss',
      '.close',
      '--dismiss',
      '#x',
    ]);
    expect(cmd).toMatchObject({
      consent: 'hide',
      consentSelector: '#no-thanks',
      dismiss: ['.close', '#x'],
    });
    expect(await parseCommand(['scan', 'https://a.example/'])).toMatchObject({
      consent: 'reject',
      dismiss: [],
    });
  });

  it('reads a file of URLs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'acessivo-args-'));
    try {
      const file = join(dir, 'urls.txt');
      writeFileSync(file, '# pages\nhttps://a.example/\r\n\n  https://a.example/b  \n');
      const cmd = await parseCommand(['scan', '--urls-file', file]);
      expect(cmd).toMatchObject({ urls: ['https://a.example/', 'https://a.example/b'] });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.each([
    [['scan']],
    [['scan', 'https://a.example/', '--wcag', '3.0']],
    [['scan', 'https://a.example/', '--level', 'B']],
    [['scan', 'https://a.example/', '--formats', 'pdf']],
    [['scan', 'https://a.example/', '--fail-on', 'high']],
    [['scan', 'https://a.example/', '--concurrency', '0']],
    [['scan', 'https://a.example/', '--delay', '-1']],
    [['scan', 'https://a.example/', '--viewport', 'wide']],
    [['scan', 'https://a.example/', '--states', 'tablet']],
    [['scan', 'https://a.example/', '--states', ',']],
    [['scan', 'https://a.example/', '--consent', 'ignore']],
    [['scan', 'https://a.example/', '--unknown']],
    [['scan', 'https://a.example/', '--out', 'a', '--out-base', 'b']],
    [['crawl', 'https://a.example/']],
    [['compare', 'a.json']],
    [['compare', 'a.json', 'b.json', 'c.json']],
    [['compare', 'a.json', 'b.json', '--fail-on', 'high']],
    [['pages']],
    [['pages', 'https://a.example/', '--seed', '4294967296']],
    [['pages', 'https://a.example/', '--max-pages', '0']],
    [['pages', 'https://a.example/', '--formats', 'html']],
    [['pages', 'https://a.example/', '--states', 'mobile']],
    [['pages', 'https://a.example/', '--out', '']],
  ])('rejects invalid usage: %j', async (argv) => {
    await expect(parseCommand(argv)).rejects.toBeInstanceOf(UsageError);
  });

  it('parses --baseline and the compare command', async () => {
    expect(
      await parseCommand(['scan', 'https://a.example/', '--baseline', 'old.json']),
    ).toMatchObject({ command: 'scan', baseline: 'old.json' });
    expect(
      await parseCommand(['compare', 'old.json', 'new.json', '--fail-on', 'Serious', '--json']),
    ).toEqual({
      command: 'compare',
      baseline: 'old.json',
      current: 'new.json',
      failOn: 'serious',
      json: true,
    });
    expect(await parseCommand(['compare', '--help'])).toEqual({
      command: 'help',
      topic: 'compare',
    });
  });

  it('parses the pages command with the discovery options of scan', async () => {
    expect(await parseCommand(['pages', 'https://a.example/'])).toEqual({
      command: 'pages',
      urls: ['https://a.example/'],
      allowManyPages: false,
      include: [],
      exclude: [],
      sitemaps: [],
      ignoreRobots: false,
      yes: false,
      json: false,
    });
    expect(
      await parseCommand([
        'pages',
        'https://a.example/',
        '--max-pages',
        '600',
        '--allow-many-pages',
        '--depth',
        '2',
        '--include',
        '/blog/*',
        '--exclude',
        '/blog/old/*',
        '--sitemap',
        'https://a.example/s.xml',
        '--seed',
        '42',
        '--ignore-robots',
        '-y',
        '--user-agent',
        'Test',
        '--locale',
        'pt-PT',
        '--timeout',
        '5',
        '--concurrency',
        '3',
        '--delay',
        '0.5',
        '--browser-channel',
        'chrome',
        '--out',
        'pages.txt',
        '--json',
      ]),
    ).toEqual({
      command: 'pages',
      urls: ['https://a.example/'],
      maxPages: 600,
      allowManyPages: true,
      depth: 2,
      include: ['/blog/*'],
      exclude: ['/blog/old/*'],
      sitemaps: ['https://a.example/s.xml'],
      seed: 42,
      ignoreRobots: true,
      yes: true,
      userAgent: 'Test',
      locale: 'pt-PT',
      timeoutMs: 5000,
      concurrency: 3,
      delayMs: 500,
      browserChannel: 'chrome',
      out: 'pages.txt',
      json: true,
    });
    expect(await parseCommand(['pages', '--help'])).toEqual({ command: 'help', topic: 'pages' });
  });

  it('lists a file of URLs alone without following links, as scan does', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'acessivo-args-'));
    try {
      const file = join(dir, 'pages.txt');
      writeFileSync(file, '# a comment\nhttps://a.example/\n\n# start page\nhttps://a.example/b\n');
      expect(await parseCommand(['pages', '--urls-file', file])).toMatchObject({
        urls: ['https://a.example/', 'https://a.example/b'],
        depth: 0,
      });
      expect(
        await parseCommand(['pages', 'https://a.example/', '--urls-file', file]),
      ).not.toHaveProperty('depth');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
