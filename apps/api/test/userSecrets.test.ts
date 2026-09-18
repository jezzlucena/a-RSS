import { describe, expect, it } from 'vitest';
import { encryptSecret, maskSavedSecret } from '../src/services/userSecrets.js';

describe('saved credential hints', () => {
  it('reveals only the final four characters of a saved key', () => {
    expect(maskSavedSecret(encryptSecret('sk-private-credential-ab12'))).toBe('••••••••ab12');
  });
  it('distinguishes missing keys from saved keys', () => {
    expect(maskSavedSecret(null)).toBeNull();
    expect(maskSavedSecret(undefined)).toBeNull();
  });
  it('keeps short and unreadable legacy credentials fully masked', () => {
    expect(maskSavedSecret(encryptSecret('short'))).toBe('••••••••');
    expect(maskSavedSecret(encryptSecret('12345678'))).toBe('••••••••');
    expect(maskSavedSecret('damaged-ciphertext')).toBe('••••••••');
  });
});
