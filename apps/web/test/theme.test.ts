import { expect, it } from 'vitest';
import { nextThemePreference } from '@/stores/theme';

it('cycles the navbar button through Light, Dark and System', () => {
  expect(nextThemePreference('light')).toBe('dark');
  expect(nextThemePreference('dark')).toBe('system');
  expect(nextThemePreference('system')).toBe('light');
});
