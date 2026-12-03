import type { RequestHandler } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Entry } from '../models/entry.js';
import { Source } from '../models/source.js';
import { ReadReceipt } from '../models/readReceipt.js';
import { User } from '../models/user.js';
import { getUserId } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { processEntryNow } from '../services/agendaService.js';
import { extractArticle } from '../services/articleExtractor.js';
import { summarize, resolveProvider, SummarizeError } from '../services/llm/index.js';
import { serializeEntry } from '../services/serializers.js';
import { decodeCursorParts, encodeCursor } from '../services/feedQuery.js';
import { clientSummaryRequest, type ApiErrorBody, type ArticleBlock, type EntryDetail, type EntrySummary, type FailedEntry, type FailuresResponse, type SummarizeResponse, type SummarizeStreamEvent } from '@a-rss/shared';

// When marking from a detail page (no specific feed context), use the broadest one.
// Other contexts still rely on the bulk mark-read flow.
const DETAIL_FEED_CONTEXT = 'all';
const setReadRequest = z.object({ read: z.boolean() });

/** Failed, not-dismissed entries, newest failure first, keyset-paged on (updatedAt, _id). */
export const listFailures: RequestHandler = async (req, res) => {
  const userId = getUserId(req);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const filter: Record<string, unknown> = { userId, processingState: 'failed', dismissedAt: null };
  if (typeof req.query.cursor === 'string' && req.query.cursor) {
    const { publishedAt: updatedAt, id } = decodeCursorParts(req.query.cursor);
    filter.$or = [{ updatedAt: { $lt: updatedAt } }, { updatedAt, _id: { $lt: id } }];
  }

  const page = await Entry.find(filter)
    .sort({ updatedAt: -1, _id: -1 })
    .limit(limit + 1);
  const hasMore = page.length > limit;
  const docs = hasMore ? page.slice(0, limit) : page;
  const last = docs[docs.length - 1];
  const nextCursor = hasMore && last ? encodeCursor({ publishedAt: last.updatedAt, id: last._id }) : null;

  const sourceIds = [...new Set(docs.map((d) => String(d.sourceId)))];
  const sources = await Source.find({ _id: { $in: sourceIds } }).select('title');
  const sourceTitles = new Map(sources.map((s) => [s.id, s.title]));

  const items: FailedEntry[] = docs.map((d) => ({
    id: d.id,
    sourceId: String(d.sourceId),
    sourceTitle: sourceTitles.get(String(d.sourceId)) ?? 'Unknown',
    url: d.url,
    title: d.title,
    publishedAt: d.publishedAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
    error: d.error ?? null,
  }));
  const response: FailuresResponse = { items, nextCursor };
  res.json(response);
};

/**
 * Hides a failed article for good: it leaves the feed, the unread counts and diagnostics. The
 * document stays (with `dismissedAt`) so the next poll's `$setOnInsert` upsert can't bring it back.
 */
export const dismissEntry: RequestHandler = async (req, res) => {
  const userId = getUserId(req);
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'not_found');
  const entry = await Entry.findOne({ _id: id, userId });
  if (!entry) throw new HttpError(404, 'not_found');
  entry.dismissedAt = new Date();
  await entry.save();
  res.status(204).end();
};

export const getEntry: RequestHandler = async (req, res) => {
  const userId = getUserId(req);
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'not_found');
  const entry = await Entry.findOne({ _id: id, userId });
  if (!entry) throw new HttpError(404, 'not_found');

  const [source, anyReceipt] = await Promise.all([
    Source.findById(entry.sourceId).select('title categoryId'),
    ReadReceipt.findOne({ userId, entryId: entry._id }).select('_id'),
  ]);

  let articleText: string | null = null;
  let articleBlocks: ArticleBlock[] | null = null;
  let byline: string | null = null;
  if (entry.rawHtml) {
    try {
      const article = extractArticle(entry.rawHtml, entry.url, { withBlocks: true, title: entry.title });
      articleText = article.textContent || null;
      // Clients fall back to the plain text when there are no blocks, so empty means null.
      articleBlocks = articleText && article.blocks && article.blocks.length > 0 ? article.blocks : null;
      byline = article.byline;
    } catch {
      // leave all three null on failure
    }
  }

  const base = serializeEntry(entry, {
    sourceTitle: source?.title ?? 'Unknown',
    categoryId: source?.categoryId ? String(source.categoryId) : null,
    isRead: !!anyReceipt,
  });
  const response: EntryDetail = { ...base, articleText, articleBlocks, byline };
  res.json(response);
};

