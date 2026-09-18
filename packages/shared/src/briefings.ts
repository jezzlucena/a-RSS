import { z } from 'zod';
import { isoDateString, objectIdSchema } from './common.js';

export const briefingIssue = z.object({ code: z.string(), message: z.string(), retryable: z.boolean() });
export const briefingSettings = z.object({
  enabled: z.boolean(), active: z.boolean(), configured: z.boolean(),
  validation: z.enum(['untested', 'valid', 'invalid']),
  validatedAt: isoDateString.nullable(), error: briefingIssue.nullable(),
});
export type BriefingSettings = z.infer<typeof briefingSettings>;
export const updateBriefingSettingsRequest = z.object({ enabled: z.boolean() });
export const briefingSource = z.object({
  entryId: objectIdSchema, sourceId: objectIdSchema, sourceTitle: z.string(),
  title: z.string(), url: z.string().url(),
});
export const briefingBullet = z.object({ text: z.string(), entryId: objectIdSchema });
export const briefing = z.object({
  id: objectIdSchema, subject: z.string(), title: z.string(), paragraph: z.string(),
  bullets: z.tuple([briefingBullet, briefingBullet, briefingBullet]),
  articles: z.array(briefingSource), provider: z.string(), model: z.string(),
  generatedAt: isoDateString, isRead: z.boolean(),
});
export type Briefing = z.infer<typeof briefing>;
export const briefingPage = z.object({ items: z.array(briefing), nextCursor: z.string().nullable() });
export type BriefingPage = z.infer<typeof briefingPage>;
export const briefingBucket = z.enum(['vague', 'promotional']);
export type BriefingBucket = z.infer<typeof briefingBucket>;
export const briefingArticle = briefingSource.extend({ receivedAt: isoDateString, briefedAt: isoDateString });
export const briefingArticlePage = z.object({ items: z.array(briefingArticle), nextCursor: z.string().nullable() });
export type BriefingArticlePage = z.infer<typeof briefingArticlePage>;
export const briefingPageQuery = z.object({
  cursor: z.string().optional(), limit: z.coerce.number().int().min(1).max(100).default(30),
  unread: z.enum(['0', '1']).optional().transform((s) => s === '1'),
});
export const briefingCounts = z.object({ candidates: z.number(), created: z.number(), vague: z.number(), promotional: z.number(), deferred: z.number(), failed: z.number() });
export const briefingRun = z.object({
  id: objectIdSchema,
  status: z.enum(['queued', 'running', 'completed', 'partial', 'failed', 'interrupted', 'stopped']),
  phase: z.enum(['validation', 'classification', 'generation', 'finished']),
  counts: briefingCounts, startedAt: isoDateString.nullable(), finishedAt: isoDateString.nullable(),
  error: briefingIssue.nullable(),
});
export const briefingStatus = z.object({
  settings: briefingSettings, run: briefingRun.nullable(), unreadCount: z.number(),
  vagueCount: z.number(), promotionalCount: z.number(), nextRunAt: isoDateString.nullable(),
});
export type BriefingStatus = z.infer<typeof briefingStatus>;
export const briefingGenerateResponse = z.object({ runId: objectIdSchema });
export type BriefingGenerateResponse = z.infer<typeof briefingGenerateResponse>;
export const briefingReadRequest = z.object({ isRead: z.boolean() });
