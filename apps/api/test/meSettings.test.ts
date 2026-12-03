import { afterEach, expect, it, vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import { User } from '../src/models/user.js';
import { getMe, selectLlmProvider, upsertLlmCredential, removeLlmCredential } from '../src/controllers/me.js';
import { env } from '../src/config/env.js';
import { encryptSecret } from '../src/services/userSecrets.js';
import { meResponse } from '@a-rss/shared';

afterEach(() => {
  vi.restoreAllMocks();
  env.DEFAULT_LLM_API_KEY = undefined;
});
const response = () => ({ json: vi.fn(), status: vi.fn().mockReturnThis(), end: vi.fn() });
const next = vi.fn() as NextFunction;

it('returns the authenticated account’s saved model and masked key after save, edit, and removal', async () => {
  const originalKey = 'sk-saved-private-key-1234';
  const user = new User({ email: 'test@example.com', llm: {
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

it('lets an account select the default provider only when the server has its key, and never configure it', async () => {
  const user = new User({ email: 'test@example.com' });
  vi.spyOn(User, 'findById').mockResolvedValue(user);
  const save = vi.spyOn(user, 'save').mockResolvedValue(user);
  const res = response();
  const select = () => selectLlmProvider({ userId: 'owner', body: { provider: 'default' } } as unknown as Request, res as unknown as Response, next);

  await expect(select()).rejects.toMatchObject({ status: 400, code: 'provider_unavailable' });
  expect(user.llm.provider).toBe('anthropic');
  expect(save).not.toHaveBeenCalled();

  env.DEFAULT_LLM_API_KEY = 'AIza-server-owned-key-9876';
  await select();
  expect(user.llm.provider).toBe('default');
  expect(res.status).toHaveBeenLastCalledWith(204);

  const credentialRequest = (body: unknown) => ({ userId: 'owner', params: { provider: 'default' }, body } as unknown as Request);
  await expect(upsertLlmCredential(credentialRequest({ apiKey: 'sk-my-own-private-key', model: 'gemini-9-ultra' }), res as unknown as Response, next))
    .rejects.toMatchObject({ status: 400, code: 'provider_not_configurable' });
  await expect(removeLlmCredential(credentialRequest({}), res as unknown as Response, next))
    .rejects.toMatchObject({ status: 400, code: 'provider_not_configurable' });
  expect(user.llm.credentials.get('default')).toBeUndefined();

  await getMe({ userId: 'owner' } as Request, res as unknown as Response, next);
  const me = meResponse.parse(res.json.mock.lastCall![0]);
  expect(me.llm.provider).toBe('default');
  expect(me.llm.providers[0]).toMatchObject({ id: 'default', configured: true, managed: true, apiKeyMasked: null, defaultModel: 'gemini-3.5-flash-lite' });
  expect(JSON.stringify(res.json.mock.calls)).not.toContain('9876');
});
