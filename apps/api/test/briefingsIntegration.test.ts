import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import type { Request, Response } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const llm = vi.hoisted(() => ({ requestJson: vi.fn(), testConnection: vi.fn() }));
vi.mock('../src/services/briefings/llm.js', () => llm);
vi.mock('../src/services/logger.js', () => ({ logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));
import { User } from '../src/models/user.js';
import { Source } from '../src/models/source.js';
import { Entry } from '../src/models/entry.js';
import { Briefing } from '../src/models/briefing.js';
import { BriefingRun } from '../src/models/briefingRun.js';
import { ReadReceipt } from '../src/models/readReceipt.js';
import { requestRun, runBriefings, reconcileMarkers } from '../src/services/briefings/runs.js';
import { buildBriefingSettings, providerFingerprint, saveValidation } from '../src/services/briefings/settings.js';
import { CLASSIFY_PROMPT, MERGE_PROMPT, GENERATE_PROMPT, CLASSIFICATION_BATCH_SIZE, type ArticleInput, type TitleInput } from '../src/services/briefings/prompts.js';
import { SummarizeError } from '../src/services/llm/types.js';
import { selectLlmProvider, upsertLlmCredential } from '../src/controllers/me.js';
import { listBriefings, getBriefing, setBriefingRead, listBriefingArticles, getBriefingStatus } from '../src/controllers/briefings.js';

// Opt-in tests use a unique disposable database, never the app's MONGO_URL.
const mongoUrl = process.env.BRIEFINGS_TEST_MONGO_URL;
const models = [User, Source, Entry, Briefing, BriefingRun, ReadReceipt];
const text = 'The mission launched on schedule. Researchers explained its goals, instruments and plans for the next stage. '.repeat(12);
const html = `<html><head><title>Mission report</title></head><body><article><h1>Mission report</h1><p>${text}</p></article></body></html>`;
const summary = (articles: ArticleInput[]) => {
  const distinct = [...new Map(articles.map((a) => [a.sourceId, a])).values()];
  const selected = distinct.length >= 3 ? distinct.slice(0, 3) : [distinct[0], distinct[1], distinct[0]];
  return { title: 'Mission launches', paragraph: 'The mission launched with several goals.', bullets: selected.map((a, i) => ({ entryId: a.entryId, text: `Supported detail ${i} from ${a.sourceTitle}.` })) };
};
async function account() {
  const user = await User.create({ email: `${randomUUID()}@example.com`, llm: { provider: 'custom', credentials: { custom: { model: 'test', baseUrl: 'https://llm.example/v1' } } } });
  const sources = await Source.create([0, 1, 2].map((i) => ({ userId: user._id, title: `Source ${i}`, feedUrl: `https://feed${i}.example/rss` })));
  return { user, sources };
}
async function articles(userId: string, sources: Awaited<ReturnType<typeof account>>['sources'], titles = ['Launch A', 'Launch B']) {
  return Entry.create(titles.map((title, i) => ({ userId, sourceId: sources[i % sources.length]._id, guid: randomUUID(), title, url: `https://example.com/${randomUUID()}`, publishedAt: new Date(), rawHtml: html, processingState: 'fetched' })));
}
function response() { return { json: vi.fn(), status: vi.fn().mockReturnThis(), end: vi.fn() }; }
async function invoke(handler: (req: Request, res: Response, next: () => void) => unknown, req: object) {
  const res = response(); await handler(req as Request, res as unknown as Response, () => {}); return res;
}

describe.skipIf(!mongoUrl)('Briefings persistence and API integration', () => {
  beforeAll(async () => {
    await mongoose.connect(mongoUrl!, { dbName: `arss-briefings-test-${randomUUID()}` });
    await Promise.all(models.map((m) => m.init()));
  });
  afterAll(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
  beforeEach(async () => {
    await Promise.all(models.map((m) => m.deleteMany({})));
    vi.resetAllMocks();
    llm.testConnection.mockResolvedValue('max_tokens');
    llm.requestJson.mockImplementation(async (provider, prompt, input) => {
      if (prompt === CLASSIFY_PROMPT) return { groups: [{ subject: 'Mission launch', articleIds: (input as TitleInput[]).map((i) => i.id) }], vague: [], promotional: [] };
      if (prompt === MERGE_PROMPT) return { groups: [], vague: [], promotional: [] };
      return summary(input.articles);
    });
  });

  it('creates a briefing, marks only grouped/bucket articles, and preserves ordinary feed membership', async () => {
    const { user, sources } = await account();
    const rows = await articles(user.id, sources, ['A', 'B', 'Singleton', 'Vague', 'Promotion']);
    llm.requestJson.mockImplementation(async (_provider, prompt, input) => prompt === CLASSIFY_PROMPT ? {
      groups: [{ subject: 'Topic', articleIds: ['1', '2'] }], singletons: ['3'], vague: ['4'], promotional: ['5'],
    } : summary(input.articles));
    const run = await requestRun(user.id, 'manual'); await runBriefings(run.id);
    expect(await Briefing.countDocuments({ userId: user.id })).toBe(1);
    expect((await Entry.findById(rows[2].id))?.briefedAt).toBeNull();
    expect(await Entry.countDocuments({ userId: user.id, briefedAt: { $ne: null } })).toBe(4);
    expect(await Entry.countDocuments({ userId: user.id, dismissedAt: null })).toBe(5);
    expect(llm.requestJson).toHaveBeenCalledTimes(2);
    expect(llm.testConnection).toHaveBeenCalledTimes(1);
    expect((await BriefingRun.findById(run.id))?.status).toBe('completed');
    const vague = await invoke(listBriefingArticles, { userId: user.id, query: { bucket: 'vague' } });
    expect(vague.json.mock.calls[0][0].items.map((a: { entryId: string }) => a.entryId)).toEqual([rows[3].id]);
  });

  it('uses receipt time, excludes read entries from every context and tolerates legacy missing markers', async () => {
    const { user, sources } = await account(); const rows = await articles(user.id, sources, ['Old publication', 'Read article', 'Old receipt', 'Dismissed', 'Read in category', 'Read in source']);
    await Entry.collection.updateOne({ _id: rows[0]._id }, { $set: { publishedAt: new Date('2020-01-01') }, $unset: { briefedAt: '' } });
    await ReadReceipt.create([
      { userId: user.id, entryId: rows[1]._id, feedContext: 'all' },
      { userId: user.id, entryId: rows[4]._id, feedContext: 'category:any' },
      { userId: user.id, entryId: rows[5]._id, feedContext: `source:${sources[0].id}` },
    ]);
    const other = await account();
    await ReadReceipt.create({ userId: other.user.id, entryId: rows[0]._id, feedContext: 'all' });
    await Entry.collection.updateOne({ _id: rows[2]._id }, { $set: { createdAt: new Date(Date.now() - 25 * 60 * 60_000) } });
    await Entry.updateOne({ _id: rows[3]._id }, { $set: { dismissedAt: new Date() } });
    const run = await requestRun(user.id, 'manual'); await runBriefings(run.id);
    expect(llm.requestJson.mock.calls[0][2]).toEqual([{ id: '1', title: 'Old publication' }]);
    expect((await BriefingRun.findById(run.id))?.inputs.map((input) => input.id)).toEqual([rows[0].id]);
    expect(await Entry.countDocuments({ briefedAt: { $ne: null } })).toBe(0);
  });

  it('makes no classification or generation request when every eligible article is read', async () => {
    const { user, sources } = await account(); const rows = await articles(user.id, sources);
    await ReadReceipt.create(rows.map((row) => ({ userId: user.id, entryId: row._id, feedContext: 'all' })));
    const run = await requestRun(user.id, 'manual'); await runBriefings(run.id);
    expect(llm.requestJson).not.toHaveBeenCalled();
    expect((await BriefingRun.findById(run.id))?.counts?.candidates).toBe(0);
  });

  it('skips titles read while an earlier classification batch is in flight', async () => {
    const { user, sources } = await account();
    const rows = await articles(user.id, sources, Array.from({ length: CLASSIFICATION_BATCH_SIZE + 1 }, (_, i) => `Title ${i}`));
    llm.requestJson.mockImplementationOnce(async (_provider, _prompt, input) => {
      await ReadReceipt.create({ userId: user.id, entryId: rows.at(-1)!._id, feedContext: 'all' });
      return { groups: [], vague: input.map((i: TitleInput) => i.id), promotional: [] };
    });
    await runBriefings((await requestRun(user.id, 'manual')).id);
    expect(llm.requestJson).toHaveBeenCalledTimes(1);
    expect(await Entry.countDocuments({ briefingDisposition: 'vague' })).toBe(CLASSIFICATION_BATCH_SIZE);
    expect((await Entry.findById(rows.at(-1)!.id))?.briefedAt).toBeNull();
  });

  it('reconciles compact singleton classifications across batches using original titles', async () => {
    const { user, sources } = await account();
    const rows = await articles(user.id, sources, Array.from({ length: CLASSIFICATION_BATCH_SIZE + 1 }, (_, i) => `Title ${i}`));
    llm.requestJson.mockImplementation(async (_provider, prompt, input) => {
      if (prompt === CLASSIFY_PROMPT) {
        expect(input.length).toBeLessThanOrEqual(40);
        expect(JSON.stringify(input).length).toBeLessThanOrEqual(8_000);
        expect(input[0].id).toBe('1');
        return { groups: [], singletons: input.map((i: TitleInput) => i.id), vague: [], promotional: [] };
      }
      if (prompt === MERGE_PROMPT) return {
        groups: [{ subject: 'Same event', articleIds: input.filter((i: TitleInput) => [rows[0].title, rows.at(-1)!.title].includes(i.title)).map((i: TitleInput) => i.id) }], vague: [], promotional: [],
      };
      return summary(input.articles);
    });
    const run = await requestRun(user.id, 'manual'); await runBriefings(run.id);
    expect((await Briefing.findOne({ userId: user.id }))?.articleIds.map(String)).toEqual([rows[0].id, rows.at(-1)!.id]);
    expect(llm.requestJson.mock.calls.map((call) => call[1])).toEqual([CLASSIFY_PROMPT, CLASSIFY_PROMPT, MERGE_PROMPT, GENERATE_PROMPT]);
    expect(llm.requestJson.mock.calls[0].slice(3)).toEqual([2048, 'max_tokens', 120_000]);
    expect((await BriefingRun.findById(run.id))?.status).toBe('completed');
  });

  it('preserves successful batches and does not retry a timed-out classification', async () => {
    const { user, sources } = await account();
    const rows = await articles(user.id, sources, Array.from({ length: CLASSIFICATION_BATCH_SIZE + 2 }, (_, i) => `Title ${i}`));
    llm.requestJson.mockRejectedValueOnce(new SummarizeError('timeout', 'Timed out', true));
    const run = await requestRun(user.id, 'manual'); await runBriefings(run.id);
    expect(llm.requestJson.mock.calls.map((call) => call[1])).toEqual([CLASSIFY_PROMPT, CLASSIFY_PROMPT, GENERATE_PROMPT]);
    expect(await Entry.countDocuments({ briefedAt: null })).toBe(CLASSIFICATION_BATCH_SIZE);
    expect((await Briefing.findOne({ userId: user.id }))?.articleIds.map(String)).toEqual(rows.slice(-2).map((row) => row.id));
    const saved = (await BriefingRun.findById(run.id))!;
    expect(saved.status).toBe('partial'); expect(saved.counts).toMatchObject({ created: 1, failed: 1 });
    expect(saved.outcomes[0]).toMatchObject({ phase: 'classification', state: 'failed', articleIds: rows.slice(0, CLASSIFICATION_BATCH_SIZE).map((row) => row.id), error: { code: 'timeout' } });
  });

  it('retains validated topic groups when reconciliation fails without retrying the request', async () => {
    const { user, sources } = await account();
    await articles(user.id, sources, Array.from({ length: CLASSIFICATION_BATCH_SIZE + 2 }, (_, i) => `Title ${i}`));
    llm.requestJson.mockImplementation(async (_provider, prompt, input) => {
      if (prompt === CLASSIFY_PROMPT) return { groups: [{ subject: 'Same event', articleIds: input.map((i: TitleInput) => i.id) }], vague: [], promotional: [] };
      if (prompt === MERGE_PROMPT) throw new SummarizeError('invalid_response', 'Malformed JSON', true);
      return summary(input.articles);
    });
    const run = await requestRun(user.id, 'manual'); await runBriefings(run.id);
    expect(await Briefing.countDocuments({ userId: user.id })).toBe(2);
    expect(llm.requestJson.mock.calls.filter((call) => call[1] === MERGE_PROMPT)).toHaveLength(1);
    expect((await BriefingRun.findById(run.id))?.status).toBe('partial');
  });

  it('defers a whole group with one missing body and groups from only one feed', async () => {
    const { user, sources } = await account(); const rows = await articles(user.id, sources);
    await Entry.updateOne({ _id: rows[1]._id }, { $set: { processingState: 'failed', rawHtml: null } });
    await runBriefings((await requestRun(user.id, 'manual')).id);
    expect(await Briefing.countDocuments()).toBe(0); expect(await Entry.countDocuments({ briefedAt: null })).toBe(2);
    expect(llm.requestJson).toHaveBeenCalledTimes(1);
    await Entry.updateOne({ _id: rows[1]._id }, { $set: { processingState: 'fetched', rawHtml: html, sourceId: sources[0]._id } });
    await runBriefings((await requestRun(user.id, 'manual')).id);
    expect(await Briefing.countDocuments()).toBe(0); expect(llm.requestJson).toHaveBeenCalledTimes(2);
  });

  it('does not retry a failed generation until a new run', async () => {
    const { user, sources } = await account(); await articles(user.id, sources);
    llm.requestJson.mockImplementation(async (_provider, prompt, input) => {
      if (prompt === GENERATE_PROMPT) throw new SummarizeError('model_overloaded', 'Unavailable', true);
      return { groups: [{ subject: 'Topic', articleIds: input.map((i: TitleInput) => i.id) }], vague: [], promotional: [] };
    });
    const run = await requestRun(user.id, 'manual'); await runBriefings(run.id);
    expect(llm.requestJson).toHaveBeenCalledTimes(2); expect(await Entry.countDocuments({ briefedAt: null })).toBe(2);
    expect((await BriefingRun.findById(run.id))?.counts?.failed).toBe(1);
    llm.requestJson.mockImplementation(async (_provider, prompt, input) => prompt === CLASSIFY_PROMPT
      ? { groups: [{ subject: 'Topic', articleIds: input.map((i: TitleInput) => i.id) }], vague: [], promotional: [] } : summary(input.articles));
    await runBriefings((await requestRun(user.id, 'manual')).id);
    expect(await Briefing.countDocuments()).toBe(1); expect(llm.testConnection).toHaveBeenCalledTimes(1);
  });

  it('rejects fabricated classifications without marking any articles', async () => {
    const { user, sources } = await account(); await articles(user.id, sources);
    llm.requestJson.mockResolvedValue({ groups: [], vague: ['another-account-id'], promotional: [] });
    await runBriefings((await requestRun(user.id, 'manual')).id);
    expect(await Entry.countDocuments({ briefedAt: null })).toBe(2); expect(await Briefing.countDocuments()).toBe(0);
  });

  it('coalesces concurrent requests and lets only one worker make LLM calls', async () => {
    const { user, sources } = await account(); await articles(user.id, sources);
    const runs = await Promise.all(Array.from({ length: 8 }, () => requestRun(user.id, 'manual')));
    expect(new Set(runs.map((r) => r.id)).size).toBe(1);
    await Promise.all([runBriefings(runs[0].id), runBriefings(runs[0].id)]);
    expect(llm.testConnection).toHaveBeenCalledTimes(1); expect(llm.requestJson).toHaveBeenCalledTimes(2);
    expect(await Briefing.countDocuments()).toBe(1);
  });

  it('retains an explicit opt-out and permits only an explicit connection test', async () => {
    const { user, sources } = await account(); await articles(user.id, sources);
    await User.updateOne({ _id: user.id }, { $set: { briefingsEnabled: false }, $inc: { llmRevision: 1 } });
    await expect(requestRun(user.id, 'scheduled')).rejects.toMatchObject({ code: 'briefings_disabled' });
    await runBriefings((await requestRun(user.id, 'test')).id);
    expect(llm.testConnection).toHaveBeenCalledTimes(1); expect(llm.requestJson).not.toHaveBeenCalled();
    expect(buildBriefingSettings((await User.findById(user.id))!)).toMatchObject({ enabled: false, active: false, validation: 'valid' });
  });

  it('pauses rejected credentials and explicitly retests them', async () => {
    const { user } = await account();
    llm.testConnection.mockRejectedValueOnce(new SummarizeError('invalid_api_key', 'Rejected key', false));
    await runBriefings((await requestRun(user.id, 'manual')).id);
    await runBriefings((await requestRun(user.id, 'scheduled')).id);
    expect(llm.testConnection).toHaveBeenCalledTimes(1);
    await runBriefings((await requestRun(user.id, 'test')).id);
    expect(llm.testConnection).toHaveBeenCalledTimes(2);
    expect(buildBriefingSettings((await User.findById(user.id))!).active).toBe(true);
  });

  it('does not validate replacement credentials with a stale connection-test response', async () => {
    const { user } = await account();
    llm.testConnection.mockImplementationOnce(async () => {
      await User.updateOne({ _id: user.id }, { $inc: { llmRevision: 1 } }); return 'max_tokens';
    });
    expect(await runBriefings((await requestRun(user.id, 'manual')).id)).toBe(true);
    expect(buildBriefingSettings((await User.findById(user.id))!).validation).toBe('untested');
    expect(llm.requestJson).not.toHaveBeenCalled();
  });

  it('stops after disabling during classification without calling generation', async () => {
    const { user, sources } = await account(); await articles(user.id, sources);
    llm.requestJson.mockImplementationOnce(async (_provider, _prompt, input) => {
      await User.updateOne({ _id: user.id }, { $set: { briefingsEnabled: false } });
      return { groups: [{ subject: 'Topic', articleIds: input.map((i: TitleInput) => i.id) }], vague: [], promotional: [] };
    });
    const run = await requestRun(user.id, 'manual'); await runBriefings(run.id);
    expect(llm.requestJson).toHaveBeenCalledTimes(1); expect(await Briefing.countDocuments()).toBe(0);
    expect((await BriefingRun.findById(run.id))?.status).toBe('stopped');
  });

  it('may save an in-flight summary after disabling, but starts no further paid call', async () => {
    const { user, sources } = await account(); await articles(user.id, sources);
    llm.requestJson.mockImplementation(async (_provider, prompt, input) => {
      if (prompt === CLASSIFY_PROMPT) return { groups: [{ subject: 'Topic', articleIds: input.map((i: TitleInput) => i.id) }], vague: [], promotional: [] };
      await User.updateOne({ _id: user.id }, { $set: { briefingsEnabled: false } }); return summary(input.articles);
    });
    await runBriefings((await requestRun(user.id, 'manual')).id);
    expect(await Briefing.countDocuments()).toBe(1); expect(llm.requestJson).toHaveBeenCalledTimes(2);
  });

  it('recovers saved briefings and bucket decisions without another AI call', async () => {
    const { user, sources } = await account(); const rows = await articles(user.id, sources, ['A', 'B', 'Vague']);
    await saveValidation(user, providerFingerprint(user), { status: 'valid' });
    const articleData = rows.slice(0, 2).map((e, i) => ({ entryId: e.id, sourceId: String(e.sourceId), sourceTitle: sources[i].title, title: e.title, url: e.url, text }));
    const saved = await Briefing.create({ userId: user.id, articleIds: articleData.map((a) => a.entryId), subject: 'Topic', ...summary(articleData), articles: articleData, provider: 'custom', model: 'test', generatedAt: new Date() });
    await BriefingRun.create({ userId: user.id, trigger: 'scheduled', active: false, status: 'interrupted', classification: { groups: [], vague: [rows[2].id], promotional: [] } });
    await reconcileMarkers(user.id);
    expect(await Entry.countDocuments({ briefedAt: { $ne: null } })).toBe(3);
    expect((await Briefing.findById(saved.id))?.markersApplied).toBe(true);
    await runBriefings((await requestRun(user.id, 'manual')).id);
    expect(llm.requestJson).not.toHaveBeenCalled(); expect(llm.testConnection).not.toHaveBeenCalled();
    await expect(Briefing.create({ ...saved.toObject(), _id: undefined })).rejects.toMatchObject({ code: 11000 });
  });

  it('expires an interrupted run without replaying its paid calls', async () => {
    const { user } = await account();
    const old = await BriefingRun.create({ userId: user.id, trigger: 'manual', status: 'running', leaseUntil: new Date(Date.now() - 1000) });
    const next = await requestRun(user.id, 'manual');
    expect(next.id).not.toBe(old.id); expect((await BriefingRun.findById(old.id))?.status).toBe('interrupted');
    expect(llm.requestJson).not.toHaveBeenCalled();
  });

  it('scopes reads and read updates to the account and preserves article read state', async () => {
    const { user, sources } = await account(); await articles(user.id, sources);
    const foreign = await account();
    await runBriefings((await requestRun(user.id, 'manual')).id);
    const saved = (await Briefing.findOne({ userId: user.id }))!;
    await expect(invoke(getBriefing, { userId: foreign.user.id, params: { id: saved.id } })).rejects.toMatchObject({ status: 404 });
    await expect(invoke(setBriefingRead, { userId: foreign.user.id, params: { id: saved.id }, body: { isRead: true } })).rejects.toMatchObject({ status: 404 });
    await invoke(setBriefingRead, { userId: user.id, params: { id: saved.id }, body: { isRead: true } });
    expect(await ReadReceipt.countDocuments()).toBe(0);
    const unread = await invoke(listBriefings, { userId: user.id, query: { unread: '1' } });
    expect(unread.json.mock.calls[0][0].items).toEqual([]);
    const other = await invoke(listBriefings, { userId: foreign.user.id, query: {} });
    expect(other.json.mock.calls[0][0].items).toEqual([]);
    const status = await invoke(getBriefingStatus, { userId: foreign.user.id });
    expect(status.json.mock.calls[0][0]).toMatchObject({ unreadCount: 0, run: null });
    await Source.deleteMany({ userId: user.id });
    const preserved = await invoke(getBriefing, { userId: user.id, params: { id: saved.id } });
    expect(preserved.json.mock.calls[0][0].articles[0].sourceTitle).toBe('Source 0');
  });
  it('keeps one six-hour schedule across initialization and manual generation', async () => {
    const { default: Agenda } = await import('agenda');
    const { once } = await import('node:events');
    const { initBriefingScheduler, detachBriefingScheduler, enqueueBriefings, nextBriefingRunAt } = await import('../src/services/briefings/scheduler.js');
    const url = new URL(mongoUrl!); url.pathname = `/${mongoose.connection.name}`;
    const agenda = new Agenda({ db: { address: url.toString(), collection: 'agenda_test_jobs' } });
    await once(agenda, 'ready');
    try {
      await initBriefingScheduler(agenda);
      const jobs = await agenda.jobs({ name: 'briefings-dispatch' });
      expect(jobs).toHaveLength(1); expect(jobs[0].attrs.repeatInterval).toBe('6 hours');
      const next = new Date(Date.now() + 6 * 60 * 60_000);
      jobs[0].schedule(next); await jobs[0].save();
      await initBriefingScheduler(agenda);
      expect(await nextBriefingRunAt()).toEqual(next);
      const { user } = await account();
      const first = await enqueueBriefings(user.id, 'manual');
      expect(await enqueueBriefings(user.id, 'enabled')).toBe(first);
      expect(await nextBriefingRunAt()).toEqual(next);
      expect(await agenda.jobs({ name: 'briefings-dispatch' })).toHaveLength(1);
      expect(llm.requestJson).not.toHaveBeenCalled();
    } finally { detachBriefingScheduler(); await agenda.close({ force: true }); }
  });

  it('does not invalidate or regenerate for an unchanged provider configuration', async () => {
    const { user } = await account();
    await saveValidation(user, providerFingerprint(user), { status: 'valid' });
    await invoke(selectLlmProvider, { userId: user.id, body: { provider: 'custom' } });
    await invoke(upsertLlmCredential, { userId: user.id, params: { provider: 'custom' }, body: { model: 'test', baseUrl: 'https://llm.example/v1' } });
    expect((await User.findById(user.id))?.llmRevision).toBe(0);
    expect(buildBriefingSettings((await User.findById(user.id))!).active).toBe(true);
    expect(await BriefingRun.countDocuments()).toBe(0);
    expect(llm.testConnection).not.toHaveBeenCalled();
  });

});
