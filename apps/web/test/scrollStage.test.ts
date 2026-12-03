import { expect, it } from 'vitest';
import { easeInOut, sceneMetrics, segment } from '@/lib/scrollStage';

it('reports a section entering from below and leaving at the top as view 0 to 1', () => {
  expect(sceneMetrics(800, 400, 800).view).toBe(0);
  expect(sceneMetrics(200, 400, 800).view).toBe(0.5);
  expect(sceneMetrics(-400, 400, 800).view).toBe(1);
  expect(sceneMetrics(2000, 400, 800).view).toBe(0);
});

it('reports a tall pinned section from the moment it pins to the moment it lets go', () => {
  // 2400 tall in an 800 viewport: 1600 px of scrolling while the stage is stuck.
  expect(sceneMetrics(300, 2400, 800).pin).toBe(0);
  expect(sceneMetrics(0, 2400, 800).pin).toBe(0);
  expect(sceneMetrics(-800, 2400, 800).pin).toBe(0.5);
  expect(sceneMetrics(-1600, 2400, 800).pin).toBe(1);
  expect(sceneMetrics(-5000, 2400, 800).pin).toBe(1);
  // A section no taller than the viewport cannot pin: it is simply before or after.
  expect(sceneMetrics(10, 600, 800).pin).toBe(0);
  expect(sceneMetrics(-10, 600, 800).pin).toBe(1);
});

it('reports how far a section has scrolled off the top as exit', () => {
  expect(sceneMetrics(50, 800, 800).exit).toBe(0);
  expect(sceneMetrics(-200, 800, 800).exit).toBe(0.25);
  expect(sceneMetrics(-900, 800, 800).exit).toBe(1);
  expect(sceneMetrics(0, 0, 800).exit).toBe(0);
});

it('cuts a progress into clamped segments and eases them', () => {
  expect(segment(0.1, 0.2, 0.6)).toBe(0);
  expect(segment(0.4, 0.2, 0.6)).toBeCloseTo(0.5);
  expect(segment(0.9, 0.2, 0.6)).toBe(1);
  expect(easeInOut(0)).toBe(0);
  expect(easeInOut(0.5)).toBe(0.5);
  expect(easeInOut(1)).toBe(1);
});
