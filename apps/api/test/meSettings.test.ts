import { afterEach, expect, it, vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import { User } from '../src/models/user.js';
import { getMe, upsertLlmCredential, removeLlmCredential } from '../src/controllers/me.js';
import { encryptSecret } from '../src/services/userSecrets.js';
import { meResponse } from '@a-rss/shared';

afterEach(() => vi.restoreAllMocks());
const response = () => ({ json: vi.fn(), status: vi.fn().mockReturnThis(), end: vi.fn() });
const next = vi.fn() as NextFunction;

it('returns the authenticated account’s saved model and masked key after save, edit, and removal', async () => {
  const originalKey = 'sk-saved-private-key-1234';
  const user = new User({ email: 'test@example.com', briefingsEnabled: false, llm: {
    provider: 'openai', credentials: { openai: { apiKeyEnc: encryptSecret(originalKey), model: 'saved-model-id' } },
  } });
  const find = vi.spyOn(User, 'findById').mockResolvedValue(user);
  vi.spyOn(user, 'save').mockResolvedValue(user);
  const res = response();
  const readSettings = async () => {
    await getMe({ userId: 'owner' } as Request, res as unknown as Response, next);
    const saved = meResponse.parse(res.json.mock.lastCall![0]);
    expect(find).toHaveBeenLastCalledWith('owner');
    return saved.llm.providers.find((p) => p.id === 'openai')!;
  };
  expect(await readSettings()).toMatchObject({ model: 'saved-model-id', apiKeyMasked: '••••••••1234' });
  const encrypted = user.llm.credentials.get('openai')!.apiKeyEnc;
  await upsertLlmCredential({ userId: 'owner', params: { provider: 'openai' }, body: { model: 'updated-model' } } as unknown as Request, res as unknown as Response, next);
  expect(user.llm.credentials.get('openai')!.apiKeyEnc).toBe(encrypted);
  expect(await readSettings()).toMatchObject({ model: 'updated-model', apiKeyMasked: '••••••••1234' });
  await upsertLlmCredential({ userId: 'owner', params: { provider: 'openai' }, body: { apiKey: 'sk-replacement-private-5678', model: null } } as unknown as Request, res as unknown as Response, next);
  expect(await readSettings()).toMatchObject({ model: null, defaultModel: 'gpt-4.1-mini', apiKeyMasked: '••••••••5678' });
  await removeLlmCredential({ userId: 'owner', params: { provider: 'openai' } } as unknown as Request, res as unknown as Response, next);
  expect(await readSettings()).toMatchObject({ configured: false, model: null, apiKeyMasked: null });
  const serialized = JSON.stringify(res.json.mock.calls);
  expect(serialized).not.toContain(originalKey);
  expect(serialized).not.toContain('sk-replacement-private');
  expect(serialized).not.toContain(encrypted);
  expect(serialized).not.toContain('apiKeyEnc');
});
