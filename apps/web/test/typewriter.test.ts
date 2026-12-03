import { expect, it } from 'vitest';
import { BASE_CHARS_PER_SECOND, CATCH_UP_SECONDS, charsToReveal, revealSummary, summaryLength } from '@/lib/typewriter';

it('types at the base pace when nearly caught up and faster to clear a backlog', () => {
  expect(charsToReveal(0, 16)).toBe(0);
  expect(charsToReveal(10, 0)).toBe(0);
  expect(charsToReveal(10, 125)).toBe((BASE_CHARS_PER_SECOND * 125) / 1000);
  expect(charsToReveal(600, 125)).toBe((600 / CATCH_UP_SECONDS) * 0.125);
  expect(charsToReveal(3, 1000)).toBe(3);
});

it('spends revealed characters on the intro, then on each bullet in turn', () => {
  const full = { intro: 'Hi.', bullets: ['ab', 'cd', 'ef'] };
  expect(summaryLength(full)).toBe(9);
  expect(revealSummary(full, 0)).toEqual({ intro: null, bullets: [] });
  expect(revealSummary(full, 2)).toEqual({ intro: 'Hi', bullets: [] });
  expect(revealSummary(full, 3)).toEqual({ intro: 'Hi.', bullets: [] });
  expect(revealSummary(full, 4)).toEqual({ intro: 'Hi.', bullets: ['a'] });
  expect(revealSummary(full, 6.9)).toEqual({ intro: 'Hi.', bullets: ['ab', 'c'] });
  expect(revealSummary(full, 99)).toEqual(full);
});

it('handles a missing intro and never splits a character outside the basic plane', () => {
  expect(revealSummary({ intro: null, bullets: ['ab'] }, 1)).toEqual({ intro: null, bullets: ['a'] });
  const emoji = { intro: 'a🙂b', bullets: [] };
  expect(summaryLength(emoji)).toBe(3);
  expect(revealSummary(emoji, 2).intro).toBe('a🙂');
});
