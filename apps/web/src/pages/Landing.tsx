import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { useThemeStore } from '@/stores/theme';
import { LEGAL } from '@/lib/legal';
import { easeInOut, requestScrollFrame, segment, useSceneProgress, useScrollStage } from '@/lib/scrollStage';
import { revealSummary, summaryLength } from '@/lib/typewriter';
import '@/styles/landing.css';

// The public front door and the Marketing URL of the App Store listing. Everything that
// moves is driven by scroll position through lib/scrollStage.ts and styles/landing.css;
// this file is content and structure. Claims here are product claims: keep them true to
// what the apps do (the same rule as the Privacy Policy), and say nothing about prices of
// the App Store apps, which this page does not know.

// One link serves iPhone, iPad and Mac: the Mac app is the same App Store record.
const APP_STORE_URL = ((import.meta.env.VITE_APP_STORE_URL as string | undefined) ?? '').trim();
const HAS_APP_STORE = APP_STORE_URL.startsWith('https://');

// The sample story is invented, place and paper included, so no real publisher is quoted.
const SAMPLE = {
  source: 'The Almar Courier',
  title: 'Port Almar votes to bring back its night ferries',
  paragraphs: [
    'PORT ALMAR — After a debate that ran past midnight, fittingly, the city council voted 7 to 2 on Tuesday to restore overnight ferry service across the harbor, ending an eleven-year gap that began when the last night boat was retired to save on crew costs.',
    'Three routes will return in March. Boats are to leave every forty minutes between midnight and five in the morning, linking the old town, the container terminal and the hospital district on the north shore, where the bridge detour adds the better part of an hour to a trip home.',
    'The service is expected to cost $4.2 million a year. Rather than raise fares, the council will pay for it with a new harbor fee on cruise ships, a choice that drew objections from the port authority and applause from the public gallery.',
    'The vote caps a two-year campaign led by night-shift nurses and dock workers, who collected nine thousand signatures and, on several occasions, rowed to council meetings to make the point. “We are a harbor city,” one of them told the chamber. “It should not stop being one at midnight.”',
  ],
  wordsInFull: 1284,
  summary: {
    intro: 'Port Almar’s council voted 7 to 2 to restore overnight ferry service after an eleven-year gap.',
    bullets: [
      'Three routes return in March, with a boat every forty minutes between midnight and five.',
      'The $4.2 million yearly cost comes from a new harbor fee on cruise ships, not from fares.',
      'Night-shift nurses and dock workers led the two-year campaign behind the vote.',
    ],
  },
};
const SUMMARY_LENGTH = summaryLength(SAMPLE.summary);
const SUMMARY_WORDS = [SAMPLE.summary.intro, ...SAMPLE.summary.bullets].join(' ').split(/\s+/).length;

// The phrases the summary is made of, in the order they appear in the article. The scene
// marks each one as the article scrolls past it, so every string here must occur verbatim
// in SAMPLE.paragraphs.
const KEY_PHRASES = [
  'voted 7 to 2 on Tuesday to restore overnight ferry service',
  'an eleven-year gap',
  'Three routes will return in March',
  'every forty minutes between midnight and five',
  '$4.2 million a year',
  'a new harbor fee on cruise ships',
  'night-shift nurses and dock workers',
];

interface ArticleSegment {
  text: string;
  /** Set on a key phrase: how far through the article it sits, 0..1. */
  at?: number;
}

/** The sample article cut into plain runs and key phrases, each phrase with its position. */
function buildArticleSegments(paragraphs: string[], phrases: string[]): ArticleSegment[][] {
  const total = paragraphs.reduce((sum, paragraph) => sum + paragraph.length, 0);
  let before = 0;
  return paragraphs.map((paragraph) => {
    const segments: ArticleSegment[] = [];
    let cursor = 0;
    for (const phrase of phrases) {
      const index = paragraph.indexOf(phrase, cursor);
      if (index < 0) continue;
      if (index > cursor) segments.push({ text: paragraph.slice(cursor, index) });
      segments.push({ text: phrase, at: (before + index) / total });
      cursor = index + phrase.length;
    }
    if (cursor < paragraph.length) segments.push({ text: paragraph.slice(cursor) });
    before += paragraph.length;
    return segments;
  });
}
const ARTICLE_SEGMENTS = buildArticleSegments(SAMPLE.paragraphs, KEY_PHRASES);

