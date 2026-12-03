import { useEffect, useRef, type RefObject } from 'react';

// Scroll-driven animation for the landing page, with no library. One requestAnimationFrame
// per scroll event measures every participating element, then writes the results as CSS
// custom properties (`--view`, `--pin`, `--exit` on each `[data-scene]`; `--scroll`, `--page`,
// `--vel` on the root). styles/landing.css turns those numbers into transforms, so the motion
// itself stays in CSS. Reads and writes are kept in two passes so a frame lays out once.

export interface SceneMetrics {
  /** 0 as the element's top enters the bottom of the viewport, 1 as its bottom leaves the top. */
  view: number;
  /** For an element taller than the viewport: 0 when it pins at the top, 1 when it lets go. */
  pin: number;
  /** 0 while the element's top is at or below the viewport's top, 1 once it has scrolled away. */
  exit: number;
}

/**
 * What every scene reports under `prefers-reduced-motion`: parallax at its neutral midpoint,
 * pinned sequences at their final state. landing.css un-pins those sections to match.
 */
export const REDUCED_METRICS: SceneMetrics = { view: 0.5, pin: 1, exit: 0 };

export function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

/** Where a box `height` tall, whose top is `top` px below the viewport's top, is in its journey. */
export function sceneMetrics(top: number, height: number, viewport: number): SceneMetrics {
  const travel = height - viewport;
  return {
    view: clamp01((viewport - top) / (viewport + height)),
    pin: travel > 0 ? clamp01(-top / travel) : top <= 0 ? 1 : 0,
    exit: height > 0 ? clamp01(-top / height) : 0,
  };
}

/** The part of a 0..1 progress that falls between `from` and `to`, stretched back to 0..1. */
export function segment(progress: number, from: number, to: number): number {
  return clamp01((progress - from) / (to - from));
}

export function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

export interface ScrollFrame {
  scrollY: number;
  viewport: number;
  /** Smoothed scroll speed, about -1..1 (negative going up). Decays to 0 after scrolling stops. */
  velocity: number;
  reduced: boolean;
}

interface Participant {
  read: (frame: ScrollFrame) => void;
  write: (frame: ScrollFrame) => void;
}

const participants = new Set<Participant>();
let rafId = 0;
let lastY = 0;
let velocity = 0;
let motionQuery: MediaQueryList | null = null;

function tick(): void {
  rafId = 0;
  const scrollY = window.scrollY;
  const reduced = motionQuery?.matches ?? false;
  const delta = scrollY - lastY;
  lastY = scrollY;
  velocity = reduced ? 0 : Math.max(-1, Math.min(1, velocity * 0.82 + (delta / 60) * 0.18));
  if (Math.abs(velocity) < 0.003) velocity = 0;
  const frame: ScrollFrame = { scrollY, viewport: window.innerHeight, velocity, reduced };
  for (const p of participants) p.read(frame);
  for (const p of participants) p.write(frame);
  // Keep ticking after the last scroll event until the velocity has died away.
  if (velocity !== 0) requestScrollFrame();
}

/** Ask for a re-measure on the next frame (layout changed without a scroll). */
export function requestScrollFrame(): void {
  if (!rafId && participants.size > 0) rafId = requestAnimationFrame(tick);
}

function join(participant: Participant): () => void {
  if (participants.size === 0) {
    motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    motionQuery.addEventListener('change', requestScrollFrame);
    window.addEventListener('scroll', requestScrollFrame, { passive: true });
    window.addEventListener('resize', requestScrollFrame);
    lastY = window.scrollY;
    velocity = 0;
  }
  participants.add(participant);
  requestScrollFrame();
  return () => {
    participants.delete(participant);
    if (participants.size > 0) return;
    motionQuery?.removeEventListener('change', requestScrollFrame);
    window.removeEventListener('scroll', requestScrollFrame);
    window.removeEventListener('resize', requestScrollFrame);
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  };
}

/**
 * Drives everything declarative under `rootRef`: page-level properties on the root, the three
 * metrics on each `[data-scene]`, and a one-way `data-in` attribute on each `[data-reveal]`
 * once it has come into view. The elements are collected once, on mount: the page is static.
 */
export function useScrollStage(rootRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const scenes = Array.from(root.querySelectorAll<HTMLElement>('[data-scene]'));
    const reveals = Array.from(root.querySelectorAll<HTMLElement>('[data-reveal]'));
    let metrics: SceneMetrics[] = [];
    let entered: boolean[] = [];
    let page = 0;

    const leave = join({
      read(frame) {
        const scrollable = document.documentElement.scrollHeight - frame.viewport;
        page = scrollable > 0 ? clamp01(frame.scrollY / scrollable) : 0;
        metrics = scenes.map((el) => {
          if (frame.reduced) return REDUCED_METRICS;
          const rect = el.getBoundingClientRect();
          return sceneMetrics(rect.top, rect.height, frame.viewport);
        });
        entered = reveals.map(
          (el) => frame.reduced || el.hasAttribute('data-in') || el.getBoundingClientRect().top < frame.viewport * 0.9,
        );
      },
      write(frame) {
        root.style.setProperty('--scroll', frame.reduced ? '0' : frame.scrollY.toFixed(1));
        root.style.setProperty('--page', page.toFixed(4));
        root.style.setProperty('--vel', frame.velocity.toFixed(3));
        scenes.forEach((el, i) => {
          el.style.setProperty('--view', metrics[i].view.toFixed(4));
          el.style.setProperty('--pin', metrics[i].pin.toFixed(4));
          el.style.setProperty('--exit', metrics[i].exit.toFixed(4));
        });
        reveals.forEach((el, i) => {
          if (entered[i] && !el.hasAttribute('data-in')) el.setAttribute('data-in', '');
        });
      },
    });

    // Web fonts and images move things after the first frame; measure again when they do.
    const observer = new ResizeObserver(requestScrollFrame);
    observer.observe(root);
    return () => {
      leave();
      observer.disconnect();
    };
  }, [rootRef]);
}

/**
 * For a scene whose animation needs JavaScript (typed text, a measured track): calls
 * `onFrame` with the element's metrics whenever the scroll position changes. The callback
 * runs in the write pass, so it may set styles and state but should not measure layout.
 */
export function useSceneProgress(
  ref: RefObject<HTMLElement | null>,
  onFrame: (metrics: SceneMetrics, frame: ScrollFrame) => void,
): void {
  const callback = useRef(onFrame);
  callback.current = onFrame;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let metrics = REDUCED_METRICS;
    return join({
      read(frame) {
        if (frame.reduced) {
          metrics = REDUCED_METRICS;
          return;
        }
        const rect = el.getBoundingClientRect();
        metrics = sceneMetrics(rect.top, rect.height, frame.viewport);
      },
      write(frame) {
        callback.current(metrics, frame);
      },
    });
  }, [ref]);
}
