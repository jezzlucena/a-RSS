import { randomUUID } from 'node:crypto';
import type { Types } from 'mongoose';
import { Briefing, type BriefingDoc } from '../../models/briefing.js';
import { BriefingRun, type BriefingRunDoc } from '../../models/briefingRun.js';
import { Entry } from '../../models/entry.js';
import { ReadReceipt } from '../../models/readReceipt.js';
import { Source } from '../../models/source.js';
import { User } from '../../models/user.js';
import { resolveProvider } from '../llm/index.js';
import { extractArticle } from '../articleExtractor.js';
import { logger } from '../logger.js';
import { requestJson } from './llm.js';
import { BriefingError, issueFor, providerFingerprint, validateProvider, saveValidation, invalidatesValidation } from './settings.js';
import {
  batchTitles, compactTitles, parseTitleClassification, parseBriefing, boundArticleText,
  CLASSIFY_PROMPT, MERGE_PROMPT, GENERATE_PROMPT,
  type TitleInput, type TopicGroup, type Classification, type ArticleInput,
} from './prompts.js';

const LEASE_MS = 120_000;
const CLASSIFICATION_TIMEOUT_MS = 120_000;
export const WINDOW_MS = 24 * 60 * 60_000;
export type RunTrigger = 'scheduled' | 'enabled' | 'manual' | 'test';

export function candidateFilter(userId: string, cutoff: Date, readEntryIds: readonly (Types.ObjectId | string)[] = []): Record<string, unknown> {
  return { userId, dismissedAt: null, briefedAt: null,
    ...(readEntryIds.length ? { _id: { $nin: readEntryIds } } : {}),
    createdAt: { $gte: new Date(cutoff.getTime() - WINDOW_MS), $lte: cutoff } };
}
export async function expireInterruptedRuns(userId?: string): Promise<void> {
  await BriefingRun.updateMany({ ...(userId ? { userId } : {}), active: true, status: 'running', leaseUntil: { $lte: new Date() } }, {
    $set: { active: false, status: 'interrupted', phase: 'finished', finishedAt: new Date(),
      error: { code: 'interrupted', message: 'Generation was interrupted. Unfinished articles will be reconsidered on the next run.', retryable: true } },
  });
}
export async function requestRun(userId: string, trigger: RunTrigger): Promise<BriefingRunDoc> {
  const user = await User.findById(userId);
  if (!user) throw new BriefingError('user_not_found', 'Account not found.');
  if (trigger !== 'test' && user.briefingsEnabled === false) throw new BriefingError('briefings_disabled', 'Enable Briefings in Settings to generate new briefings.');
  resolveProvider(user);
  await expireInterruptedRuns(userId);
  const existing = await BriefingRun.findOne({ userId, active: true });
  if (existing) return existing;
  try { return await BriefingRun.create({ userId, trigger }); }
  catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
    const winner = await BriefingRun.findOne({ userId, active: true });
    if (!winner) throw err;
    return winner;
  }
}

export async function applyBriefingMarkers(briefing: BriefingDoc): Promise<void> {
  await Entry.updateMany({ userId: briefing.userId, _id: { $in: briefing.articleIds }, briefedAt: null }, {
    $set: { briefedAt: briefing.generatedAt, briefingDisposition: 'briefing', briefingId: briefing._id },
  });
  await Briefing.updateOne({ _id: briefing._id, userId: briefing.userId }, { $set: { markersApplied: true } });
}
export async function reconcileMarkers(userId: string): Promise<void> {
  for await (const briefing of Briefing.find({ userId, markersApplied: false }).cursor()) await applyBriefingMarkers(briefing);
  for await (const run of BriefingRun.find({ userId, active: false, bucketMarkersApplied: false, classification: { $ne: null } }).cursor()) {
    const classification = run.classification as Classification;
    for (const bucket of ['vague', 'promotional'] as const) {
      await Entry.updateMany({ userId, _id: { $in: classification[bucket] ?? [] }, briefedAt: null, dismissedAt: null }, {
        $set: { briefedAt: run.startedAt ?? run.createdAt, briefingDisposition: bucket },
      });
    }
    await BriefingRun.updateOne({ _id: run._id, userId }, { $set: { bucketMarkersApplied: true } });
  }
}