const TICKER_TOP = ['One sentence', 'Three bullets', 'The full article underneath', 'Free on the web', 'iPhone Duo', 'iPad', 'Mac', 'Read aloud'];
const TICKER_BOTTOM = ['Your feeds', 'Your AI', 'Your key', 'No ads', 'No trackers', 'Light and dark', 'OPML in, OPML out', 'Every thirty minutes'];

const FEATURES: { glyph: string; title: string; body: string }[] = [
  { glyph: '3', title: 'One sentence, three bullets', body: 'Open a story and the short version is typed out in front of you: a sentence of context, then the three points that matter.' },
  { glyph: '¶', title: 'The whole article, properly set', body: 'a-RSS fetches the article behind the headline and sets it in one clean column, with its headings, quotes, lists and pictures.' },
  { glyph: '✶', title: 'Your AI, your key', body: 'Summarize with Anthropic, OpenAI, Google Gemini, DeepSeek, Qwen, Kimi or any OpenAI-compatible server. Or choose Default and add no key at all.' },
  { glyph: '♪', title: 'Read to you', body: 'Have a summary or a whole article read aloud, in your device’s own voice or in your ElevenLabs voice.' },
  { glyph: '◉', title: 'Written on your device', body: 'On Apple devices with Apple Intelligence, summaries can be written on the device itself and synced to the rest.' },
  { glyph: '⇄', title: 'Feeds in, feeds out', body: 'Add feeds one at a time or import an OPML file. Sort them into categories. Export the list whenever you like.' },
  { glyph: '⌘', title: 'Quick hands', body: 'j, k, m, f and o move you through the feed on the web. On the Mac there is a real toolbar, and ⌘R fetches.' },
  { glyph: '◐', title: 'Day and night editions', body: 'Light, dark, or whatever your system says. The paper changes; the layout does not.' },
];

export default function LandingPage() {
  const rootRef = useRef<HTMLElement>(null);
  useScrollStage(rootRef);

  // A route change keeps the window's scroll position, and this page is far taller than
  // the ones it links to, so start at the top and leave the next page at its top too.
  useEffect(() => {
    window.scrollTo(0, 0);
    const previous = document.title;
    document.title = 'a-RSS · One sentence and three bullets per story';
    return () => {
      document.title = previous;
      window.scrollTo(0, 0);
    };
  }, []);

  return (
    <main ref={rootRef} id="top" className="lp bg-paper text-ink">
      <div className="lp-progress" aria-hidden />
      <SiteHeader />
      <FrontPage />
      <Tickers />
      <TheEdit />
      <InThisEdition />
      <EveryScreen />
      <SmallPrintSetLarge />
      <LastWord />
    </main>
  );
}

const PRIMARY_BUTTON =
  'inline-flex items-center bg-ink px-5 py-3 font-mono text-chip uppercase text-paper transition-colors hover:bg-vermilion-deep focus:bg-vermilion-deep';
const OUTLINE_BUTTON =
  'inline-flex items-center border border-ink px-5 py-3 font-mono text-chip uppercase text-ink transition-colors hover:bg-ink hover:text-paper focus:bg-ink focus:text-paper';
// The same two on an ink band, where paper and ink trade places.
const PRIMARY_BUTTON_ON_INK =
  'inline-flex items-center bg-vermilion px-5 py-3 font-mono text-chip uppercase text-paper transition-colors hover:bg-paper hover:text-ink focus:bg-paper focus:text-ink';
const OUTLINE_BUTTON_ON_INK =
  'inline-flex items-center border border-paper px-5 py-3 font-mono text-chip uppercase text-paper transition-colors hover:bg-paper hover:text-ink focus:bg-paper focus:text-ink';

/** The App Store button, or a plain notice while the listing's address is not configured. */
function AppStoreLink({ className }: { className: string }) {
  if (!HAS_APP_STORE) {
    return <span className={`${className} cursor-default opacity-60`}>Coming soon to the App Store</span>;
  }
  return (
    <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer" className={className}>
      Download on the App Store
    </a>
  );
}

