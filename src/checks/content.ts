// Page checks of motion, skip links, page titles and language (SCANNER.md
// section 6), and the facts the site checks compare across pages.

import type { Page } from 'playwright';

import { runInPage } from '../browser/consent-page.js';
import type { PageIssue } from '../engines/axe.js';
import { MOTION, PAGE_FACTS, SKIP_LINKS, TEXT_BLOCKS } from './content-page.js';
import { detectLanguage, primaryLanguage } from './language.js';
import { ownIssue, ownRule } from './rules.js';

/** How long to watch carousels for slides that change on their own. */
export const CAROUSEL_WAIT_MS = 3_000;
const MAX_NODES = 10;

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  pt: 'Portuguese',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  it: 'Italian',
  nl: 'Dutch',
};
const languageName = (lang: string): string => LANGUAGE_NAMES[lang] ?? lang;

/**
 * Titles that do not describe a page: defaults of editors and frameworks,
 * and words that fit any page. Compared in lower case, after trimming.
 */
export const GENERIC_TITLES = new Set([
  'untitled',
  'untitled document',
  'untitled page',
  'document',
  'page',
  'new page',
  'new document',
  'index',
  'title',
  'page title',
  'my site',
  'my website',
  'website',
  'react app',
  'vite app',
  'vite + react',
  'vite + react + ts',
  'vite + vue',
  'vite + vue + ts',
  'vite + svelte',
  'nuxt app',
  'create next app',
  'next.js',
  'svelte app',
  'angular',
  'my app',
  'app',
  'expo',
  'home',
  'homepage',
  'home page',
  'welcome',
]);

export interface NavFact {
  selector: string;
  html: string;
  name: string;
  index: number;
  links: { path: string; text: string }[];
}

/** What the site checks compare across pages, from one page's desktop state. */
export interface PageFacts {
  title: string;
  titleHtml: string;
  /** Path and query of the page as loaded. */
  path: string;
  navs: NavFact[];
  controls: { selector: string; html: string; target: string; name: string }[];
}

interface Motion {
  audio: {
    selector: string;
    html: string;
    controls: boolean;
    playing: boolean;
    duration: number | null;
  }[];
  moving: { selector: string; html: string; what: string; controls: boolean }[];
}

interface TextBlocks {
  pageLang: string;
  pageText: string;
  blocks: { selector: string; html: string; lang: string; text: string }[];
}

export const CONTENT_RULES = [
  'autoplay-audio',
  'moving-content',
  'skip-link-target',
  'page-title-generic',
  'page-language-mismatch',
  'language-of-parts',
] as const;

export interface ContentOptions {
  inScope: (criterion: string) => boolean;
  /** Takes element screenshots for issues. */
  capture: (issues: PageIssue[]) => Promise<void>;
  carouselWaitMs?: number;
}

export interface ContentResult {
  issues: PageIssue[];
  applied: string[];
  facts?: PageFacts;
}

/** Runs the page checks on a loaded page (desktop) and gathers its facts. */
export async function contentChecks(page: Page, options: ContentOptions): Promise<ContentResult> {
  const { inScope } = options;
  const frame = page.mainFrame();
  const runs = (id: string): boolean => ownRule(id)?.criteria.some(inScope) ?? false;
  const issues: PageIssue[] = [];
  const applied: string[] = [];
  const add = (
    id: string,
    nodes: { selector: string; html: string; summary: string }[],
    outcome: 'fail' | 'needs-review' = 'needs-review',
  ): void => {
    if (!runs(id)) return;
    applied.push(id);
    if (nodes.length === 0) return;
    const i = ownIssue(id, outcome, nodes.slice(0, MAX_NODES));
    issues.push({ ...i, criteria: i.criteria.filter(inScope) });
  };

  const motion = await runInPage<Motion>(frame, MOTION, {
    waitMs: options.carouselWaitMs ?? CAROUSEL_WAIT_MS,
  }).catch(() => undefined);
  if (motion) {
    add(
      'autoplay-audio',
      motion.audio.map((a) => ({
        selector: a.selector,
        html: a.html,
        summary: `${a.playing ? 'This media started playing with sound on its own' : 'This media is set to play with sound on its own (autoplay); the browser blocked it during the scan, but browsers that allow it will play it'}${a.duration === null ? '' : `, and it lasts ${String(a.duration)} seconds${a.duration <= 3 ? ', in a loop' : ''}`}. ${a.controls ? 'It shows the browser controls; check that they can pause it or turn it down.' : 'It shows no browser controls: check that the page offers a way to pause it or turn it down.'}`,
      })),
    );
    add(
      'moving-content',
      motion.moving.map((m) => ({
        selector: m.selector,
        html: m.html,
        summary:
          m.what === 'carousel'
            ? `These slides changed on their own within ${String((options.carouselWaitMs ?? CAROUSEL_WAIT_MS) / 1000)} seconds. ${m.controls ? 'A pause or stop button was found; check that it works.' : 'No pause or stop button was found near them.'}`
            : `This ${m.what} moves on its own after the page loads${m.controls ? '; it shows controls, check that they can pause it' : ''}. Check that it stops within five seconds, or can be paused, stopped or hidden.`,
      })),
    );
  }

  const skip = await runInPage<{ selector: string; html: string; target: string; name: string }[]>(
    frame,
    SKIP_LINKS,
  ).catch(() => undefined);
  if (skip) {
    add(
      'skip-link-target',
      skip.map((s) => ({
        selector: s.selector,
        html: s.html,
        summary: `This link${s.name ? ` ("${s.name}")` : ''}, among the first on the page, points to ${s.target}, which does not exist on the page, so it skips nothing.`,
      })),
    );
  }

  const facts = await runInPage<PageFacts>(frame, PAGE_FACTS).catch(() => undefined);
  if (facts && runs('page-title-generic')) {
    const title = facts.title.trim();
    add(
      'page-title-generic',
      GENERIC_TITLES.has(title.toLowerCase())
        ? [
            {
              selector: 'title',
              html: facts.titleHtml,
              summary: `The page title "${title}" does not describe this page or its purpose.`,
            },
          ]
        : [],
    );
  }

  const text = await runInPage<TextBlocks>(frame, TEXT_BLOCKS).catch(() => undefined);
  if (text) {
    const declared = primaryLanguage(text.pageLang);
    const pageDetected = detectLanguage(text.pageText);
    add(
      'page-language-mismatch',
      declared !== '' &&
        pageDetected !== undefined &&
        LANGUAGE_NAMES[declared] &&
        pageDetected !== declared
        ? [
            {
              selector: 'html',
              html: `<html lang="${text.pageLang.replace(/"/g, '&quot;')}">`,
              summary: `The page says its language is ${text.pageLang} (${languageName(declared)}), but most of its main text looks like ${languageName(pageDetected)}.`,
            },
          ]
        : [],
    );
    const parts: { selector: string; html: string; summary: string }[] = [];
    for (const b of text.blocks) {
      const owner = primaryLanguage(b.lang);
      if (owner === '' || !LANGUAGE_NAMES[owner]) continue;
      const found = detectLanguage(b.text);
      if (found === undefined || found === owner) continue;
      // When the whole page is in another language than declared, that is reported once above.
      if (found === pageDetected && owner === declared) continue;
      parts.push({
        selector: b.selector,
        html: b.html,
        summary: `This passage looks like ${languageName(found)}, but the language that applies to it is ${b.lang} (${languageName(owner)}). If it is in ${languageName(found)}, mark it with lang="${found}".`,
      });
    }
    add('language-of-parts', parts);
  }

  await options.capture(issues);
  return { issues, applied, ...(facts ? { facts } : {}) };
}