export const retryEntry: RequestHandler = async (req, res) => {
  const userId = getUserId(req);
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'not_found');
  const entry = await Entry.findOne({ _id: id, userId });
  if (!entry) throw new HttpError(404, 'not_found');

  entry.processingState = 'pending';
  entry.error = null;
  await entry.save();
  await processEntryNow(entry.id);
  res.status(202).json({ enqueued: true });
};

function toSummaryDto(summary: { intro?: string | null; bullets: string[]; model: string; generatedAt: Date }): EntrySummary {
  return {
    intro: summary.intro ?? null,
    bullets: summary.bullets as [string, string, string],
    model: summary.model,
    generatedAt: summary.generatedAt.toISOString(),
  };
}

/**
 * Summarizes on demand. A client that sends `Accept: text/event-stream` gets the model's text
 * as it is generated (see `summarizeStreamEvent` in shared); everyone else gets the finished
 * JSON. Every precondition (ownership, fetch state, body length, provider configuration) is
 * checked before any headers go out, so those failures are ordinary HTTP errors in both modes
 * and only generation-time failures travel as an `error` event.
 */
export const summarizeEntry: RequestHandler = async (req, res) => {
  const userId = getUserId(req);
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'not_found');
  const entry = await Entry.findOne({ _id: id, userId });
  if (!entry) throw new HttpError(404, 'not_found');
  const wantsStream = req.accepts(['json', 'text/event-stream']) === 'text/event-stream';

  // Already summarized — return the cached one without calling any model.
  if (entry.summary) {
    const cached: SummarizeResponse = { summary: toSummaryDto(entry.summary), processingState: entry.processingState };
    if (wantsStream) sendStreamEvents(res, [{ event: 'summary', data: cached }]);
    else res.json(cached);
    return;
  }

  if (entry.processingState === 'pending') {
    throw new HttpError(409, 'not_ready', "Article hasn't been fetched yet — try again shortly", true);
  }
  if (entry.processingState === 'failed') {
    throw new HttpError(
      409,
      'fetch_failed',
      'The article could not be fetched — use Retry on the article to re-fetch it first',
      false,
    );
  }
  if (!entry.rawHtml) {
    throw new HttpError(409, 'no_article_body', 'No article body available to summarize', false);
  }

  const article = extractArticle(entry.rawHtml, entry.url);
  if (!article.textContent || article.textContent.length < 200) {
    throw new HttpError(
      422,
      'article_too_short',
      'Extracted article body is too short to summarize',
      false,
    );
  }

  const user = await User.findById(userId).select('llm');
  if (!user) throw new HttpError(404, 'user_not_found');
  // Resolved outside the summarize try/catch so a missing configuration is a 412, not a 422.
  let provider;
  try {
    provider = resolveProvider(user);
  } catch (err) {
    if (err instanceof SummarizeError) throw new HttpError(412, err.code, err.message, false);
    throw err;
  }

  const input = {
    title: entry.title,
    byline: article.byline,
    publishedAt: entry.publishedAt,
    articleText: article.textContent,
    provider,
  };
  const store = async (result: Awaited<ReturnType<typeof summarize>>): Promise<SummarizeResponse> => {
    entry.summary = {
      intro: result.intro,
      bullets: result.bullets,
      model: result.model,
      generatedAt: new Date(),
    };
    entry.processingState = 'summarized';
    entry.error = null;
    await entry.save();
    return { summary: toSummaryDto(entry.summary), processingState: 'summarized' };
  };

  // A streamed failure travels as an event under a 200, so without this line the log would
  // show a successful request and nothing else. Both modes log it, with the vendor's own words.
  const logFailure = (err: SummarizeError): void => {
    req.log.warn(
      {
        entryId: id,
        provider: provider.id,
        model: provider.model,
        code: err.code,
        retryable: err.retryable,
        cause: err.cause instanceof Error ? err.cause.message : undefined,
      },
      'summarize failed',
    );
  };

  if (!wantsStream) {
    let result;
    try {
      result = await summarize(input);
    } catch (err) {
      if (err instanceof SummarizeError) {
        logFailure(err);
        // 503 for transient upstream trouble, 422 when the request itself can't succeed.
        throw new HttpError(err.retryable ? 503 : 422, err.code, err.message, err.retryable);
      }
      throw err;
    }
    res.json(await store(result));
    return;
  }

  // From here on the status is committed, so failures become events. The upstream call is
  // not cancelled if the reader goes away: the summary still gets stored for the next visit.
  openStream(res);
  try {
    const result = await summarize(input, {
      onDelta: (text) => writeStreamEvent(res, { event: 'delta', data: { text } }),
      onReset: () => writeStreamEvent(res, { event: 'reset', data: {} }),
    });
    writeStreamEvent(res, { event: 'summary', data: await store(result) });
  } catch (err) {
    let body: ApiErrorBody;
    if (err instanceof SummarizeError) {
      logFailure(err);
      body = { error: err.code, message: err.message, retryable: err.retryable };
    } else {
      req.log.error({ err, entryId: id }, 'summarize stream failed');
      body = { error: 'internal_error', message: 'Something went wrong summarizing this article. Try again.', retryable: true };
    }
    writeStreamEvent(res, { event: 'error', data: body });
  } finally {
    res.end();
  }
};

