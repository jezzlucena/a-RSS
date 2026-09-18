import type { RequestHandler } from 'express';
import mongoose from 'mongoose';
import {
  briefingBucket, briefingPageQuery, briefingReadRequest, updateBriefingSettingsRequest,
  type Briefing as BriefingDto, type BriefingStatus,
} from '@a-rss/shared';
import { Briefing, type BriefingDoc } from '../models/briefing.js';
import { BriefingRun } from '../models/briefingRun.js';
import { Entry } from '../models/entry.js';
import { Source } from '../models/source.js';
import { User } from '../models/user.js';
import { getUserId } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { buildBriefingSettings, issueFor } from '../services/briefings/settings.js';
import { enqueueBriefings, enqueueIfEligible, nextBriefingRunAt } from '../services/briefings/scheduler.js';
import { expireInterruptedRuns } from '../services/briefings/runs.js';

export function serializeBriefing(doc: BriefingDoc): BriefingDto {
  return {
    id: doc.id, subject: doc.subject, title: doc.title, paragraph: doc.paragraph,
    bullets: doc.bullets.map((b) => ({ text: b.text, entryId: b.entryId })) as BriefingDto['bullets'],
    articles: doc.articles.map((a) => ({ entryId: a.entryId, sourceId: a.sourceId, sourceTitle: a.sourceTitle, title: a.title, url: a.url })),
    provider: doc.provider, model: doc.model, generatedAt: doc.generatedAt.toISOString(), isRead: doc.readAt !== null,
  };
}
export function encodeBriefingCursor(date: Date, id: string): string {
  return Buffer.from(`${date.toISOString()}|${id}`).toString('base64url');
}
export function briefingCursorFilter(cursor: string | undefined, field: string): Record<string, unknown> {
  if (!cursor) return {};
  const [date, id, extra] = Buffer.from(cursor, 'base64url').toString().split('|');
  if (extra || !date || Number.isNaN(Date.parse(date)) || !mongoose.isValidObjectId(id)) throw new HttpError(400, 'invalid_cursor', 'Invalid pagination cursor.');
  return { $or: [{ [field]: { $lt: new Date(date) } }, { [field]: new Date(date), _id: { $lt: new mongoose.Types.ObjectId(id) } }] };
}

export const listBriefings: RequestHandler = async (req, res) => {
  const userId = getUserId(req);
  const { limit, cursor, unread } = briefingPageQuery.parse(req.query);
  const docs = await Briefing.find({ userId, ...(unread ? { readAt: null } : {}), ...briefingCursorFilter(cursor, 'generatedAt') })
    .sort({ generatedAt: -1, _id: -1 }).limit(limit + 1);
  const items = docs.slice(0, limit);
  const last = items.at(-1);
  res.json({ items: items.map(serializeBriefing), nextCursor: docs.length > limit && last ? encodeBriefingCursor(last.generatedAt, last.id) : null });
};
export const getBriefing: RequestHandler = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'not_found');
  const doc = await Briefing.findOne({ _id: req.params.id, userId: getUserId(req) });
  if (!doc) throw new HttpError(404, 'not_found');
  res.json(serializeBriefing(doc));
};
export const setBriefingRead: RequestHandler = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'not_found');
  const { isRead } = briefingReadRequest.parse(req.body);
  const doc = await Briefing.findOneAndUpdate({ _id: req.params.id, userId: getUserId(req) }, { $set: { readAt: isRead ? new Date() : null } }, { new: true });
  if (!doc) throw new HttpError(404, 'not_found');
  res.json({ isRead: doc.readAt !== null });
};
export const listBriefingArticles: RequestHandler = async (req, res) => {
  const userId = getUserId(req);
  const bucket = briefingBucket.parse(req.query.bucket);
  const { limit, cursor } = briefingPageQuery.parse(req.query);
  const docs = await Entry.find({ userId, briefingDisposition: bucket, dismissedAt: null, ...briefingCursorFilter(cursor, 'briefedAt') })
    .sort({ briefedAt: -1, _id: -1 }).limit(limit + 1);
  const items = docs.slice(0, limit);
  const sources = await Source.find({ userId, _id: { $in: items.map((e) => e.sourceId) } }).select('_id title');
  const titles = new Map(sources.map((s) => [s.id, s.title]));
  const last = items.at(-1);
  res.json({ items: items.map((e) => ({
    entryId: e.id, sourceId: String(e.sourceId), sourceTitle: titles.get(String(e.sourceId)) ?? 'Unknown source',
    title: e.title, url: e.url, receivedAt: e.createdAt.toISOString(), briefedAt: e.briefedAt!.toISOString(),
  })), nextCursor: docs.length > limit && last ? encodeBriefingCursor(last.briefedAt!, last.id) : null });
};
export const getBriefingStatus: RequestHandler = async (req, res) => {
  const userId = getUserId(req);
  await expireInterruptedRuns(userId);
  const [user, run, unreadCount, vagueCount, promotionalCount, next] = await Promise.all([
    User.findById(userId), BriefingRun.findOne({ userId }).sort({ createdAt: -1, _id: -1 }),
    Briefing.countDocuments({ userId, readAt: null }),
    Entry.countDocuments({ userId, briefingDisposition: 'vague', dismissedAt: null }),
    Entry.countDocuments({ userId, briefingDisposition: 'promotional', dismissedAt: null }), nextBriefingRunAt(),
  ]);
  if (!user) throw new HttpError(404, 'user_not_found');
  const settings = buildBriefingSettings(user);
  const result: BriefingStatus = {
    settings, unreadCount, vagueCount, promotionalCount,
    nextRunAt: settings.enabled && settings.configured ? next?.toISOString() ?? null : null,
    run: run ? { id: run.id, status: run.status as NonNullable<BriefingStatus['run']>['status'],
      phase: run.phase as 'validation' | 'classification' | 'generation' | 'finished',
      counts: { candidates: run.counts?.candidates ?? 0, created: run.counts?.created ?? 0, vague: run.counts?.vague ?? 0, promotional: run.counts?.promotional ?? 0, deferred: run.counts?.deferred ?? 0, failed: run.counts?.failed ?? 0 },
      startedAt: run.startedAt?.toISOString() ?? null, finishedAt: run.finishedAt?.toISOString() ?? null,
      error: run.error ? { code: run.error.code ?? 'briefings_failed', message: run.error.message ?? 'Generation failed.', retryable: run.error.retryable ?? false } : null,
    } : null,
  };
  res.json(result);
};
async function queue(userId: string, test = false): Promise<string> {
  try { return await enqueueBriefings(userId, test ? 'test' : 'manual'); }
  catch (err) {
    const issue = issueFor(err);
    throw new HttpError(issue.retryable ? 503 : 412, issue.code, issue.message, issue.retryable);
  }
}
export const generateBriefings: RequestHandler = async (req, res) => {
  res.status(202).json({ runId: await queue(getUserId(req)) });
};
export const testBriefingConnection: RequestHandler = async (req, res) => {
  res.status(202).json({ runId: await queue(getUserId(req), true) });
};
export const updateBriefingSettings: RequestHandler = async (req, res) => {
  const userId = getUserId(req);
  const { enabled } = updateBriefingSettingsRequest.parse(req.body);
  const user = await User.findOneAndUpdate({ _id: userId }, { $set: { briefingsEnabled: enabled } }, { new: true });
  if (!user) throw new HttpError(404, 'user_not_found');
  if (enabled) await enqueueIfEligible(userId);
  res.json(buildBriefingSettings(user));
};
