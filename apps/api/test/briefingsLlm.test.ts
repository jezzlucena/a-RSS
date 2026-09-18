import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const anthropic = vi.hoisted(() => ({ create: vi.fn(), constructor: vi.fn() }));
vi.mock('@anthropic-ai/sdk', async (original) => {
  const actual = await original<typeof import('@anthropic-ai/sdk')>();
  class Client extends actual.default {
    constructor(options: ConstructorParameters<typeof actual.default>[0]) {
      super(options); anthropic.constructor(options);
      this.messages.create = anthropic.create;
    }
  }
  return { ...actual, default: Client };
});
import { requestJson, testConnection } from '../src/services/briefings/llm.js';
import type { ResolvedProvider } from '../src/services/llm/types.js';
const provider: ResolvedProvider = { id: 'custom', protocol: 'openai-compatible', label: 'Test', shortLabel: 'Test', apiKey: null, model: 'test', baseUrl: 'https://example.com/v1' };
const success = (value: unknown) => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(value) } }] }));
beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal('fetch', vi.fn()); });
afterEach(() => vi.unstubAllGlobals());
describe('Briefings LLM transport', () => {
  it('makes only one request on upstream failure and malformed responses', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('{}', { status: 503 }));
    await expect(requestJson(provider, 'System', [], 2048)).rejects.toMatchObject({ code: 'model_overloaded' });
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.mocked(fetch).mockClear().mockResolvedValue(new Response('{"choices":[]}'));
    await expect(requestJson(provider, 'System', [], 2048)).rejects.toMatchObject({ code: 'invalid_response' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('negotiates token compatibility only during the connection test', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'Use max_completion_tokens' } }), { status: 400 })).mockResolvedValueOnce(success({ ok: true }));
    expect(await testConnection(provider)).toBe('max_completion_tokens');
    expect(fetch).toHaveBeenCalledTimes(2);
    vi.mocked(fetch).mockClear().mockResolvedValue(success({ title: 'Result' }));
    await requestJson(provider, 'System', { articles: [] }, 2048, 'max_completion_tokens');
    expect(fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string);
    expect(body.max_completion_tokens).toBe(2048); expect(body.max_tokens).toBeUndefined();
  });
  it('does not silently negotiate or repair a generation request', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ error: { message: 'Use max_completion_tokens' } }), { status: 400 }));
    await expect(requestJson(provider, 'System', [], 2048)).rejects.toMatchObject({ code: 'bad_request' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('requires the structured connection test to succeed', async () => {
    vi.mocked(fetch).mockResolvedValue(success({ ok: false }));
    await expect(testConnection(provider)).rejects.toMatchObject({ code: 'invalid_response' });
  });
  it('checks account state before each connection-test request', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'Use max_completion_tokens' } }), { status: 400 }));
    const guard = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('changed'));
    await expect(testConnection(provider, guard)).rejects.toThrow('changed');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('disables Anthropic SDK retries and bounds request duration', async () => {
    anthropic.create.mockResolvedValue({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"ok":true}' }] });
    expect(await requestJson({ ...provider, id: 'anthropic', protocol: 'anthropic', apiKey: 'test' }, 'System', {}, 1024)).toEqual({ ok: true });
    expect(anthropic.constructor).toHaveBeenCalledWith(expect.objectContaining({ maxRetries: 0, timeout: 60_000 }));
    expect(anthropic.create).toHaveBeenCalledTimes(1);
  });
  it('allows classification a longer deadline without changing generation defaults or retrying', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    try {
      vi.mocked(fetch).mockImplementation(async () => success({ groups: [], singletons: ['1'], vague: [], promotional: [] }));
      await requestJson(provider, 'Classification', [], 2048, 'max_tokens', 120_000);
      expect(timeout).toHaveBeenLastCalledWith(120_000);
      await requestJson(provider, 'Generation', {}, 2048);
      expect(timeout).toHaveBeenLastCalledWith(60_000);
      anthropic.create.mockRejectedValue(new Error('Provider failed'));
      await expect(requestJson({ ...provider, protocol: 'anthropic', apiKey: 'test' }, 'Classification', [], 2048, 'max_tokens', 120_000)).rejects.toThrow();
      expect(anthropic.constructor).toHaveBeenCalledWith(expect.objectContaining({ maxRetries: 0, timeout: 120_000 }));
      expect(anthropic.create).toHaveBeenCalledTimes(1);
    } finally { timeout.mockRestore(); }
  });
});
