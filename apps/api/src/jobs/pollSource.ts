import RssParser from 'rss-parser';
import { decodeHTML } from 'entities';
import { Source } from '../models/source.js';
import { Entry } from '../models/entry.js';
import { pickFeedImage, type MediaRssNode } from '../services/feedImage.js';

// Fields rss-parser doesn't surface by default. `content:encoded` is the full-body
// convention many feeds use; the two Media RSS tags are where feeds put their hero
// image (keepArray: an item can carry several, e.g. one per size).
interface FeedItemExtras {
  /** Atom entries identify themselves with <id>, not <guid>. */
  id?: string;
  'content:encoded'?: string;
  mediaContent?: MediaRssNode[];
  mediaThumbnail?: MediaRssNode[];
}

const parser = new RssParser<Record<string, unknown>, FeedItemExtras>({
  timeout: 15_000,
  customFields: {
    item: [
      ['media:content', 'mediaContent', { keepArray: true }],
      ['media:thumbnail', 'mediaThumbnail', { keepArray: true }],
    ],
  },
});

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function pollSource(
  sourceId: string,
): Promise<{ inserted: number; insertedIds: string[] }> {
  const source = await Source.findById(sourceId);
  if (!source) {
    return { inserted: 0, insertedIds: [] };
  }

  const headers: Record<string, string> = {};
  if (source.etag) headers['If-None-Match'] = source.etag;
  if (source.lastModified) headers['If-Modified-Since'] = source.lastModified;

  const res = await fetch(source.feedUrl, { headers });
  if (res.status === 304) {
    source.lastPolledAt = new Date();
    await source.save();
    return { inserted: 0, insertedIds: [] };
  }
  if (!res.ok) {
    source.lastPolledAt = new Date();
    await source.save();
    throw new Error(`feed responded ${res.status}`);
  }

  const xml = await res.text();
  const feed = await parser.parseString(xml);

  const newEtag = res.headers.get('etag');
  const newLastModified = res.headers.get('last-modified');
  if (newEtag) source.etag = newEtag;
  if (newLastModified) source.lastModified = newLastModified;
  source.lastPolledAt = new Date();
  if (feed.title && feed.title !== source.title && !source.titleOverridden) {
    source.title = feed.title.slice(0, 200);
  }
  if (feed.link && !source.siteUrl) source.siteUrl = feed.link;

  let inserted = 0;
  const insertedIds: string[] = [];
  for (const item of feed.items) {
    const guid = item.guid ?? item.id ?? item.link;
    if (!guid || !item.link || !item.title) continue;
    // rss-parser's XML decode leaves double-escaped titles (e.g. a CMS that already
    // HTML-escaped, then a feed generator that escaped again) as literal entity text
    // like "&amp;#8217;" — decode once more so the title stores the real glyph.
    const title = decodeHTML(item.title).slice(0, 500);
    const publishedAt = item.isoDate
      ? new Date(item.isoDate)
      : item.pubDate
        ? new Date(item.pubDate)
        : new Date();
    const description =
      (item.contentSnippet ?? item.summary ?? item.content ?? '').toString().slice(0, 1000) || null;
    // Capture the feed-provided HTML body so processEntry has a fallback if every
    // paywall-bypass strategy fails. rss-parser surfaces full content via `content` or
    // `content:encoded` (depending on feed shape); fall back to summary.
    const feedHtmlSource = item['content:encoded'] ?? item.content ?? item.summary ?? null;
    const rawHtml = feedHtmlSource
      ? `<!doctype html><html><head><title>${escapeHtml(title)}</title></head><body><article>${feedHtmlSource}</article></body></html>`.slice(
          0,
          200_000,
        )
      : null;
    // Whatever illustration the feed itself carries, so the card has an image from the
    // moment it appears rather than after the bypass chain reaches the article page.
    // processEntry upgrades it to the page's og:image when there is one.
    const feedImage = pickFeedImage(item, feedHtmlSource);

    const result = await Entry.updateOne(
      { sourceId: source._id, guid },
      {
        $setOnInsert: {
          userId: source.userId,
          sourceId: source._id,
          guid,
          url: item.link,
          title,
          publishedAt,
          description,
          rawHtml,
          image: feedImage,
          processingState: 'pending',
        },
      },
      { upsert: true },
    );
    if (result.upsertedCount && result.upsertedCount > 0) {
      inserted++;
      if (result.upsertedId) insertedIds.push(String(result.upsertedId));
      continue;
    }

    if (feedImage) {
      // Existing entries with no illustration (the page had no og:image, or the entry
      // predates feed-image capture) adopt the feed's. Point lookup on the unique
      // {sourceId, guid} index; a no-op once `image` is set.
      await Entry.updateOne({ sourceId: source._id, guid, image: null }, { $set: { image: feedImage } });
    }
    if (rawHtml) {
      // Backfill rawHtml on existing entries that lack it (predate the feed-fallback
      // logic). If the entry was previously `failed`, transition it back to `pending`
      // and re-enqueue so processEntry can use the freshly-backfilled feed content.
      const previous = await Entry.findOneAndUpdate(
        {
          sourceId: source._id,
          guid,
          $or: [{ rawHtml: null }, { rawHtml: '' }, { rawHtml: { $exists: false } }],
        },
        [
          {
            $set: {
              rawHtml,
              processingState: {
                $cond: [
                  { $eq: ['$processingState', 'failed'] },
                  'pending',
                  '$processingState',
                ],
              },
              error: {
                $cond: [{ $eq: ['$processingState', 'failed'] }, null, '$error'],
              },
            },
          },
        ],
        { new: false, projection: '_id processingState' },
      );
      if (previous?.processingState === 'failed') {
        // Re-enqueue this entry so processEntry runs against the backfilled rawHtml.
        insertedIds.push(String(previous._id));
      }
    }
  }

  await source.save();
  return { inserted, insertedIds };
}
