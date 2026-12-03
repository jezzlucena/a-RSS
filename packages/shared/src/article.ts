import { z } from 'zod';

/**
 * The article body as structure instead of markup. The API turns the extracted article HTML
 * into these blocks (`services/articleBlocks.ts`) so no client ever has to parse or trust
 * HTML: the web renders them as React elements, iOS as native text. Anything the converter
 * doesn't recognise is flattened to plain text rather than passed through.
 */

/** A run of text with its formatting. `href` is always an absolute http(s) or mailto URL. */
export const articleSpan = z.object({
  text: z.string(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  code: z.boolean().optional(),
  href: z.string().optional(),
});
export type ArticleSpan = z.infer<typeof articleSpan>;

/** `depth` is 0 for a top-level item; nested lists are flattened into deeper items. */
export const articleListItem = z.object({
  spans: z.array(articleSpan),
  depth: z.number().int().min(0),
});
export type ArticleListItem = z.infer<typeof articleListItem>;

export const articleBlock = z.discriminatedUnion('type', [
  z.object({ type: z.literal('paragraph'), spans: z.array(articleSpan) }),
  /** Levels are relative to the page, which already shows the title: 2 is a section heading. */
  z.object({ type: z.literal('heading'), level: z.number().int().min(2).max(4), spans: z.array(articleSpan) }),
  z.object({ type: z.literal('quote'), spans: z.array(articleSpan) }),
  z.object({ type: z.literal('list'), ordered: z.boolean(), items: z.array(articleListItem) }),
  /** `url` is an absolute http(s) URL at the publisher; it is not cached by the API. */
  z.object({ type: z.literal('image'), url: z.string(), alt: z.string().nullable(), caption: z.string().nullable() }),
  /** Preformatted text: whitespace and line breaks are significant. */
  z.object({ type: z.literal('code'), text: z.string() }),
  z.object({ type: z.literal('rule') }),
]);
export type ArticleBlock = z.infer<typeof articleBlock>;