function openStream(res: Parameters<RequestHandler>[1]): void {
  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    // Tells nginx-style proxies not to buffer, which would defeat the point.
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
}

function writeStreamEvent(res: Parameters<RequestHandler>[1], event: SummarizeStreamEvent): void {
  res.write(`event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`);
}

function sendStreamEvents(res: Parameters<RequestHandler>[1], events: SummarizeStreamEvent[]): void {
  openStream(res);
  for (const event of events) writeStreamEvent(res, event);
  res.end();
}

/**
 * A summary produced by a client — the iOS app summarizing on-device with Apple Foundation
 * Models — stored so every client sees it. Idempotent: an entry that already has a summary
 * keeps it (the "once set, never re-requested" rule applies to client summaries too).
 */
export const putEntrySummary: RequestHandler = async (req, res) => {
  const userId = getUserId(req);
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'not_found');
  const body = clientSummaryRequest.parse(req.body);
  const entry = await Entry.findOne({ _id: id, userId });
  if (!entry) throw new HttpError(404, 'not_found');

  if (entry.summary) {
    res.json({ summary: toSummaryDto(entry.summary), processingState: entry.processingState });
    return;
  }
  if (entry.processingState === 'pending') {
    throw new HttpError(409, 'not_ready', "Article hasn't been fetched yet — try again shortly", true);
  }
  if (entry.processingState === 'failed') {
    throw new HttpError(409, 'fetch_failed', 'The article could not be fetched — retry the fetch first', false);
  }

  entry.summary = {
    intro: body.intro ?? null,
    bullets: body.bullets,
    model: body.model,
    generatedAt: new Date(),
  };
  entry.processingState = 'summarized';
  entry.error = null;
  await entry.save();

  res.json({ summary: toSummaryDto(entry.summary), processingState: 'summarized' });
};

export const setEntryRead: RequestHandler = async (req, res) => {
  const userId = getUserId(req);
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'not_found');
  const entry = await Entry.findOne({ _id: id, userId }).select('_id');
  if (!entry) throw new HttpError(404, 'not_found');

  const { read } = setReadRequest.parse(req.body);
  if (read) {
    await ReadReceipt.updateOne(
      { userId, entryId: entry._id, feedContext: DETAIL_FEED_CONTEXT },
      {
        $setOnInsert: {
          userId,
          entryId: entry._id,
          feedContext: DETAIL_FEED_CONTEXT,
          readAt: new Date(),
        },
      },
      { upsert: true },
    );
  } else {
    // Unmark across all feed contexts so the entry reads as truly unread again.
    await ReadReceipt.deleteMany({ userId, entryId: entry._id });
  }
  res.json({ isRead: read });
};
