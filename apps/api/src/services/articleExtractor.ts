import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import type { ArticleBlock } from '@a-rss/shared';
import { buildArticleBlocks } from './articleBlocks.js';

export interface ExtractedArticle {
  title: string;
  textContent: string;
  /** The same extraction with its formatting kept; null unless `withBlocks` was asked for. */
  blocks: ArticleBlock[] | null;
  excerpt: string;
  byline: string | null;
  length: number;
  imageUrl: string | null;
}

function absoluteUrl(maybeRelative: string, baseUrl: string): string | null {
  try {
    return new URL(maybeRelative, baseUrl).toString();
  } catch {
    return null;
  }
}

// Readability's textContent commonly includes lines that are empty or whitespace-only
// (blank paragraph separators, leftover indentation from the source markup) — drop them
// so downstream readers (the article view, the summarizer prompt) see only real content.
function stripBlankLines(text: string): string {
  return text
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .join('\n');
}

function pickImage(doc: Document, baseUrl: string): string | null {
  const ogImage = doc.querySelector('meta[property="og:image"]')?.getAttribute('content');
  if (ogImage) return absoluteUrl(ogImage, baseUrl);
  const twitterImage = doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content');
  if (twitterImage) return absoluteUrl(twitterImage, baseUrl);
  const firstFigureImg = doc.querySelector('article img, figure img');
  const src = firstFigureImg?.getAttribute('src');
  if (src) return absoluteUrl(src, baseUrl);
  return null;
}

export interface ExtractOptions {
  /** Also build the display blocks. Only the article page needs them, so it's opt-in. */
  withBlocks?: boolean;
  /** The entry's title, so a heading in the body that repeats it is left out of the blocks. */
  title?: string | null;
}

export function extractArticle(html: string, baseUrl: string, options: ExtractOptions = {}): ExtractedArticle {
  const dom = new JSDOM(html, { url: baseUrl });
  const doc = dom.window.document;
  const imageUrl = pickImage(doc, baseUrl);

  // The identity serializer hands back the article's root element instead of an HTML string,
  // so the blocks are built from the very nodes the plain text came from, with no re-parse.
  const reader = new Readability<Node>(doc, { serializer: (node) => node });
  const parsed = reader.parse();
  if (!parsed) {
    return { title: '', textContent: '', blocks: null, excerpt: '', byline: null, length: 0, imageUrl };
  }
  return {
    title: parsed.title ?? '',
    textContent: stripBlankLines(parsed.textContent?.trim() ?? ''),
    blocks: options.withBlocks
      ? buildArticleBlocks(parsed.content, { baseUrl, skipImageUrl: imageUrl, title: options.title })
      : null,
    excerpt: parsed.excerpt ?? '',
    byline: parsed.byline ?? null,
    length: parsed.length ?? (parsed.textContent?.trim().length ?? 0),
    imageUrl,
  };
}
