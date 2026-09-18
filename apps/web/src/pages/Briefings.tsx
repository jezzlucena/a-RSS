import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Briefing } from '@a-rss/shared';
import { isBriefingRunActive, useBriefingsStore, type BriefingsView } from '@/stores/briefings';

export default function BriefingsPage() {
  const { view, unread, items, articles, cursor, status, loading, submitting, error, select, load, refreshStatus, generate } = useBriefingsStore();
  useEffect(() => { void load(); void refreshStatus(); }, [view, unread, load, refreshStatus]);
  const busy = submitting || isBriefingRunActive(status);
  const settings = status?.settings;
  const canGenerate = settings?.enabled && settings.configured && !(settings.validation === 'invalid' && !settings.error?.retryable);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-4">
        <div><p className="font-mono text-chip uppercase text-muted">Across your sources</p><h1 className="font-display text-4xl">Briefings</h1></div>
        <div className="flex gap-3 font-mono text-chip uppercase">
          <button onClick={() => { void load(); void refreshStatus(); }} disabled={loading}>Refresh</button>
          <button className="border border-ink px-3 py-2 disabled:opacity-40" disabled={busy || !canGenerate} onClick={() => void generate()}>{busy ? 'Working…' : 'Generate now'}</button>
        </div>
      </div>
      <div className="text-sm text-muted" role="status">
        {isBriefingRunActive(status) ? `Working on ${status?.run?.phase}…` : status?.run?.finishedAt ? `Last run ${new Date(status.run.finishedAt).toLocaleString()}: ${status.run.counts.created} briefings, ${status.run.counts.deferred} groups deferred, ${status.run.counts.failed} failed.` : 'No Briefings runs yet.'}
        {status?.nextRunAt && <span> Next scheduled run: {new Date(status.nextRunAt).toLocaleString()}.</span>}
        {!settings?.active && <p>{settings?.enabled === false ? 'Generation is off. Your saved history is still available.' : 'A verified server-side AI connection is required.'} <Link className="underline" to="/settings">Settings</Link></p>}
        <p>AI generation runs every six hours and may incur provider charges. Generate now also uses your provider.</p>
      </div>
      {(error || status?.run?.error) && <p role="alert" className="text-sm text-vermilion">{error ?? status?.run?.error?.message}</p>}
      <div className="flex flex-wrap items-center gap-4 border-b border-rule pb-3">
        {(['briefings', 'vague', 'promotional'] as BriefingsView[]).map((tab) => (
          <button key={tab} aria-pressed={view === tab} onClick={() => select(tab)} className={`font-mono text-chip uppercase ${view === tab ? 'text-vermilion underline underline-offset-4' : 'text-muted'}`}>
            {tab}{tab === 'vague' && status ? ` (${status.vagueCount})` : tab === 'promotional' && status ? ` (${status.promotionalCount})` : ''}
          </button>
        ))}
        {view === 'briefings' && <label className="ml-auto flex gap-2 text-sm"><input type="checkbox" checked={unread} onChange={(e) => select(view, e.target.checked)} />Unread only ({status?.unreadCount ?? 0})</label>}
      </div>
      {view === 'briefings' ? <div>{items.map((item) => <BriefingCard key={item.id} briefing={item} />)}</div> : (
        <div>{articles.map((article) => <article key={article.entryId} className="space-y-2 border-b border-rule py-5">
          <p className="font-mono text-chip uppercase text-muted">{article.sourceTitle} · Received {new Date(article.receivedAt).toLocaleDateString()}</p>
          <a href={article.url} target="_blank" rel="noopener noreferrer" className="font-display text-xl hover:text-vermilion">{article.title}</a>
          <p><a href={article.url} target="_blank" rel="noopener noreferrer" className="text-sm underline">Open publisher article ↗</a></p>
        </article>)}</div>
      )}
      {!loading && !(view === 'briefings' ? items.length : articles.length) && <p className="py-8 text-muted">{view === 'briefings' ? 'No briefings here yet. Matching coverage from at least two feeds will appear after generation.' : `No ${view} articles classified yet.`}</p>}
      {loading && <p role="status" className="text-muted">Loading…</p>}
      {cursor && <button className="border border-ink px-4 py-2 font-mono text-chip uppercase" disabled={loading} onClick={() => void load(true)}>Load more</button>}
    </div>
  );
}

function BriefingCard({ briefing }: { briefing: Briefing }) {
  const [expanded, setExpanded] = useState(false);
  const manuallyUnread = useRef(false);
  const setRead = useBriefingsStore((s) => s.setRead);
  const sourceCount = new Set(briefing.articles.map((a) => a.sourceId)).size;
  const toggle = () => {
    if (expanded && !briefing.isRead && !manuallyUnread.current) void setRead(briefing.id, true);
    if (!expanded) manuallyUnread.current = false;
    setExpanded(!expanded);
  };
  return (
    <article className="border-b-2 border-rule py-6">
      <div className="mb-2 flex items-center justify-between gap-4 font-mono text-chip uppercase text-muted">
        <span>{sourceCount} sources · {new Date(briefing.generatedAt).toLocaleString()}</span>
        <button aria-label={briefing.isRead ? 'Mark briefing unread' : 'Mark briefing read'} onClick={() => { manuallyUnread.current = briefing.isRead; void setRead(briefing.id, !briefing.isRead); }}>{briefing.isRead ? 'Read ✓' : 'Unread ○'}</button>
      </div>
      <button onClick={toggle} aria-expanded={expanded} className={`w-full text-left font-display text-2xl ${briefing.isRead ? 'text-muted' : 'text-ink'}`}>{briefing.title}</button>
      {expanded && <div className="mt-5 space-y-5">
        <p className="leading-relaxed">{briefing.paragraph}</p>
        <ul className="space-y-4 pl-5 list-disc">
          {briefing.bullets.map((bullet, i) => {
            const source = briefing.articles.find((a) => a.entryId === bullet.entryId);
            return <li key={i} className="leading-relaxed">{bullet.text}{source && <> <a href={source.url} target="_blank" rel="noopener noreferrer" aria-label={`Source: ${source.sourceTitle} — ${source.title}`} className="inline-flex rounded-full border border-rule px-2 py-0.5 align-baseline font-mono text-chip text-vermilion hover:border-vermilion">{source.sourceTitle} ↗</a></>}</li>;
          })}
        </ul>
        <details className="text-sm text-muted"><summary className="cursor-pointer">All {briefing.articles.length} articles</summary><ul className="mt-3 space-y-2">{briefing.articles.map((a) => <li key={a.entryId}><a href={a.url} target="_blank" rel="noopener noreferrer" className="underline">{a.title}</a> · {a.sourceTitle}</li>)}</ul></details>
      </div>}
    </article>
  );
}
