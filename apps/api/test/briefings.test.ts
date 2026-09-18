import { describe, it, expect } from 'vitest';
import { batchTitles, compactTitles, parseClassification, parseTitleClassification, parseBriefing, boundArticleText, type ArticleInput } from '../src/services/briefings/prompts.js';
import { candidateFilter, reconcileGroups, WINDOW_MS } from '../src/services/briefings/runs.js';
import { briefingCursorFilter, encodeBriefingCursor } from '../src/controllers/briefings.js';
import { User } from '../src/models/user.js';
import { buildBriefingSettings, providerFingerprint } from '../src/services/briefings/settings.js';

const titles = [{ id: 'a', title: 'Launch' }, { id: 'b', title: 'Launch details' }, { id: 'c', title: 'Something else' }];
const article = (entryId: string, sourceId: string, length = 1000): ArticleInput => ({ entryId, sourceId, title: 'News', sourceTitle: sourceId, url: 'https://example.com/story', text: 'x'.repeat(length) });
const output = (ids = ['a', 'b', 'c']) => ({ title: 'Launch', paragraph: 'Two sources cover the launch.', bullets: ids.map((entryId, i) => ({ text: `Supported point ${i}`, entryId })) });

describe('Briefings classification', () => {
  it('preserves singletons, buckets, and omitted IDs without inventing assignments', () => {
    expect(parseClassification({ groups: [{ subject: 'Launch', articleIds: ['a'] }], vague: ['b'], promotional: [] }, titles)).toEqual({ groups: [{ subject: 'Launch', articleIds: ['a'] }], vague: ['b'], promotional: [] });
  });
  it.each([
    { groups: [{ subject: 'Topic', articleIds: ['other-user'] }], vague: [], promotional: [] },
    { groups: [{ subject: 'Topic', articleIds: ['a', 'b'] }], vague: ['a'], promotional: [] },
    { groups: [], vague: ['a', 'a'], promotional: [] },
    { groups: [{ subject: 'Topic', articleIds: [] }], vague: [], promotional: [] },
  ])('rejects malformed, fabricated, or multiply assigned IDs', (value) => {
    expect(() => parseClassification(value, titles)).toThrow();
  });
  it('requires reconciliation to preserve every existing topic', () => {
    expect(() => parseClassification({ groups: [{ subject: 'Topic', articleIds: ['a'] }], vague: [], promotional: [] }, titles, true)).toThrow();
  });
  it('uses short wire IDs and restores singleton subjects from the original titles', () => {
    expect(compactTitles(titles)).toEqual([{ id: '1', title: 'Launch' }, { id: '2', title: 'Launch details' }, { id: '3', title: 'Something else' }]);
    expect(parseTitleClassification({ groups: [], singletons: ['1'], vague: ['2'], promotional: [] }, titles)).toEqual({
      groups: [{ subject: 'Launch', articleIds: ['a'] }], vague: ['b'], promotional: [],
    });
    expect(parseTitleClassification({ groups: [{ subject: 'Launch', articleIds: ['1', '2'] }], vague: [], promotional: [] }, titles, true)).toEqual({
      groups: [{ subject: 'Launch', articleIds: ['a', 'b'] }, { subject: 'Something else', articleIds: ['c'] }], vague: [], promotional: [],
    });
  });
  it.each([
    { groups: [], singletons: ['4'], vague: [], promotional: [] },
    { groups: [], singletons: ['1', '1'], vague: [], promotional: [] },
    { groups: [{ subject: 'Topic', articleIds: ['1', '2'] }], singletons: ['2'], vague: [], promotional: [] },
    { groups: [], singletons: ['1'], vague: ['1'], promotional: [] },
    { groups: [], singletons: ['a'], vague: [], promotional: [] },
  ])('rejects fabricated or duplicate compact IDs, including singleton assignments', (value) => {
    expect(() => parseTitleClassification(value, titles)).toThrow();
  });
  it('does not allow reconciliation to reclassify existing topics into buckets', () => {
    expect(() => parseTitleClassification({ groups: [], vague: ['1'], promotional: [] }, titles, true)).toThrow();
  });
  it('bounds both title count and serialized character count', () => {
    const input = Array.from({ length: 301 }, (_, i) => ({ id: String(i), title: 'x'.repeat(500) }));
    const batches = batchTitles(input);
    expect(batches.flat()).toEqual(input);
    for (const batch of batches) { expect(batch.length).toBeLessThanOrEqual(40); expect(JSON.stringify(batch).length).toBeLessThanOrEqual(8_000); }
  });
  it('merges matching subjects across the first and last batches, including singletons', async () => {
    const groups = Array.from({ length: 151 }, (_, i) => ({ subject: `Subject ${i}`, articleIds: [`article-${i}`] }));
    let calls = 0;
    const merged = await reconcileGroups(groups, async (input) => {
      calls++;
      expect(input.length).toBeLessThanOrEqual(100);
      expect(JSON.stringify(input).length).toBeLessThanOrEqual(12_000);
      const common = input.filter((i) => ['Subject 0', 'Subject 150'].includes(i.title));
      return { groups: [
        ...(common.length > 1 ? [{ subject: 'Shared event', articleIds: common.map((i) => i.id) }] : []),
      ], vague: [], promotional: [] };
    });
    expect(calls).toBeGreaterThan(1);
    expect(merged.find((g) => g.articleIds.includes('article-0'))?.articleIds).toEqual(['article-0', 'article-150']);
    expect(merged.flatMap((g) => g.articleIds)).toHaveLength(151);
  });
  it('preserves prior groups when an individual merge request fails', async () => {
    const groups = [{ subject: 'Launch', articleIds: ['a', 'b'] }, { subject: 'Unrelated', articleIds: ['c'] }];
    const failed: string[][] = [];
    const merged = await reconcileGroups(groups, async () => { throw new Error('Timeout'); }, async (_err, ids) => { failed.push(ids); });
    expect(merged).toEqual(groups);
    expect(failed).toEqual([['a', 'b', 'c']]);
  });
});

