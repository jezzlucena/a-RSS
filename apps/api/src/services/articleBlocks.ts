import type { ArticleBlock, ArticleListItem, ArticleSpan } from '@a-rss/shared';

/**
 * Turns extracted article markup into the block model in `@a-rss/shared` (article.ts). This is
 * the only place publisher HTML is interpreted, and it is an allowlist: a handful of block
 * and inline elements keep their meaning, every other element contributes only its text, and
 * no attribute survives except a link's or image's URL after it has been resolved and
 * checked. Clients render the blocks as their own elements, so nothing here can become
 * markup on a reader's screen.
 */

export interface ArticleBlocksOptions {
  /** The article's own URL; relative links and images resolve against it. */
  baseUrl: string;
  /** The hero image the page already shows above the article, so it isn't repeated. */
  skipImageUrl?: string | null;
  /** The entry title, so a heading that merely repeats it is dropped. */
  title?: string | null;
}

interface Marks {
  bold?: true;
  italic?: true;
  code?: true;
  href?: string;
}

/** What the inline text being collected becomes when it is flushed. */
type Flow = { type: 'paragraph' } | { type: 'quote' } | { type: 'heading'; level: number };

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const MAX_CODE_CHARS = 20_000;
/** Smaller than this in either declared dimension is a tracking pixel or an icon, not an illustration. */
const MIN_IMAGE_SIDE = 40;

const SKIPPED = new Set([
  'script', 'style', 'noscript', 'template', 'svg', 'math', 'form', 'button', 'input', 'select',
  'textarea', 'iframe', 'video', 'audio', 'object', 'embed', 'canvas', 'figcaption',
]);
const BOLD = new Set(['b', 'strong']);
const ITALIC = new Set(['i', 'em', 'cite', 'dfn', 'var']);
const CODE = new Set(['code', 'kbd', 'samp', 'tt']);
/** Elements that end the current run of text and start a new one. Anything else is inline. */
const CONTAINERS = new Set([
  'p', 'div', 'section', 'article', 'main', 'header', 'footer', 'aside', 'address', 'details',
  'summary', 'dl', 'dt', 'dd', 'center', 'li', 'tr', 'td', 'th',
]);
const HEADING_LEVELS: Record<string, number> = { h1: 2, h2: 2, h3: 3, h4: 4, h5: 4, h6: 4 };

function resolveUrl(raw: string | null | undefined, baseUrl: string, protocols: readonly string[]): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw.trim(), baseUrl);
    return protocols.includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Two image URLs that differ only in their query (size or crop parameters) are the same picture. */
function imageKey(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return url;
  }
}

function sameMarks(a: ArticleSpan, b: ArticleSpan): boolean {
  return a.bold === b.bold && a.italic === b.italic && a.code === b.code && a.href === b.href;
}

/**
 * HTML whitespace rules, applied across span boundaries: runs collapse to one space, the text
 * neither starts nor ends with one, and neighbours with the same formatting merge.
 */
function normalizeSpans(spans: readonly ArticleSpan[]): ArticleSpan[] {
  const out: ArticleSpan[] = [];
  for (const span of spans) {
    let text = span.text.replace(/\s+/g, ' ');
    const previous = out[out.length - 1];
    if ((!previous || previous.text.endsWith(' ')) && text.startsWith(' ')) text = text.slice(1);
    if (!text) continue;
    if (previous && sameMarks(previous, span)) previous.text += text;
    else out.push({ ...span, text });
  }
  while (out.length > 0) {
    const last = out[out.length - 1];
    last.text = last.text.replace(/ +$/, '');
    if (last.text) break;
    out.pop();
  }
  return out;
}

function plainText(spans: readonly ArticleSpan[]): string {
  return spans.map((span) => span.text).join('');
}