function SiteHeader() {
  const logoSrc = useThemeStore((s) => s.resolved) === 'dark' ? '/logo_dark.svg' : '/logo.svg';
  return (
    <header className="sticky top-0 z-50 flex h-14 items-center gap-4 border-b-2 border-ink bg-paper px-4 sm:px-6">
      <a href="#top" className="flex items-center font-display text-2xl font-semibold tracking-tight">
        <img src={logoSrc} alt="" className="mr-2 h-7 w-7" />
        a<span className="italic text-vermilion">—</span>RSS
      </a>
      <nav aria-label="Account" className="ml-auto flex items-center gap-4">
        <Link to="/auth/login" className="font-mono text-chip uppercase text-ink underline-offset-4 hover:underline">
          Sign in
        </Link>
        <Link to="/auth/signup" className="hidden bg-ink px-4 py-2.5 font-mono text-chip uppercase text-paper transition-colors hover:bg-vermilion-deep sm:inline-flex">
          Start reading free
        </Link>
      </nav>
    </header>
  );
}

function FrontPage() {
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  return (
    <section data-scene className="lp-hero relative flex flex-col px-4 pb-10 pt-6 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-rule pb-3 font-mono text-chip uppercase leading-normal text-muted">
        <span>Vol. I, No. 1</span>
        <span>{today}</span>
        <span className="text-ink">Free on the web</span>
      </div>

      <div className="relative mt-6 sm:mt-10 mb-6 sm:mb-10">
        <h1 className="lp-wordmark font-display font-semibold" aria-label="a-RSS">
          <span className="lp-wordmark-a" aria-hidden>a</span>
          <span className="lp-wordmark-dash italic text-vermilion" aria-hidden>—</span>
          <span className="lp-wordmark-rss" aria-hidden>RSS</span>
        </h1>
        <div className="pointer-events-none absolute -right-6 -top-4 text-vermilion sm:right-2 sm:top-0" aria-hidden>
          <Seal />
        </div>
      </div>

      <div className="mt-auto grid gap-8 border-t-2 border-ink pt-6 lg:grid-cols-[1.35fr_1fr] lg:gap-16">
        <p className="font-display text-balance text-4xl font-semibold leading-[1.02] tracking-tight sm:text-5xl lg:text-6xl">
          Every story in your feeds, cut to one sentence and three bullets.
        </p>
        <div>
          <p className="max-w-prose text-base leading-relaxed text-muted">
            a-RSS is an RSS reader. It follows the sites you choose, fetches the full article
            behind each headline, and when you open one, writes the short version with the AI you
            pick. Read it free in your browser, or get the app for iPhone Duo, iPad and Mac.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link to="/auth/signup" className={PRIMARY_BUTTON}>Start reading free</Link>
            <AppStoreLink className={OUTLINE_BUTTON} />
          </div>
        </div>
      </div>
    </section>
  );
}

/** A postmark that turns as the page scrolls. Decorative; its words repeat the headline. */
function Seal() {
  const ring = useId();
  return (
    <svg viewBox="0 0 200 200" className="lp-seal">
      <defs>
        <path id={ring} d="M100,100 m-78,0 a78,78 0 1,1 156,0 a78,78 0 1,1 -156,0" />
      </defs>
      <circle cx="100" cy="100" r="96" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="100" cy="100" r="62" fill="none" stroke="currentColor" strokeWidth="1" />
      <text textLength="486" lengthAdjust="spacing">
        <textPath href={`#${ring}`}>ONE SENTENCE AND THREE BULLETS ✶ ANOTHER RSS SOFTWARE SOLUTION ✶</textPath>
      </text>
      <text
        x="100"
        y="128"
        textAnchor="middle"
        style={{ fontFamily: '"Fraunces", Georgia, serif', fontSize: 84, fontWeight: 600, fontStyle: 'italic', letterSpacing: 0 }}
      >
        3
      </text>
    </svg>
  );
}

function Tickers() {
  return (
    <div className="border-y-2 border-ink" aria-hidden>
      <TickerBand items={TICKER_TOP} className="bg-ink text-paper" />
      <TickerBand items={TICKER_BOTTOM} className="bg-vermilion text-paper" reverse />
    </div>
  );
}

