import { z } from 'zod';
import { objectIdSchema, isoDateString } from './common.js';
import { articleBlock } from './article.js';

export const entrySummary = z.object({
  intro: z.string().nullable(),
  bullets: z.tuple([z.string(), z.string(), z.string()]),
  model: z.string(),
  generatedAt: isoDateString,
});
export type EntrySummary = z.infer<typeof entrySummary>;

export const entryImage = z.object({
  url: z.string().url(),
  source: z.enum(['og', 'inline', 'placeholder']),
});
export type EntryImage = z.infer<typeof entryImage>;

export const processingState = z.enum(['pending', 'fetched', 'summarized', 'failed']);
export type ProcessingState = z.infer<typeof processingState>;

export const entry = z.object({
  id: objectIdSchema,
  sourceId: objectIdSchema,
  sourceTitle: z.string(),
  categoryId: objectIdSchema.nullable(),
  url: z.string().url(),
  title: z.string(),
  publishedAt: isoDateString,
  description: z.string().nullable(),
  summary: entrySummary.nullable(),
  image: entryImage.nullable(),
  processingState: processingState,
  isRead: z.boolean(),
  error: z.string().nullable(),
});
export type Entry = z.infer<typeof entry>;

/** One row of GET /entries/failures (a `failed` entry that hasn't been dismissed). */
export const failedEntry = z.object({
  id: objectIdSchema,
  sourceId: objectIdSchema,
  sourceTitle: z.string(),
  url: z.string(),
  title: z.string(),
  publishedAt: isoDateString,
  updatedAt: isoDateString,
  error: z.string().nullable(),
});
export type FailedEntry = z.infer<typeof failedEntry>;

/** Paged newest-first by `updatedAt`; pass `nextCursor` back verbatim. */
export const failuresResponse = z.object({
  items: z.array(failedEntry),
  nextCursor: z.string().nullable(),
});
export type FailuresResponse = z.infer<typeof failuresResponse>;

/**
 * `articleText` is the article as plain text (what the summarizer and read-aloud use);
 * `articleBlocks` is the same extraction with its formatting kept, for display. Both are null
 * when nothing could be extracted; blocks alone are null or empty when only text survived.
 */
export const entryDetail = entry.extend({
  articleText: z.string().nullable(),
  articleBlocks: z.array(articleBlock).nullable(),
  byline: z.string().nullable(),
});
export type EntryDetail = z.infer<typeof entryDetail>;

/** `POST /entries/:id/summarize` as JSON: the stored summary and the entry's new state. */
export const summarizeResponse = z.object({
  summary: entrySummary,
  processingState,
});
export type SummarizeResponse = z.infer<typeof summarizeResponse>;

/**
 * The same route with `Accept: text/event-stream` answers with server-sent events. Each
 * event's `data` is one of these, keyed by the SSE `event` name. `delta` carries model text in
 * order; the text is four lines (intro, then three bullets) and may end mid-line. `reset` means
 * the attempt was abandoned and a retry starts from nothing. The stream ends after `summary`
 * or `error`; `error` carries the usual API error body since the HTTP status is already 200.
 */
export const summarizeStreamEvent = z.discriminatedUnion('event', [
  z.object({ event: z.literal('delta'), data: z.object({ text: z.string() }) }),
  z.object({ event: z.literal('reset'), data: z.object({}) }),
  z.object({ event: z.literal('summary'), data: summarizeResponse }),
  z.object({
    event: z.literal('error'),
    data: z.object({ error: z.string(), message: z.string(), retryable: z.boolean() }),
  }),
]);
export type SummarizeStreamEvent = z.infer<typeof summarizeStreamEvent>;
