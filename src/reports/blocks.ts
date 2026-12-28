import { esc, fileHref, link } from './html.js';
import { mdCode, mdCodeBlock, mdLink, mdText } from './markdown.js';

/**
 * A small document model for reports that are written in both HTML and
 * Markdown, so the two always say the same thing. Text is plain text and is
 * escaped by each renderer.
 */

export type Span =
  | string
  | { link: string; href: string }
  | { code: string }
  | { strong: string }
  | { file: string; path: string }
  /** A target for links within the report; nothing is shown. */
  | { anchor: string };

export type Inline = Span[];

export type Block =
  | { h: 2 | 3 | 4; text: string; id: string }
  | { p: Inline }
  | { notice: Inline[] }
  | { facts: [string, Inline][] }
  | { list: Inline[]; ordered?: boolean }
  | { table: { id: string; caption: string; head: string[]; rows: Inline[][] } }
  | { pre: string }
  | { figure: { path: string; alt: string; caption: string } }
  | { nav: { text: string; id: string }[] };

function spanHtml(span: Span): string {
  if (typeof span === 'string') return esc(span);
  if ('link' in span) {
    return span.href.startsWith('#')
      ? `<a href="${esc(span.href)}">${esc(span.link)}</a>`
      : link(span.link, span.href);
  }
  if ('code' in span) return `<code>${esc(span.code)}</code>`;
  if ('strong' in span) return `<strong>${esc(span.strong)}</strong>`;
  if ('anchor' in span) return `<span id="${esc(span.anchor)}"></span>`;
  return `<a href="${fileHref(span.path)}">${esc(span.file)}</a>`;
}

export function inlineHtml(inline: Inline): string {
  return inline.map(spanHtml).join('');
}

function spanMd(span: Span): string {
  if (typeof span === 'string') return mdText(span);
  // Links within the report become plain text: heading anchors differ
  // between Markdown viewers.
  if ('link' in span)
    return span.href.startsWith('#') ? mdText(span.link) : mdLink(span.link, span.href);
  if ('code' in span) return mdCode(span.code);
  if ('strong' in span) return `**${mdText(span.strong)}**`;
  if ('anchor' in span) return '';
  return `[${mdText(span.file)}](<${span.path.replace(/[<>\s]/g, (c) => encodeURIComponent(c))}>)`;
}

/** Spans joined on one line; spaces at the joins are kept. */
export function inlineMd(inline: Inline): string {
  return inline
    .map((span) => {
      const text = spanMd(span);
      if (typeof span !== 'string') return text;
      if (span.trim() === '') return ' ';
      const start = /^\s/.test(span) ? ' ' : '';
      const end = /\s$/.test(span) ? ' ' : '';
      return `${start}${text}${end}`;
    })
    .join('');
}

export function blocksHtml(blocks: Block[]): string {
  return blocks
    .map((b) => {
      if ('h' in b) return `<h${String(b.h)} id="${esc(b.id)}">${esc(b.text)}</h${String(b.h)}>`;
      if ('p' in b) return `<p>${inlineHtml(b.p)}</p>`;
      if ('notice' in b)
        return `<div class="notice">${b.notice.map((p) => `<p>${inlineHtml(p)}</p>`).join('')}</div>`;
      if ('facts' in b)
        return `<dl class="facts">${b.facts
          .map(([term, value]) => `<dt>${esc(term)}</dt><dd>${inlineHtml(value)}</dd>`)
          .join('')}</dl>`;
      if ('list' in b) {
        const tag = b.ordered ? 'ol' : 'ul';
        return `<${tag}>${b.list.map((item) => `<li>${inlineHtml(item)}</li>`).join('')}</${tag}>`;
      }
      if ('table' in b) {
        const t = b.table;
        // A scrollable region must be focusable for keyboard users, and named.
        return `<div class="table-scroll" role="region" aria-labelledby="${esc(t.id)}" tabindex="0"><table>
<caption id="${esc(t.id)}">${esc(t.caption)}</caption>
<thead><tr>${t.head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
<tbody>
${t.rows.map((r) => `<tr>${r.map((cell, i) => (i === 0 ? `<th scope="row">${inlineHtml(cell)}</th>` : `<td>${inlineHtml(cell)}</td>`)).join('')}</tr>`).join('\n')}
</tbody></table></div>`;
      }
      if ('pre' in b) return `<pre><code>${esc(b.pre)}</code></pre>`;
      if ('figure' in b) {
        const href = fileHref(b.figure.path);
        return `<figure><img src="${href}" alt="${esc(b.figure.alt)}" loading="lazy"><figcaption>${esc(b.figure.caption)} <a href="${href}">Open the image</a></figcaption></figure>`;
      }
      return `<nav class="toc" aria-label="Contents">
<h2 id="contents">Contents</h2>
<ul>
${b.nav.map((n) => `<li><a href="#${esc(n.id)}">${esc(n.text)}</a></li>`).join('\n')}
</ul>
</nav>`;
    })
    .join('\n');
}

/**
 * A paragraph that starts like a heading, list item or quote is escaped, so
 * the auditor's text shows as written, as it does in HTML.
 */
function lineStart(text: string): string {
  return text.replace(/^(\d+)([.)])/, '$1\\$2').replace(/^([#>+=-])/, '\\$1');
}

/** A table cell in Markdown: one line, with pipes escaped. */
function cellMd(inline: Inline): string {
  return inlineMd(inline).replace(/\n/g, ' ');
}

export function blocksMd(blocks: Block[]): string {
  const out: string[] = [];
  for (const b of blocks) {
    if ('h' in b) out.push(`${'#'.repeat(b.h)} ${mdText(b.text)}`, '');
    else if ('p' in b) out.push(lineStart(inlineMd(b.p)), '');
    else if ('notice' in b) {
      out.push(b.notice.map((p) => `> ${inlineMd(p)}`).join('\n>\n'), '');
    } else if ('facts' in b) {
      out.push(...b.facts.map(([term, value]) => `- ${mdText(term)}: ${inlineMd(value)}`), '');
    } else if ('list' in b) {
      out.push(
        ...b.list.map((item, i) => `${b.ordered ? `${String(i + 1)}.` : '-'} ${inlineMd(item)}`),
        '',
      );
    } else if ('table' in b) {
      const t = b.table;
      out.push(
        `${mdText(t.caption)}:`,
        '',
        `| ${t.head.map(mdText).join(' | ')} |`,
        `| ${t.head.map(() => '---').join(' | ')} |`,
        ...t.rows.map((r) => `| ${r.map(cellMd).join(' | ')} |`),
        '',
      );
    } else if ('pre' in b) out.push(mdCodeBlock(b.pre), '');
    else if ('figure' in b) {
      const path = b.figure.path.replace(/[<>\s]/g, (c) => encodeURIComponent(c));
      out.push(`![${mdText(b.figure.alt)}](<${path}>)`, '', mdText(b.figure.caption), '');
    }
    // The contents list is left out of Markdown: viewers make their own.
  }
  return out.join('\n');
}
