import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pollSource } from '../src/jobs/pollSource.js';
import { Source } from '../src/models/source.js';
import { Entry } from '../src/models/entry.js';
import { serializeSource } from '../src/services/serializers.js';

const sourceId = '65fffa1a2c5b9f0001a1b2c3';
const entryId = '65fffa1a2c5b9f0001a1b2c4';
const source = () => Source.hydrate({
  _id: sourceId,
  userId: '65fffa1a2c5b9f0001a1b2c5',
  feedUrl: 'https://example.com/feed.xml',
  title: 'Example',
  etag: 'old-etag',
  lastModified: 'Thu, 17 Sep 2026 10:00:00 GMT',
  // Legacy documents may still contain an adaptive interval; it is ignored.
  pollIntervalMs: 5 * 60_000,
});
const feed = (items = '') => `<?xml version="1.0"?>
  <rss version="2.0"><channel><title>Example</title>
  <link>https://example.com</link><description>Example feed</description>
  ${items}</channel></rss>`;

beforeEach(() => vi.stubGlobal('fetch', vi.fn()));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('pollSource', () => {
  it('skips a source deleted after its poll was queued', async () => {
    vi.spyOn(Source, 'findById').mockResolvedValue(null);
    expect(await pollSource(sourceId)).toEqual({ inserted: 0, insertedIds: [] });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps conditional GETs and records an unchanged feed without adapting its interval', async () => {
    const s = source();
    vi.spyOn(Source, 'findById').mockResolvedValue(s);
    const save = vi.spyOn(s, 'save').mockResolvedValue(s);
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 304 }));

    expect(await pollSource(sourceId)).toEqual({ inserted: 0, insertedIds: [] });
    expect(fetch).toHaveBeenCalledWith(s.feedUrl, {
      headers: { 'If-None-Match': s.etag, 'If-Modified-Since': s.lastModified },
    });
    expect(save).toHaveBeenCalledOnce();
    expect(s.lastPolledAt).toBeInstanceOf(Date);
    expect(serializeSource(s).pollIntervalMs).toBe(30 * 60_000);
  });

  it.each([false, true])('returns processing work with new entries = %s and always reports 30 minutes', async (hasEntries) => {
    const s = source();
    vi.spyOn(Source, 'findById').mockResolvedValue(s);
    vi.spyOn(s, 'save').mockResolvedValue(s);
    const upsert = vi.spyOn(Entry, 'updateOne').mockResolvedValue({
      acknowledged: true, matchedCount: 0, modifiedCount: 0,
      upsertedCount: 1, upsertedId: new Entry({ _id: entryId })._id,
    });
    const item = '<item><guid>story-1</guid><title>Story</title><link>https://example.com/story</link></item>';
    vi.mocked(fetch).mockResolvedValue(new Response(feed(hasEntries ? item : ''), {
      headers: { etag: 'new-etag' },
    }));

    expect(await pollSource(sourceId)).toEqual({
      inserted: hasEntries ? 1 : 0, insertedIds: hasEntries ? [entryId] : [],
    });
    expect(upsert).toHaveBeenCalledTimes(hasEntries ? 1 : 0);
    expect(s.etag).toBe('new-etag');
    expect(serializeSource(s).pollIntervalMs).toBe(30 * 60_000);
  });

  it('records HTTP failure without changing the fixed interval', async () => {
    const s = source();
    vi.spyOn(Source, 'findById').mockResolvedValue(s);
    const save = vi.spyOn(s, 'save').mockResolvedValue(s);
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 503 }));

    await expect(pollSource(sourceId)).rejects.toThrow('feed responded 503');
    expect(save).toHaveBeenCalledOnce();
    expect(s.lastPolledAt).toBeInstanceOf(Date);
    expect(serializeSource(s).pollIntervalMs).toBe(30 * 60_000);
  });
});
