import { useEffect, useRef, useState } from 'react';
import type { PartialSummary } from '@/lib/summaryStream';

/** The steady pace, in characters per second, when the display is keeping up with the model. */
export const BASE_CHARS_PER_SECOND = 60;
/** A backlog is cleared in about this long, so the display never trails the model by much more. */
export const CATCH_UP_SECONDS = 0.6;
/** A hidden tab or a long frame must not dump a paragraph at once. */
const MAX_FRAME_MS = 100;

/**
 * How many characters (fractional) to reveal for one frame. Model text arrives in bursts of
 * whole words; this turns them into an even flow: the base pace while nearly caught up, and
 * proportionally faster the further behind the display is.
 */
export function charsToReveal(backlog: number, elapsedMs: number): number {
  if (backlog <= 0 || elapsedMs <= 0) return 0;
  const rate = Math.max(BASE_CHARS_PER_SECOND, backlog / CATCH_UP_SECONDS);
  return Math.min(backlog, (rate * elapsedMs) / 1000);
}

/** Characters in a summary, counted the way `revealSummary` spends them (code points, no separators). */
export function summaryLength(summary: PartialSummary): number {
  return [summary.intro ?? '', ...summary.bullets].reduce((sum, text) => sum + Array.from(text).length, 0);
}

/**
 * The first `count` characters of a summary, spent on the intro and then on each bullet in
 * turn. A bullet appears only once it has a character to show, so its dash never leads the text.
 */
export function revealSummary(summary: PartialSummary, count: number): PartialSummary {
  let left = Math.max(0, Math.floor(count));
  const take = (text: string): string => {
    const chars = Array.from(text);
    const part = chars.slice(0, left).join('');
    left -= Math.min(left, chars.length);
    return part;
  };
  const intro = summary.intro ? take(summary.intro) || null : null;
  const bullets: string[] = [];
  for (const bullet of summary.bullets) {
    if (left <= 0) break;
    bullets.push(take(bullet));
  }
  return { intro, bullets };
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * How many of `total` characters to show right now. Typing starts when text is `streaming` in
 * and keeps going after the stream ends until the display has caught up, so the stored summary
 * finishes being typed instead of snapping into place. Content that was never streamed (an
 * already-summarized entry) is returned whole, as is everything under reduced motion. A total
 * that shrinks (the server reset the attempt, or the request failed) pulls the display back.
 */
export function useTypewriter(total: number, streaming: boolean): number {
  const [animating, setAnimating] = useState(false);
  const [revealed, setRevealed] = useState(0);
  const position = useRef(0);
  const latest = useRef({ total, streaming });
  latest.current = { total, streaming };
  const [reducedMotion] = useState(prefersReducedMotion);

  // `streaming && total > 0` covers the render before the effect below flips `animating`,
  // so the first chunk never flashes in whole.
  const active = !reducedMotion && (animating || (streaming && total > 0));

  useEffect(() => {
    if (!active) return;
    setAnimating(true);
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const elapsed = Math.min(now - last, MAX_FRAME_MS);
      last = now;
      const { total: target, streaming: live } = latest.current;
      if (position.current > target) position.current = target;
      const backlog = target - position.current;
      if (backlog <= 0 && !live) {
        // Caught up and nothing more is coming: hand the display back to the caller.
        position.current = 0;
        setRevealed(0);
        setAnimating(false);
        return;
      }
      position.current += charsToReveal(backlog, elapsed);
      setRevealed(Math.floor(position.current));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active]);

  return active ? Math.min(revealed, total) : total;
}