/** All blocks meet every other block, so topics in the first/last title batches can merge. */
export async function reconcileGroups(
  groups: TopicGroup[], call: (inputs: TitleInput[]) => Promise<unknown>,
  onFailure?: (err: unknown, articleIds: string[]) => Promise<void>,
): Promise<TopicGroup[]> {
  if (groups.length < 2) return groups;
  const labels = groups.map((g, i) => ({ id: String(i), title: g.subject }));
  const parents = groups.map((_, i) => i);
  const subjects = groups.map((g) => g.subject);
  const root = (i: number): number => { while (parents[i] !== i) { parents[i] = parents[parents[i]]; i = parents[i]; } return i; };
  const merge = async (inputs: TitleInput[]) => {
    let result: Classification;
    try { result = parseTitleClassification(await call(compactTitles(inputs)), inputs, true); }
    catch (err) {
      if (!onFailure) throw err;
      await onFailure(err, inputs.flatMap((input) => groups[Number(input.id)].articleIds));
      return;
    }
    for (const group of result.groups) {
      const first = root(Number(group.articleIds[0]));
      for (const id of group.articleIds) parents[root(Number(id))] = first;
      subjects[first] = group.subject;
    }
  };
  // Merge output contains matches only, so more short labels fit than in title classification.
  if (batchTitles(labels, 100, 12_000).length === 1) await merge(labels);
  else {
    const blocks = batchTitles(labels, 50, 6_000);
    for (let i = 0; i < blocks.length; i++) {
      for (let j = i; j < blocks.length; j++) await merge(i === j ? blocks[i] : [...blocks[i], ...blocks[j]]);
    }
  }
  const merged = new Map<number, TopicGroup>();
  for (let i = 0; i < groups.length; i++) {
    const key = root(i);
    const group = merged.get(key) ?? { subject: subjects[key], articleIds: [] };
    group.articleIds.push(...groups[i].articleIds); merged.set(key, group);
  }
  return [...merged.values()];
}