export function buildArticleBlocks(root: Node, options: ArticleBlocksOptions): ArticleBlock[] {
  const { baseUrl } = options;
  const blocks: ArticleBlock[] = [];
  const seenImages = new Set<string>(options.skipImageUrl ? [imageKey(options.skipImageUrl)] : []);
  const title = options.title?.replace(/\s+/g, ' ').trim().toLowerCase() || null;
  let pending: ArticleSpan[] = [];

  const flush = (flow: Flow): void => {
    const spans = normalizeSpans(pending);
    pending = [];
    if (spans.length === 0) return;
    if (flow.type === 'heading') {
      if (title && plainText(spans).toLowerCase() === title) return;
      blocks.push({ type: 'heading', level: flow.level, spans });
    } else {
      blocks.push({ type: flow.type, spans });
    }
  };

  const marksFor = (el: Element, tag: string, marks: Marks): Marks => {
    if (BOLD.has(tag)) return { ...marks, bold: true };
    if (ITALIC.has(tag)) return { ...marks, italic: true };
    if (CODE.has(tag)) return { ...marks, code: true };
    if (tag === 'a') {
      const href = resolveUrl(el.getAttribute('href'), baseUrl, ['http:', 'https:', 'mailto:']);
      return href ? { ...marks, href } : marks;
    }
    return marks;
  };

  const imageUrl = (img: Element): string | null => {
    const srcset = img.getAttribute('srcset') ?? img.getAttribute('data-srcset');
    const candidates = [img.getAttribute('src'), img.getAttribute('data-src'), srcset?.trim().split(/\s+/)[0]];
    for (const candidate of candidates) {
      if (!candidate || candidate.startsWith('data:')) continue;
      const url = resolveUrl(candidate, baseUrl, ['http:', 'https:']);
      if (url) return url;
    }
    return null;
  };

  const pushImage = (img: Element, caption: string | null): void => {
    const declared = [img.getAttribute('width'), img.getAttribute('height')].map((value) => Number.parseInt(value ?? '', 10));
    if (declared.some((side) => Number.isFinite(side) && side < MIN_IMAGE_SIDE)) return;
    const url = imageUrl(img);
    if (!url || seenImages.has(imageKey(url))) return;
    seenImages.add(imageKey(url));
    blocks.push({ type: 'image', url, alt: img.getAttribute('alt')?.replace(/\s+/g, ' ').trim() || null, caption });
  };

  /** Text of a list item or table cell: formatting is kept, block structure and images are not. */
  const collectInline = (node: Node, marks: Marks, into: ArticleSpan[], nestedLists: Element[] | null): void => {
    if (node.nodeType === TEXT_NODE) {
      if (node.nodeValue) into.push({ text: node.nodeValue, ...marks });
      return;
    }
    if (node.nodeType !== ELEMENT_NODE) return;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (SKIPPED.has(tag) || tag === 'img' || tag === 'picture' || el.hasAttribute('hidden')) return;
    if (tag === 'br') {
      into.push({ text: ' ', ...marks });
      return;
    }
    if ((tag === 'ul' || tag === 'ol') && nestedLists) {
      nestedLists.push(el);
      return;
    }
    const breaks = CONTAINERS.has(tag) || tag in HEADING_LEVELS || tag === 'blockquote';
    if (breaks) into.push({ text: ' ', ...marks });
    const inner = marksFor(el, tag, marks);
    for (const child of Array.from(el.childNodes)) collectInline(child, inner, into, nestedLists);
    if (breaks) into.push({ text: ' ', ...marks });
  };

  const collectList = (list: Element, depth: number, marks: Marks, items: ArticleListItem[]): void => {
    for (const child of Array.from(list.children)) {
      const tag = child.tagName.toLowerCase();
      if (tag === 'ul' || tag === 'ol') {
        collectList(child, depth + 1, marks, items);
        continue;
      }
      if (tag !== 'li') continue;
      const spans: ArticleSpan[] = [];
      const nested: Element[] = [];
      collectInline(child, marks, spans, nested);
      const clean = normalizeSpans(spans);
      if (clean.length > 0) items.push({ spans: clean, depth });
      for (const sub of nested) collectList(sub, depth + 1, marks, items);
    }
  };

  const walk = (node: Node, marks: Marks, flow: Flow): void => {
    if (node.nodeType === TEXT_NODE) {
      if (node.nodeValue) pending.push({ text: node.nodeValue, ...marks });
      return;
    }
    if (node.nodeType !== ELEMENT_NODE) {
      // A fragment or document root has no meaning of its own; comments have no children.
      for (const child of Array.from(node.childNodes)) walk(child, marks, flow);
      return;
    }
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (SKIPPED.has(tag) || el.hasAttribute('hidden')) return;
    const walkChildren = (innerMarks: Marks, innerFlow: Flow): void => {
      for (const child of Array.from(el.childNodes)) walk(child, innerMarks, innerFlow);
    };

    if (tag === 'br') {
      // Feeds often separate paragraphs with line breaks instead of <p>, so a break ends the block.
      flush(flow);
    } else if (tag === 'hr') {
      flush(flow);
      blocks.push({ type: 'rule' });
    } else if (tag === 'img') {
      flush(flow);
      pushImage(el, null);
    } else if (tag === 'figure') {
      flush(flow);
      const images = Array.from(el.querySelectorAll('img')).filter((img) => !img.closest('noscript'));
      if (images.length === 0) {
        walkChildren(marks, flow);
        flush(flow);
        return;
      }
      const caption = el.querySelector('figcaption')?.textContent?.replace(/\s+/g, ' ').trim() || null;
      images.forEach((img, index) => pushImage(img, index === images.length - 1 ? caption : null));
    } else if (tag in HEADING_LEVELS) {
      flush(flow);
      const heading: Flow = { type: 'heading', level: HEADING_LEVELS[tag] };
      walkChildren(marks, heading);
      flush(heading);
    } else if (tag === 'blockquote') {
      flush(flow);
      const quote: Flow = { type: 'quote' };
      walkChildren(marks, quote);
      flush(quote);
    } else if (tag === 'ul' || tag === 'ol') {
      flush(flow);
      const items: ArticleListItem[] = [];
      collectList(el, 0, marks, items);
      if (items.length > 0) blocks.push({ type: 'list', ordered: tag === 'ol', items });
    } else if (tag === 'pre') {
      flush(flow);
      const text = (el.textContent ?? '').replace(/^\s*\n/, '').replace(/\s+$/, '').slice(0, MAX_CODE_CHARS);
      if (text) blocks.push({ type: 'code', text });
    } else if (tag === 'table') {
      // No table block: each row becomes a line of its cells, which keeps the words readable.
      flush(flow);
      for (const row of Array.from(el.querySelectorAll('tr'))) {
        if (row.closest('table') !== el) continue;
        const cells = Array.from(row.children).filter((cell) => /^t[dh]$/i.test(cell.tagName));
        cells.forEach((cell, index) => {
          if (index > 0) pending.push({ text: ' · ' });
          collectInline(cell, marks, pending, null);
        });
        flush(flow);
      }
    } else if (CONTAINERS.has(tag)) {
      flush(flow);
      walkChildren(marks, flow);
      flush(flow);
    } else {
      walkChildren(marksFor(el, tag, marks), flow);
    }
  };

  const paragraph: Flow = { type: 'paragraph' };
  walk(root, {}, paragraph);
  flush(paragraph);
  return blocks;
}
