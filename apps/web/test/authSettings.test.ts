import { beforeEach, expect, it, vi } from 'vitest';
import type { MeResponse } from '@a-rss/shared';
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api', () => ({ api, setAccessToken: vi.fn(), tryRestoreSession: vi.fn() }));
vi.mock('@/lib/readAloud', () => ({ stopReadAloud: vi.fn() }));
import { useAuthStore, activeLlmProvider } from '@/stores/auth';

const settings = (model: string | null, apiKeyMasked: string | null): MeResponse => ({
  id: 'owner', llm: { provider: 'openai', providers: [{ id: 'openai', configured: apiKeyMasked !== null, model, apiKeyMasked }] },
} as MeResponse);
beforeEach(() => { api.mockReset(); useAuthStore.setState({ status: 'authenticated', me: settings('stale-model', '••••••••old1') }); });

it('refreshes Settings from the account’s saved configuration', async () => {
  api.mockResolvedValue(settings('saved-model', '••••••••new2'));
  await useAuthStore.getState().reloadMe();
  expect(api).toHaveBeenCalledWith('/me');
  expect(activeLlmProvider(useAuthStore.getState().me)).toMatchObject({ model: 'saved-model', apiKeyMasked: '••••••••new2' });
});

it('reloads saved model/key hints after editing without posting the masked key', async () => {
  api.mockResolvedValueOnce(undefined).mockResolvedValueOnce(settings('updated-model', '••••••••old1'));
  await useAuthStore.getState().saveLlmCredential('openai', { model: 'updated-model' });
  expect(api.mock.calls).toEqual([
    ['/me/llm/openai', { method: 'PUT', body: { model: 'updated-model' } }], ['/me'],
  ]);
  expect(activeLlmProvider(useAuthStore.getState().me)?.model).toBe('updated-model');
});

it('removes saved values and uses the server response for speech settings', async () => {
  api.mockResolvedValueOnce(undefined).mockResolvedValueOnce(settings(null, null));
  await useAuthStore.getState().removeLlmCredential('openai');
  expect(activeLlmProvider(useAuthStore.getState().me)).toMatchObject({ model: null, apiKeyMasked: null });
  const speech = { provider: 'elevenlabs', configured: true, voiceId: 'saved-voice', modelId: 'saved-model', apiKeyMasked: '••••••••5678' };
  api.mockResolvedValueOnce(speech);
  await useAuthStore.getState().saveSpeechSettings({ provider: 'elevenlabs', apiKey: 'replacement-key-5678' });
  expect(useAuthStore.getState().me?.speech).toEqual(speech);
});