/** Returns true only when a changed provider should get a fresh enable-triggered run. */
export async function runBriefings(runId: string): Promise<boolean> {
  const token = randomUUID();
  const now = new Date();
  const run = await BriefingRun.findOneAndUpdate({ _id: runId, active: true, status: 'queued' }, {
    $set: { status: 'running', startedAt: now, cutoff: now, leaseToken: token, leaseUntil: new Date(Date.now() + LEASE_MS) },
  }, { new: true });
  if (!run) return false;
  const userId = String(run.userId);
  const leaseFilter = { _id: run._id, active: true, status: 'running', leaseToken: token, leaseUntil: { $gt: new Date() } };
  let leaseLost = false;
  let renewing = false;
  const renew = setInterval(() => {
    if (renewing) return;
    renewing = true;
    void BriefingRun.updateOne({ ...leaseFilter, leaseUntil: { $gt: new Date() } }, { $set: { leaseUntil: new Date(Date.now() + LEASE_MS) } })
      .then((r) => { if (!r.matchedCount) leaseLost = true; })
      .catch(() => { leaseLost = true; }).finally(() => { renewing = false; });
  }, 30_000);
  renew.unref();
  const counts = { candidates: 0, created: 0, vague: 0, promotional: 0, deferred: 0, failed: 0 };
  const classification: Classification = { groups: [], vague: [], promotional: [] };
  let changed = false;
  let loggedProvider: string | undefined;
  let loggedModel: string | undefined;
  let finalStatus = 'completed';
  let error: ReturnType<typeof issueFor> | null = null;
  const assertLease = async () => {
    if (leaseLost || !await BriefingRun.exists({ ...leaseFilter, leaseUntil: { $gt: new Date() } })) {
      throw new BriefingError('lease_lost', 'This run was interrupted; another run may take over later.', true);
    }
  };
  const persist = async (update: Record<string, unknown>) => {
    await assertLease();
    await BriefingRun.updateOne({ ...leaseFilter, leaseUntil: { $gt: new Date() } }, update);
  };
  try {
    const user = await User.findById(userId);
    if (!user) throw new BriefingError('user_not_found', 'Account not found.');
    const provider = resolveProvider(user);
    loggedProvider = provider.id; loggedModel = provider.model;
    const fingerprint = providerFingerprint(user, provider);
    const guard = async (testing = false) => {
      await assertLease();
      const current = await User.findById(userId);
      if (!current) throw new BriefingError('user_not_found', 'Account not found.');
      if (current.briefingsEnabled === false && !testing) throw new BriefingError('disabled', 'Briefings generation is turned off.');
      let matches = false;
      try { matches = providerFingerprint(current) === fingerprint; } catch { /* Removed credentials count as a configuration change. */ }
      if (!matches) throw new BriefingError('configuration_changed', 'AI settings changed during generation.');
    };
    await guard(run.trigger === 'test');
    await persist({ $set: { fingerprint, provider: provider.id, model: provider.model } });
    const parameter = await validateProvider(user, provider, run.trigger === 'test', () => guard(run.trigger === 'test'));
    if (run.trigger === 'test' && (await User.findById(userId))?.briefingsEnabled === false) return false;
    await guard();
    await reconcileMarkers(userId);
    // Like feeds, any receipt for this account means read, regardless of feedContext.
    const readEntryIds = await ReadReceipt.distinct('entryId', { userId });
    const entries = await Entry.find(candidateFilter(userId, now, readEntryIds)).select('_id title').sort({ createdAt: 1, _id: 1 });
    const inputs = entries.map((e) => ({ id: e.id, title: e.title }));
    counts.candidates = inputs.length;
    await persist({ $set: { inputs, counts, phase: 'classification' } });
    const batches = batchTitles(inputs);
    const call = async (system: string, input: unknown, maxTokens: number, timeoutMs = 60_000) => {
      await guard();
      const started = Date.now();
      const phase = system === CLASSIFY_PROMPT ? 'classification' : system === MERGE_PROMPT ? 'reconciliation' : 'generation';
      const meta = { runId, userId, provider: provider.id, model: provider.model, phase,
        inputCount: Array.isArray(input) ? input.length : undefined, inputChars: JSON.stringify(input).length, maxTokens };
      try {
        const result = await requestJson(provider, system, input, maxTokens, parameter, timeoutMs);
        logger.info({ ...meta, durationMs: Date.now() - started }, 'briefings: request finished');
        return result;
      }
      catch (err) {
        logger.warn({ ...meta, durationMs: Date.now() - started, errorCode: issueFor(err).code }, 'briefings: request failed');
        if (invalidatesValidation(err)) await saveValidation(user, fingerprint, { status: 'invalid', error: issueFor(err), tokenParameter: parameter });
        throw err;
      }
    };
    const classificationFailure = async (err: unknown, articleIds: string[], phase: 'classification' | 'reconciliation') => {
      const issue = issueFor(err);
      // Keep other completed work when one bounded request fails, without reissuing it.
      // Stop on credentials, rate limits, configuration changes, or a lost lease.
      if (!['timeout', 'invalid_response', 'model_overloaded', 'connection_error'].includes(issue.code)) throw err;
      counts.failed++; error = issue;
      await persist({ $push: { outcomes: { phase, articleIds, state: 'failed', error: issue } }, $set: { counts } });
    };
    for (const pending of batches) {
      // A user may read queued titles while an earlier batch is in flight.
      const read = new Set((await ReadReceipt.distinct('entryId', { userId, entryId: { $in: pending.map((input) => input.id) } })).map(String));
      const batch = pending.filter((input) => !read.has(input.id));
      if (!batch.length) continue;
      let result: Classification;
      try {
        result = parseTitleClassification(await call(CLASSIFY_PROMPT, compactTitles(batch), 2048, CLASSIFICATION_TIMEOUT_MS), batch);
      } catch (err) {
        await classificationFailure(err, batch.map((input) => input.id), 'classification');
        continue;
      }
      classification.groups.push(...result.groups);
      classification.vague.push(...result.vague);
      classification.promotional.push(...result.promotional);
      // Persist the decision before markers; no completed classification is lost on a later group failure.
      await persist({ $set: { classification } });
      for (const bucket of ['vague', 'promotional'] as const) {
        await assertLease();
        const marked = await Entry.updateMany({ userId, _id: { $in: result[bucket] }, briefedAt: null, dismissedAt: null }, {
          $set: { briefedAt: new Date(), briefingDisposition: bucket },
        });
        counts[bucket] += marked.modifiedCount;
      }
      await persist({ $set: { counts } });
    }
    if (batches.length > 1) {
      classification.groups = await reconcileGroups(classification.groups,
        (titles) => call(MERGE_PROMPT, titles, 4096, CLASSIFICATION_TIMEOUT_MS),
        (err, articleIds) => classificationFailure(err, articleIds, 'reconciliation'));
    }
    await persist({ $set: { classification, phase: 'generation' } });
    const sourceDocs = await Source.find({ userId }).select('_id title');
    const sourceTitles = new Map(sourceDocs.map((s) => [s.id, s.title]));
    for (const group of classification.groups) {
      await guard();
      const members = await Entry.find({ userId, _id: { $in: group.articleIds }, briefedAt: null, dismissedAt: null });
      let state: 'completed' | 'deferred' | 'failed' = 'deferred';
      let groupError: ReturnType<typeof issueFor> | null = null;
      try {
        if (members.length !== group.articleIds.length || new Set(members.map((e) => String(e.sourceId))).size < 2) {
          counts.deferred++;
        } else {
          const articles: ArticleInput[] = members.map((e) => {
            let text = '';
            if ((e.processingState === 'fetched' || e.processingState === 'summarized') && e.rawHtml && sourceTitles.has(String(e.sourceId))) {
              try { text = extractArticle(e.rawHtml, e.url).textContent; } catch { /* Wait for usable text. */ }
            }
            return { entryId: e.id, sourceId: String(e.sourceId), sourceTitle: sourceTitles.get(String(e.sourceId)) ?? 'Unknown source', title: e.title, url: e.url, text };
          });
          const bounded = boundArticleText(articles);
          if (!bounded) {
            counts.deferred++;
            groupError = { code: 'content_not_ready', message: 'Waiting for usable article text from every member of this group.', retryable: true };
          } else {
            const output = parseBriefing(await call(GENERATE_PROMPT, { subject: group.subject, articles: bounded }, 2048), articles);
            await assertLease();
            // Source deletion/dismissal during the LLM call must not publish missing members.
            const remaining = await Entry.countDocuments({ userId, _id: { $in: group.articleIds }, briefedAt: null, dismissedAt: null });
            if (remaining !== members.length) throw new BriefingError('articles_changed', 'Articles changed while this briefing was being generated.', true);
            const briefing = await Briefing.create({
              userId, articleIds: group.articleIds, subject: group.subject, ...output,
              articles: articles.map(({ text: _text, ...article }) => article),
              provider: provider.id, model: provider.model, generatedAt: new Date(),
            });
            await applyBriefingMarkers(briefing);
            counts.created++; state = 'completed';
          }
        }
      } catch (err) {
        if (err instanceof BriefingError && ['disabled', 'configuration_changed', 'lease_lost'].includes(err.code)) throw err;
        counts.failed++; state = 'failed'; groupError = issueFor(err); error = groupError;
        if (invalidatesValidation(err)) throw err;
      }
      await persist({ $push: { outcomes: { ...group, state, error: groupError } }, $set: { counts } });
    }
    await guard();
    if (counts.failed) finalStatus = counts.created || counts.vague || counts.promotional || classification.groups.length ? 'partial' : 'failed';
  } catch (err) {
    error = issueFor(err);
    changed = err instanceof BriefingError && err.code === 'configuration_changed';
    finalStatus = err instanceof BriefingError && ['disabled', 'configuration_changed'].includes(err.code) ? 'stopped' : counts.created || counts.vague || counts.promotional ? 'partial' : 'failed';
  } finally {
    clearInterval(renew);
    // A worker that lost its lease cannot overwrite the status of a recovered run.
    await BriefingRun.updateOne({ ...leaseFilter, leaseUntil: { $gt: new Date() } }, {
      $set: { active: false, status: finalStatus, phase: 'finished', finishedAt: new Date(), counts, error, leaseUntil: null },
    });
    logger.info({ runId, userId, provider: loggedProvider, model: loggedModel, status: finalStatus, counts, errorCode: error?.code, durationMs: Date.now() - now.getTime() }, 'briefings: run finished');
  }
  return changed;
}
