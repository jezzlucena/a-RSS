import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ArticleBlock, ArticleSpan, EntryDetail } from '@a-rss/shared';
import { api } from '@/lib/api';
import { partialSummary, streamSummary, type PartialSummary } from '@/lib/summaryStream';
import { revealSummary, summaryLength, useTypewriter } from '@/lib/typewriter';
import { timeAgo } from '@/lib/timeAgo';
import { articleScript, summaryScript } from '@/lib/readAloud';
import { ReadAloudButton } from '@/components/ReadAloudButton';
import { useAuthStore, activeLlmProvider } from '@/stores/auth';

export default function EntryDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [entry, setEntry] = useState<EntryDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [togglingRead, setTogglingRead] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [partialText, setPartialText] = useState('');
  const providerLabel = useAuthStore((s) => activeLlmProvider(s.me)?.shortLabel ?? 'the model');

  // Same typewriter arrangement as the feed card (see EntryCard in Feed.tsx). It lives up
  // here because hooks must run before the early returns below.
  const streamed = summarizing && partialText ? partialSummary(partialText) : null;
  const full: PartialSummary | null = entry?.summary
    ? { intro: entry.summary.intro, bullets: entry.summary.bullets }
    : streamed;
  const fullLength = full ? summaryLength(full) : 0;
  const revealed = useTypewriter(fullLength, streamed !== null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api<EntryDetail>(`/entries/${id}`)
      .then((data) => {
        if (cancelled) return;
        setEntry(data);
        // Auto-summarize on arrival when the article is fetched but not yet summarized.
        // Idempotent on the server side — already-summarized entries are returned cached.
        if (!data.summary && data.processingState === 'fetched') {
          setSummarizing(true);
          setPartialText('');
          streamSummary(data.id, (text) => { if (!cancelled) setPartialText(text); })
            .then((res) => {
              if (cancelled) return;
              setEntry((prev) =>
                prev
                  ? { ...prev, summary: res.summary, processingState: res.processingState }
                  : prev,
              );
            })
            .catch(() => {
              // Fall through silently — the full article will still render.
            })
            .finally(() => {
              if (!cancelled) {
                setSummarizing(false);
                setPartialText('');
              }
            });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load entry');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function toggleRead() {
    if (!entry || togglingRead) return;
    const next = !entry.isRead;
    setTogglingRead(true);
    setEntry({ ...entry, isRead: next }); // optimistic
    try {
      await api<{ isRead: boolean }>(`/entries/${entry.id}/read`, {
        method: 'POST',
        body: { read: next },
      });
    } catch (err) {
      setEntry({ ...entry, isRead: !next }); // revert
      setError(err instanceof Error ? err.message : 'Could not update read state');
    } finally {
      setTogglingRead(false);
    }
  }

  if (loading) {
    return (
      <p className="font-mono text-chip uppercase text-muted">Loading entry…</p>
    );
  }

  if (error || !entry) {
    return (
      <div>
        <button
          onClick={() => navigate(-1)}
          className="font-mono text-chip uppercase text-muted hover:text-ink"
        >
          ← Back
        </button>
        <p
          role="alert"
          className="mt-6 border-l-2 border-vermilion pl-3 text-sm text-vermilion-deep"
        >
          {error ?? 'Entry not found.'}
        </p>
      </div>
    );
  }

  const typing = revealed < fullLength;
  const shown = full ? revealSummary(full, revealed) : null;
  const intro = shown?.intro ?? null;
  const bullets = shown && shown.bullets.length > 0 ? shown.bullets : undefined;
  const articleText = entry.articleText?.trim() || null;

  return (
    <article className="mx-auto max-w-3xl">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          onClick={() => navigate(-1)}
          className="font-mono text-chip uppercase text-muted hover:text-ink"
        >
          ← Back
        </button>
        <div className="flex items-center gap-4">
          <button
            onClick={() => void toggleRead()}
            disabled={togglingRead}
            className="border border-ink px-3 py-1.5 font-mono text-chip uppercase text-ink transition-colors hover:bg-ink hover:text-paper disabled:opacity-50"
          >
            {entry.isRead ? 'Mark as unread' : 'Mark as read'}
          </button>
          <Link
            to={`/feed/source/${entry.sourceId}`}
            className="font-mono text-chip uppercase text-muted hover:text-ink"
          >
            {entry.sourceTitle} →
          </Link>
        </div>
      </div>

      {/* Masthead */}
      <header className="mt-10 border-b-2 border-ink pb-8">
        <p className="font-mono text-chip uppercase text-muted">
          <span className="text-ink">{entry.sourceTitle}</span>
          <span className="mx-2 text-rule">·</span>
          {timeAgo(entry.publishedAt)}
          {entry.byline && (
            <>
              <span className="mx-2 text-rule">·</span>
              {entry.byline}
            </>
          )}
        </p>
        <h1 className="font-display text-balance mt-4 text-5xl font-semibold leading-[1.05] tracking-tight">
          {entry.title}
        </h1>
      </header>

      {/* Hero image */}
      {entry.image?.url && (
        <figure className="mt-10">
          <img
            src={entry.image.url}
            alt=""
            className="aspect-[16/9] w-full object-cover ring-1 ring-rule"
          />
        </figure>
      )}

      {/* Intro */}
      {summarizing && !entry.summary && !streamed && (
        <p className="font-mono mt-10 text-chip uppercase text-muted" role="status">
          Summarizing… ({providerLabel} is reading the article)
        </p>
      )}

      {intro && (
        <p className="font-display mt-10 text-xl italic leading-[1.55] text-ink" aria-busy={typing || undefined}>
          {intro}
        </p>
      )}

      {/* Bullets */}
      {bullets && (
        <section className="mt-10" aria-busy={typing || undefined}>
          <h2 className="font-mono text-chip uppercase text-muted">Three bullets</h2>
          <ul className="mt-4 space-y-3">
            {bullets.map((b, i) => (
              <li
                key={i}
                className="grid grid-cols-[1.5em_1fr] items-baseline gap-2 text-lg leading-[1.5] text-ink"
              >
                <span aria-hidden className="font-display text-vermilion">—</span>
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Article body: the formatted blocks when the API has them, otherwise the plain text
          (older servers, or an extraction that kept no structure) with its line breaks. */}
      {articleText && (
        <section className="mt-12 border-t border-rule pt-10">
          <h2 className="font-mono text-chip uppercase text-muted">Full article</h2>
          {entry.articleBlocks && entry.articleBlocks.length > 0 ? (
            <ArticleBody blocks={entry.articleBlocks} />
          ) : (
            <pre className="font-display mt-6 whitespace-pre-wrap break-words text-[17px] leading-[1.65] text-ink">
              {articleText}
            </pre>
          )}
        </section>
      )}

      {!articleText && (
        <p className="mt-12 font-display italic text-muted">
          The article body wasn't extracted. Open the original source below.
        </p>
      )}

      {/* External source */}
      <footer className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-rule pt-6">
        <div className="flex flex-wrap items-center gap-3">
          {/* The page shows the full article, so that's what gets read; the summary only when no body was extracted. */}
          {(articleText || entry.summary) && (
            <ReadAloudButton
              id={`detail:${entry.id}`}
              text={
                articleText
                  ? articleScript(entry.title, articleText)
                  : summaryScript(entry.title, entry.summary?.intro, entry.summary?.bullets ?? [])
              }
              className="inline-flex h-11 w-11 items-center justify-center border border-ink text-ink transition-colors hover:bg-ink hover:text-paper aria-pressed:border-vermilion aria-pressed:text-vermilion aria-pressed:hover:bg-vermilion aria-pressed:hover:text-paper"
            />
          )}
          <a
            href={entry.url}
            target="_blank"
            rel="noopener noreferrer"
            className="border border-ink px-5 py-3 font-mono text-chip uppercase text-ink transition-colors hover:bg-ink hover:text-paper"
          >
            Open at source ↗
          </a>
        </div>
        <span className="font-mono text-chip uppercase text-muted">
          {entry.summary?.model ?? entry.processingState}
        </span>
      </footer>
    </article>
  );
}

/**
 * The article as the API's block model (packages/shared/src/article.ts). Every block and span
 * becomes a React element here, so publisher markup never reaches the page as HTML and the
 * no-`dangerouslySetInnerHTML` rule holds. Links open in a new tab; images are hotlinked from
 * the publisher without a referrer.
 */
function ArticleBody({ blocks }: { blocks: readonly ArticleBlock[] }) {
  return (
    <div className="font-display mt-6 space-y-5 break-words text-[17px] leading-[1.65] text-ink">
      {blocks.map((block, i) => (
        <ArticleBlockView key={i} block={block} />
      ))}
    </div>
  );
}

const HEADING_CLASSES: Record<number, string> = {
  2: 'pt-4 text-2xl font-semibold leading-tight tracking-tight',
  3: 'pt-3 text-xl font-semibold leading-snug tracking-tight',
  4: 'pt-2 text-lg font-semibold leading-snug',
};

function ArticleBlockView({ block }: { block: ArticleBlock }) {
  switch (block.type) {
    case 'paragraph':
      return <p><ArticleSpans spans={block.spans} /></p>;
    case 'heading': {
      // The page's own headings are h1 (title) and h2 (section kickers), so the article's start at h3.
      const Tag = block.level <= 2 ? 'h3' : block.level === 3 ? 'h4' : 'h5';
      return <Tag className={HEADING_CLASSES[block.level] ?? HEADING_CLASSES[4]}><ArticleSpans spans={block.spans} /></Tag>;
    }
    case 'quote':
      return (
        <blockquote className="border-l-2 border-vermilion pl-5 italic text-ink/85">
          <ArticleSpans spans={block.spans} />
        </blockquote>
      );
    case 'list': {
      // Markers are drawn by hand to match the page's dashes; role="list" keeps the list
      // semantics that some screen readers drop once the native marker is gone.
      const List = block.ordered ? 'ol' : 'ul';
      let number = 0;
      return (
        <List role="list" className="space-y-2">
          {block.items.map((item, i) => {
            const marker = block.ordered && item.depth === 0 ? `${(number += 1)}.` : '—';
            return (
              <li key={i} className="flex gap-3" style={{ marginLeft: `${Math.min(item.depth, 4) * 1.5}rem` }}>
                <span aria-hidden="true" className="shrink-0 font-mono text-[0.85em] text-vermilion">{marker}</span>
                <span className="min-w-0"><ArticleSpans spans={item.spans} /></span>
              </li>
            );
          })}
        </List>
      );
    }
    case 'image':
      return <ArticleImage url={block.url} alt={block.alt} caption={block.caption} />;
    case 'code':
      return (
        <pre className="overflow-x-auto border border-rule bg-paper-deep p-4 font-mono text-[13px] leading-relaxed">
          {block.text}
        </pre>
      );
    case 'rule':
      return <hr className="border-rule" />;
    default:
      // A block type from a newer API: skip it rather than break the page.
      return null;
  }
}

function ArticleSpans({ spans }: { spans: readonly ArticleSpan[] }) {
  return (
    <>
      {spans.map((span, i) => {
        let node: ReactNode = span.text;
        if (span.code) node = <code className="bg-paper-deep px-1 font-mono text-[0.85em]">{node}</code>;
        if (span.italic) node = <em>{node}</em>;
        if (span.bold) node = <strong className="font-semibold">{node}</strong>;
        if (span.href) {
          node = (
            <a
              href={span.href}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-vermilion underline-offset-2 hover:text-vermilion"
            >
              {node}
            </a>
          );
        }
        return <Fragment key={i}>{node}</Fragment>;
      })}
    </>
  );
}

/** An illustration from the article. One that fails to load is removed, caption and all. */
function ArticleImage({ url, alt, caption }: { url: string; alt: string | null; caption: string | null }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <figure className="py-2">
      <img
        src={url}
        alt={alt ?? ''}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="max-h-[80vh] max-w-full border border-rule"
      />
      {caption && <figcaption className="mt-2 font-mono text-chip text-muted">{caption}</figcaption>}
    </figure>
  );
}