function TickerBand({ items, className, reverse }: { items: string[]; className: string; reverse?: boolean }) {
  // The list is laid out twice so the loop can jump back by exactly half its width.
  const run = [...items, ...items, ...items];
  return (
    <div className={`lp-ticker py-3 ${className}`}>
      <div className="lp-ticker-track font-display text-2xl font-semibold italic sm:text-3xl" data-reverse={reverse ? '' : undefined}>
        {[0, 1].map((copy) => (
          <span key={copy} className="flex flex-none">
            {run.map((item, i) => (
              <span key={i} className="flex flex-none items-center whitespace-nowrap">
                <span className="px-5">{item}</span>
                <span className="font-sans text-base not-italic">✶</span>
              </span>
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}

// The signature scene. The section is several screens tall and its stage sticks, so scroll
// distance becomes time. Everything happens inside one card, so the scene needs no more
// room than the finished summary does: the article scrolls through the card while the
// phrases that matter are marked, it is pressed flat into the rule under the headline, and
// the summary is typed where it was. The typing reuses the reader's own `revealSummary`,
// so its order (intro, then each bullet) is exactly what the product does.
function TheEdit() {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);
  const [words, setWords] = useState(SAMPLE.wordsInFull);
  const [pressed, setPressed] = useState(false);

  useSceneProgress(sectionRef, (metrics) => {
    const read = segment(metrics.pin, 0.03, 0.5);
    const press = easeInOut(segment(metrics.pin, 0.5, 0.62));
    stageRef.current?.style.setProperty('--read', read.toFixed(4));
    stageRef.current?.style.setProperty('--press', press.toFixed(4));
    setCount(Math.round(segment(metrics.pin, 0.6, 0.93) * SUMMARY_LENGTH));
    setWords(Math.round(SAMPLE.wordsInFull - (SAMPLE.wordsInFull - SUMMARY_WORDS) * press));
    setPressed(press > 0);
  });
  useFitScale(frameRef, boxRef);

  const shown = revealSummary(SAMPLE.summary, count);
  const typing = count > 0 && count < SUMMARY_LENGTH;
  // The caret sits at the end of whichever line is being typed.
  const caretLine = !typing ? -1 : shown.bullets.length === 0 ? 0 : shown.bullets.length;
  const status = count >= SUMMARY_LENGTH ? 'Summarized' : pressed ? 'Summarizing…' : 'Reading…';

  return (
    <section ref={sectionRef} className="lp-pin" aria-labelledby="lp-edit-title">
      <div ref={stageRef} className="lp-pin-stage">
        <div ref={frameRef} className="mx-auto flex h-full max-w-6xl flex-col px-4 py-4 sm:px-6 lg:py-10">
          <div ref={boxRef} className="lp-edit grid items-center gap-x-12 lg:grid-cols-[5fr_6fr]">
            <div>
              <h2 id="lp-edit-title" className="lp-edit-title font-display font-semibold leading-none tracking-tight">
                Long story, short.
              </h2>
              <p className="mt-[0.6em] text-[0.95em] leading-snug text-muted">Keep scrolling to open an article.</p>
              <div className="mt-[0.9em] flex items-baseline gap-[0.6em]" aria-hidden>
                <span className="lp-edit-count font-display font-semibold tabular-nums leading-none">
                  {words.toLocaleString('en-US')}
                </span>
                <span className="whitespace-nowrap font-mono text-chip uppercase text-muted">words to read</span>
              </div>
              <div className="mt-[0.6em] h-1.5 bg-rule" aria-hidden>
                <div className="lp-gauge h-full bg-ink" />
              </div>
            </div>

            <article className="mb-[6px] mr-[6px] mt-[1.1em] border-2 border-ink bg-paper p-[1.15em] shadow-[6px_6px_0_rgb(var(--color-vermilion))] lg:mt-0 lg:p-[1.6em]">
              <p className="flex justify-between gap-3 font-mono text-chip uppercase leading-normal text-muted">
                <span className="truncate">{SAMPLE.source}, 2h ago</span>
                <span className="flex-none text-vermilion" aria-hidden>
                  {status}
                </span>
              </p>
              <h3 className="mt-[0.4em] font-display text-[1.3em] font-semibold leading-snug">{SAMPLE.title}</h3>
              {/* Screen readers get the finished summary once; the motion is for the eye. */}
              <p className="sr-only">
                {SAMPLE.summary.intro} {SAMPLE.summary.bullets.join(' ')}
              </p>
              {/* The summary is in the flow and keeps its final footprint from the start (see
                  Typed), so it alone sets the card's height; the article is laid over it. */}
              <div className="relative mt-[0.8em]" aria-hidden>
                <div className="lp-edit-summary">
                  <p className="font-display text-[1.1em] leading-snug">
                    <Typed full={SAMPLE.summary.intro} shown={shown.intro ?? ''} caret={caretLine === 0} />
                  </p>
                  <ul className="mt-[0.8em] space-y-[0.45em] leading-snug">
                    {SAMPLE.summary.bullets.map((bullet, i) => (
                      <li key={i} className="grid grid-cols-[1.25em_1fr]">
                        <span className={i < shown.bullets.length ? 'text-vermilion' : 'text-rule'}>—</span>
                        <span>
                          <Typed full={bullet} shown={shown.bullets[i] ?? ''} caret={caretLine === i + 1} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="lp-edit-window">
                  <div className="lp-edit-reel space-y-[0.7em] font-display text-[0.92em] leading-normal">
                    {ARTICLE_SEGMENTS.map((segments, i) => (
                      <p key={i}>
                        {segments.map((part, j) =>
                          part.at === undefined ? (
                            part.text
                          ) : (
                            <span key={j} className="lp-edit-mark" style={{ '--at': part.at.toFixed(3) } as CSSProperties}>
                              {part.text}
                            </span>
                          ),
                        )}
                      </p>
                    ))}
                  </div>
                </div>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Last line of defence for very short viewports: when `box` is taller than the room inside
 * `frame`, shrink it to fit (`--fit`, applied by `.lp-edit`). The type sizes in landing.css
 * already follow the viewport, so on ordinary screens this stays at 1. `offsetHeight` ignores
 * transforms, so the measurement does not feed back into itself.
 */
function useFitScale(frameRef: RefObject<HTMLElement | null>, boxRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const frame = frameRef.current;
    const box = boxRef.current;
    if (!frame || !box) return;
    const fit = (): void => {
      const style = getComputedStyle(frame);
      const room = frame.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      const natural = box.offsetHeight;
      const scale = room > 0 && natural > room ? room / natural : 1;
      box.style.setProperty('--fit', scale.toFixed(4));
    };
    const observer = new ResizeObserver(fit);
    observer.observe(frame);
    observer.observe(box);
    fit();
    return () => observer.disconnect();
  }, [frameRef, boxRef]);
}

/** Typed text that keeps its final footprint: what is not typed yet is there but invisible. */
function Typed({ full, shown, caret }: { full: string; shown: string; caret: boolean }) {
  return (
    <>
      {shown}
      {caret && <span className="lp-caret" />}
      <span className="invisible">{full.slice(shown.length)}</span>
    </>
  );
}

function InThisEdition() {
  return (
    <section className="border-t-2 border-ink px-4 py-20 sm:px-6 sm:py-28" aria-labelledby="lp-features-title">
      <div className="mx-auto max-w-7xl">
        <h2 id="lp-features-title" className="font-display text-5xl font-semibold leading-[0.95] tracking-tight sm:text-7xl">
          In this edition
        </h2>
        <div className="mt-12 grid gap-x-10 gap-y-14 sm:grid-cols-2 xl:grid-cols-4">
          {FEATURES.map((feature, i) => (
            <article key={feature.title} data-scene data-reveal style={{ '--i': i % 4 } as CSSProperties} className="relative border-t-2 border-ink pt-5">
              <div className="lp-numeral pointer-events-none absolute right-0 top-3 font-display font-semibold" aria-hidden>
                {feature.glyph}
              </div>
              <h3 className="relative max-w-[14ch] font-display text-2xl font-semibold leading-tight tracking-tight">{feature.title}</h3>
              <p className="relative mt-3 max-w-prose text-[15px] leading-relaxed text-muted">{feature.body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

// The second pinned scene: first the iPhone Duo opens, then the reel of devices slides
// sideways. The slide distance is the track's measured overflow, kept current by a
// ResizeObserver so the per-frame callback never has to measure.
function EveryScreen() {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const duoRef = useRef<HTMLDivElement>(null);
  const travel = useRef(0);

  useEffect(() => {
    const stage = stageRef.current;
    const track = trackRef.current;
    if (!stage || !track) return;
    const measure = (): void => {
      travel.current = Math.max(0, track.scrollWidth - stage.clientWidth);
      requestScrollFrame();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    observer.observe(track);
    measure();
    return () => observer.disconnect();
  }, []);

  useSceneProgress(sectionRef, (metrics, frame) => {
    duoRef.current?.style.setProperty('--open', easeInOut(segment(metrics.pin, 0.02, 0.3)).toFixed(4));
    const slide = frame.reduced ? 0 : easeInOut(segment(metrics.pin, 0.3, 0.97));
    if (trackRef.current) trackRef.current.style.transform = `translate3d(${(-slide * travel.current).toFixed(1)}px, 0, 0)`;
  });

  return (
    <section ref={sectionRef} className="lp-pin border-t-2 border-ink bg-paper-deep" aria-labelledby="lp-screens-title">
      <div ref={stageRef} className="lp-pin-stage flex flex-col">
        <div className="px-4 pt-6 sm:px-6 lg:pt-10">
          <h2 id="lp-screens-title" className="font-display text-4xl font-semibold leading-none tracking-tight sm:text-6xl">
            On every screen you read on.
          </h2>
        </div>
        <div className="flex min-h-0 flex-1 items-center">
          <div ref={trackRef} className="lp-reel">
            <DevicePanel name="iPhone Duo" line="Folded, it is a feed in your pocket. Open it like a paper and the story sits beside the list." where={<AppStoreLink className={OUTLINE_BUTTON} />}>
              <div ref={duoRef} className="lp-duo"><DuoArt /></div>
            </DevicePanel>
            <DevicePanel name="iPad" line="Feeds down the side, stories in the middle, and room for a whole article set properly." where={<AppStoreLink className={OUTLINE_BUTTON} />}>
              <PadArt />
            </DevicePanel>
            <DevicePanel name="Mac" line="A real Mac app: a toolbar in the title bar, a sidebar you can select from, and ⌘R to fetch." where={<AppStoreLink className={OUTLINE_BUTTON} />}>
              <MacArt />
            </DevicePanel>
            <DevicePanel name="The web" line="Nothing to install and nothing to pay. Sign up with an email address and start adding feeds." where={<Link to="/auth/signup" className={PRIMARY_BUTTON}>Start reading free</Link>}>
              <BrowserArt />
            </DevicePanel>
          </div>
        </div>
      </div>
    </section>
  );
}

function DevicePanel({ name, line, where, children }: { name: string; line: string; where: ReactNode; children: ReactNode }) {
  return (
    <div className="lp-reel-panel">
      <div className="flex h-[min(38svh,17rem)]" aria-hidden>
        {children}
      </div>
      <h3 className="mt-5 font-display text-3xl font-semibold tracking-tight sm:text-4xl">{name}</h3>
      <p className="mt-2 max-w-[44ch] text-[15px] leading-relaxed text-muted">{line}</p>
      <div className="mt-4">{where}</div>
    </div>
  );
}

/** A story in miniature: a real headline and three ruled lines standing in for bullets. */
function MiniStory({ title, lines = 3 }: { title: string; lines?: number }) {
  return (
    <div className="border-t border-rule pt-1.5">
      <p className="font-display text-[10px] font-semibold leading-tight">{title}</p>
      <div className="mt-1.5 space-y-1">
        {Array.from({ length: lines }, (_, i) => (
          <div key={i} className="flex items-center gap-1">
            <span className="h-px w-2 flex-none bg-vermilion" />
            <span className="h-1 bg-rule" style={{ width: `${88 - i * 16}%` }} />
          </div>
        ))}
      </div>
    </div>
  );
}

const MINI_TITLES = ['Night ferries return to Port Almar', 'A bakery that only opens when it rains', 'The slow comeback of the paper map', 'Why the town clock runs four minutes fast'];

function MiniFeed({ count }: { count: number }) {
  return (
    <div className="space-y-2">
      {MINI_TITLES.slice(0, count).map((title) => (
        <MiniStory key={title} title={title} />
      ))}
    </div>
  );
}

// Markup for the fold in landing.css: a fixed right half and a left "flap" that is the cover.
// The two inner screens have no border where they meet, because the Duo's crease is not a
// visible line on the open display.
function DuoArt() {
  return (
    <div className="lp-duo-body">
      <div className="lp-duo-fixed rounded-r-2xl border-2 border-l-0 border-ink bg-paper p-3">
        <p className="font-display text-xs font-semibold leading-tight">Night ferries return to Port Almar</p>
        <p className="mt-1.5 font-display text-[9px] leading-snug text-muted">The council voted 7 to 2 to restore overnight service after eleven years.</p>
        <div className="mt-2"><MiniStory title="Three bullets" /></div>
      </div>
      <div className="lp-duo-flap">
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-core rounded-l-2xl" />
        <div className="lp-duo-face rounded-l-2xl border-2 border-r-0 border-ink bg-paper p-3">
          <p className="font-display text-lg font-semibold leading-none mb-2">a<span className="italic text-vermilion">—</span>RSS</p>
          <p className="mt-1 font-mono text-[8px] uppercase tracking-chip opacity-70">3 unread</p>
          <MiniFeed count={3} />
        </div>
        <div className="lp-duo-face lp-duo-cover flex flex-col rounded-r-2xl border-2 border-ink bg-paper p-3">
          <p className="font-display text-lg font-semibold leading-none mb-2">a<span className="italic text-vermilion">—</span>RSS</p>
          <p className="mt-1 font-mono text-[8px] uppercase tracking-chip opacity-70">3 unread</p>
          <MiniFeed count={3} />
        </div>
      </div>
    </div>
  );
}

function PadArt() {
  return (
    <div className="grid aspect-[4/3] h-full max-w-full grid-cols-[30%_1fr] rounded-2xl border-2 border-ink bg-paper">
      <div className="space-y-2 border-r border-rule p-3">
        <p className="font-display text-sm font-semibold leading-none">a<span className="italic text-vermilion">—</span>RSS</p>
        {['All', 'Local', 'Science', 'Long reads'].map((label, i) => (
          <p key={label} className={`font-mono text-[8px] uppercase tracking-chip ${i === 0 ? 'text-vermilion' : 'text-muted'}`}>{label}</p>
        ))}
      </div>
      <div className="p-3"><MiniFeed count={4} /></div>
    </div>
  );
}

function MacArt() {
  return (
    <div className="flex aspect-[16/10] h-full max-w-full flex-col rounded-lg border-2 border-ink bg-paper">
      <div className="flex items-center gap-1.5 border-b border-rule px-3 py-2">
        <span className="h-2 w-2 rounded-full bg-vermilion" />
        <span className="h-2 w-2 rounded-full bg-rule" />
        <span className="h-2 w-2 rounded-full bg-rule" />
        <span className="ml-3 font-mono text-[8px] uppercase tracking-chip text-muted">All · 12 unread</span>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[26%_1fr_1fr] gap-3 p-3">
        <div className="space-y-2 border-r border-rule pr-2">
          {['All', 'Local', 'Science'].map((label, i) => (
            <p key={label} className={`font-mono text-[8px] uppercase tracking-chip ${i === 0 ? 'text-vermilion' : 'text-muted'}`}>{label}</p>
          ))}
        </div>
        <MiniFeed count={2} />
        <MiniFeed count={2} />
      </div>
    </div>
  );
}

function BrowserArt() {
  return (
    <div className="flex aspect-[16/10] h-full max-w-full flex-col border-2 border-ink bg-paper">
      <div className="flex items-center gap-2 border-b-2 border-ink px-3 py-1.5">
        <span className="font-mono text-[8px] uppercase tracking-chip text-muted">←  →</span>
        <span className="flex-1 border border-rule px-2 py-0.5 font-mono text-[8px] text-muted">a-rss.com</span>
      </div>
      <div className="min-h-0 flex-1 p-3">
        <p className="font-display text-base font-semibold leading-none">a<span className="italic text-vermilion">—</span>RSS</p>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <MiniFeed count={2} />
          <MiniFeed count={2} />
        </div>
      </div>
    </div>
  );
}

function SmallPrintSetLarge() {
  return (
    <section data-scene className="border-t-2 border-ink bg-ink py-20 text-paper sm:py-28" aria-labelledby="lp-privacy-title">
      <h2 id="lp-privacy-title" className="font-display font-semibold">
        <span className="lp-slogan block pl-4 sm:pl-6" style={{ '--dir': -1 } as CSSProperties}>No ads.</span>
        <span className="lp-slogan block pl-[10vw] italic text-vermilion" style={{ '--dir': 1 } as CSSProperties}>No trackers.</span>
        <span className="lp-slogan block pl-4 sm:pl-6" style={{ '--dir': -1 } as CSSProperties}>One cookie.</span>
      </h2>
      <div className="mx-auto mt-12 grid max-w-6xl gap-8 px-4 sm:px-6 lg:grid-cols-2 lg:gap-16">
        <p className="max-w-prose text-lg leading-relaxed">
          The one cookie keeps you signed in. There is no advertising, no analytics and nothing
          that follows you around the web. Your reading list is used to show you your reading
          list.
        </p>
        <p className="max-w-prose text-base leading-relaxed opacity-80">
          When you ask for a summary, the text of that article goes to the AI provider you chose,
          without your name or email attached. Keys you add are encrypted before they are stored.
          And you can delete your account, with everything in it, from Settings.{' '}
          <Link to="/privacy" className="underline decoration-vermilion decoration-2 underline-offset-4 hover:text-vermilion">
            Read the Privacy Policy
          </Link>
          .
        </p>
      </div>
    </section>
  );
}

function LastWord() {
  return (
    <>
      <section data-scene className="relative overflow-hidden border-t-2 border-ink px-4 py-24 sm:px-6 sm:py-36">
        <div className="pointer-events-none absolute -bottom-10 -right-8 text-rule" aria-hidden>
          <Seal />
        </div>
        <div className="relative mx-auto max-w-6xl">
          <h2 data-reveal className="max-w-[12ch] font-display text-6xl font-semibold leading-[0.92] tracking-tight sm:text-8xl lg:text-9xl">
            Read less. Know more.
          </h2>
          <p data-reveal style={{ '--i': 1 } as CSSProperties} className="mt-8 max-w-prose text-lg leading-relaxed text-muted">
            The web version is free and takes an email address to start. The apps for iPhone
            Duo, iPad and Mac are on the App Store, and they share one account with the web.
          </p>
          <div data-reveal style={{ '--i': 2 } as CSSProperties} className="mt-8 flex flex-wrap items-center gap-3">
            <Link to="/auth/signup" className={PRIMARY_BUTTON}>Start reading free</Link>
            <AppStoreLink className={OUTLINE_BUTTON} />
            <Link to="/auth/login" className="px-2 font-mono text-chip uppercase text-ink underline decoration-vermilion decoration-2 underline-offset-4 hover:text-vermilion">
              Sign in
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t-2 border-ink bg-ink px-4 py-10 text-paper sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-start gap-x-12 gap-y-8">
          <div>
            <p className="font-display text-3xl font-semibold leading-none">a<span className="italic text-vermilion">—</span>RSS</p>
            <p className="mt-2 text-sm opacity-70">Another RSS Software Solution.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link to="/auth/signup" className={PRIMARY_BUTTON_ON_INK}>Start reading free</Link>
              <AppStoreLink className={OUTLINE_BUTTON_ON_INK} />
            </div>
          </div>
          <nav aria-label="Site" className="ml-auto flex flex-col gap-2 text-sm">
            <Link to="/auth/login" className="hover:text-vermilion">Sign in</Link>
            <Link to="/privacy" className="hover:text-vermilion">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-vermilion">Terms and Conditions</Link>
            <a href={`mailto:${LEGAL.contactEmail}`} className="hover:text-vermilion">{LEGAL.contactEmail}</a>
          </nav>
        </div>
        <p className="mx-auto mt-10 max-w-6xl border-t border-paper/20 pt-5 text-xs leading-relaxed opacity-60">
          © {new Date().getFullYear()} {LEGAL.operator}. Apple, App Store, iPhone, iPad and Mac are
          trademarks of Apple Inc. The sample story on this page is invented.
        </p>
      </footer>
    </>
  );
}