describe('Briefing content and citations', () => {
  it('requires three distinct feeds when available', () => {
    const articles = [article('a', 'one'), article('b', 'two'), article('c', 'three')];
    expect(parseBriefing(output(), articles).bullets).toHaveLength(3);
    expect(() => parseBriefing(output(['a', 'b', 'a']), articles)).toThrow();
  });
  it('allows repeated sources with two feeds, but requires both', () => {
    const articles = [article('a', 'one'), article('b', 'two')];
    expect(parseBriefing(output(['a', 'b', 'a']), articles).bullets).toHaveLength(3);
    expect(() => parseBriefing(output(['a', 'a', 'a']), articles)).toThrow();
  });
  it('rejects unknown citations, a single feed, incorrect bullet count and identical copy', () => {
    const articles = [article('a', 'one'), article('b', 'two')];
    expect(() => parseBriefing(output(['a', 'b', 'foreign']), articles)).toThrow();
    expect(() => parseBriefing(output(['a', 'b', 'a']), [article('a', 'one'), article('b', 'one')])).toThrow();
    expect(() => parseBriefing(output(['a', 'b']), articles)).toThrow();
    const duplicate = output(['a', 'b', 'a']); duplicate.bullets.forEach((b) => b.text = 'Repeated claim');
    expect(() => parseBriefing(duplicate, articles)).toThrow();
  });
  it('waits for every body and never silently omits oversized groups', () => {
    expect(boundArticleText([article('a', 'one'), article('b', 'two', 199)])).toBeNull();
    expect(boundArticleText(Array.from({ length: 301 }, (_, i) => article(String(i), String(i))))).toBeNull();
  });
  it('distributes the body budget fairly, preserving short articles', () => {
    const inputs = [article('short', 's', 200), ...Array.from({ length: 10 }, (_, i) => article(String(i), String(i), 20000))];
    const result = boundArticleText(inputs)!;
    expect(result.map((a) => a.entryId)).toEqual(inputs.map((a) => a.entryId));
    expect(result[0].text).toHaveLength(200);
    expect(result.reduce((sum, a) => sum + a.text.length, 0)).toBeLessThanOrEqual(60_000);
    expect(result.every((a) => a.text.length >= 200 && a.text.length <= 12_000)).toBe(true);
  });
});

describe('Eligibility and compatibility', () => {
  it('uses receipt time, null-compatible legacy markers, and excludes read article IDs', () => {
    const now = new Date('2026-09-17T12:00:00Z');
    expect(candidateFilter('user', now)).toEqual({ userId: 'user', dismissedAt: null, briefedAt: null, createdAt: { $gte: new Date(now.getTime() - WINDOW_MS), $lte: now } });
    expect(candidateFilter('user', now, ['read-article'])).toMatchObject({ _id: { $nin: ['read-article'] } });
  });
  it('keeps opt-out separate from credentials and rejects stale validation fingerprints', () => {
    const user = new User({ email: 'test@example.com', llm: { provider: 'custom', credentials: { custom: { model: 'test', baseUrl: 'http://localhost:1234/v1' } } } });
    expect(buildBriefingSettings(user)).toMatchObject({ enabled: true, active: false, configured: true, validation: 'untested' });
    user.briefingValidation = { fingerprint: providerFingerprint(user), checkedAt: new Date(), status: 'valid', tokenParameter: 'max_tokens', error: null };
    expect(buildBriefingSettings(user).active).toBe(true);
    user.briefingsEnabled = false;
    expect(buildBriefingSettings(user)).toMatchObject({ enabled: false, active: false, validation: 'valid' });
    user.llmRevision++;
    expect(buildBriefingSettings(user)).toMatchObject({ enabled: false, validation: 'untested' });
  });
  it('uses stable keyset cursors and rejects malformed ones', () => {
    const date = new Date('2026-09-17T12:00:00Z'); const id = '65fffa1a2c5b9f0001a1b2c3';
    const filter = briefingCursorFilter(encodeBriefingCursor(date, id), 'generatedAt');
    expect(filter.$or).toHaveLength(2);
    expect(() => briefingCursorFilter('garbage', 'generatedAt')).toThrow();
  });
});
