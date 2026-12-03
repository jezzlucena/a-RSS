import { afterEach, describe, it, expect } from 'vitest';
import { resolveProvider, buildLlmSettings, initialProviderId, normalizeBaseUrl, summarize, SummarizeError, type UserLlmState } from '../src/services/llm/index.js';
import { User } from '../src/models/user.js';
import { createOpenAiCompatibleAdapter } from '../src/services/llm/openaiCompatible.js';
import { encryptSecret } from '../src/services/userSecrets.js';
import { env } from '../src/config/env.js';

function user(provider: string, credentials: Record<string, { apiKeyEnc?: string | null; model?: string | null; baseUrl?: string | null }>): UserLlmState {
  const map = new Map(Object.entries(credentials));
  return { llm: { provider, credentials: { get: (id) => map.get(id) } } };
}

describe('resolveProvider', () => {
  it('decrypts the active key and applies the environment default for Anthropic', () => {
    const resolved = resolveProvider(user('anthropic', { anthropic: { apiKeyEnc: encryptSecret('sk-ant-secret') } }));
    expect(resolved).toMatchObject({ id: 'anthropic', protocol: 'anthropic', apiKey: 'sk-ant-secret', model: env.SUMMARIZER_MODEL, baseUrl: null });
  });

  it('applies catalog defaults and honors a model override', () => {
    const resolved = resolveProvider(user('gemini', { gemini: { apiKeyEnc: encryptSecret('AIza-secret'), model: 'gemini-2.5-pro' } }));
    expect(resolved.model).toBe('gemini-2.5-pro');
    expect(resolved.baseUrl).toBe('https://generativelanguage.googleapis.com/v1beta/openai');
    expect(resolveProvider(user('deepseek', { deepseek: { apiKeyEnc: encryptSecret('sk-deep') } })).model).toBe('deepseek-chat');
  });

  it('fails with llm_not_configured when the active provider has no key', () => {
    const err = (() => { try { resolveProvider(user('openai', { anthropic: { apiKeyEnc: encryptSecret('sk-ant') } })); } catch (e) { return e; } })();
    expect(err).toBeInstanceOf(SummarizeError);
    expect(err).toMatchObject({ code: 'llm_not_configured', retryable: false });
  });

  it('allows a keyless custom endpoint but requires its base URL and model', () => {
    const ok = resolveProvider(user('custom', { custom: { baseUrl: 'http://localhost:11434/v1', model: 'llama3.1:8b' } }));
    expect(ok).toMatchObject({ apiKey: null, baseUrl: 'http://localhost:11434/v1', model: 'llama3.1:8b' });
    expect(() => resolveProvider(user('custom', { custom: { model: 'llama3.1:8b' } }))).toThrow(SummarizeError);
    expect(() => resolveProvider(user('custom', { custom: { baseUrl: 'http://localhost:11434/v1' } }))).toThrow(SummarizeError);
  });

  it('treats users without any llm block as unconfigured Anthropic', () => {
    expect(() => resolveProvider({})).toThrow(SummarizeError);
    expect(buildLlmSettings({}).provider).toBe('anthropic');
  });
});

describe('normalizeBaseUrl', () => {
  it('trims trailing slashes and rejects non-http schemes and metadata hosts', () => {
    expect(normalizeBaseUrl(' https://api.example.com/v1/// ')).toBe('https://api.example.com/v1');
    expect(() => normalizeBaseUrl('ftp://example.com')).toThrow();
    expect(() => normalizeBaseUrl('http://169.254.169.254/latest')).toThrow();
  });
});

describe('buildLlmSettings', () => {
  it('reports saved settings and masked keys without exposing credentials', () => {
    const settings = buildLlmSettings(user('kimi', {
      kimi: { apiKeyEnc: encryptSecret('sk-kimi-private-1234'), model: 'saved-model-id' },
      custom: { baseUrl: 'http://localhost:1234/v1', model: 'local' },
    }));
    expect(settings.provider).toBe('kimi');
    expect(settings.providers.map((p) => p.id)).toEqual(['anthropic', 'openai', 'gemini', 'deepseek', 'qwen', 'kimi', 'custom']);
    const byId = Object.fromEntries(settings.providers.map((p) => [p.id, p]));
    expect(byId.kimi).toMatchObject({ configured: true, model: 'saved-model-id', apiKeyMasked: '••••••••1234' });
    expect(byId.custom).toMatchObject({ configured: true, baseUrl: 'http://localhost:1234/v1', model: 'local', requiresKey: false, apiKeyMasked: null });
    expect(byId.openai).toMatchObject({ configured: false, defaultModel: 'gpt-4.1-mini', baseUrl: null, apiKeyMasked: null });
    expect(byId.anthropic.defaultModel).toBe(env.SUMMARIZER_MODEL);
    expect(JSON.stringify(settings)).not.toContain('v1:');
    expect(JSON.stringify(settings)).not.toContain('apiKeyEnc');
    expect(JSON.stringify(settings)).not.toContain('sk-kimi-private');
  });
});

describe('the managed default provider', () => {
  const serverKey = 'AIza-server-owned-key-9876';
  afterEach(() => { env.DEFAULT_LLM_API_KEY = undefined; });

  it('is not offered, and cannot be resolved, on a server without its key', () => {
    expect(buildLlmSettings(user('openai', {})).providers.map((p) => p.id)).not.toContain('default');
    env.DEFAULT_LLM_API_KEY = '   ';
    expect(buildLlmSettings(user('openai', {})).providers.map((p) => p.id)).not.toContain('default');

    // Still selected from when the server had a key: listed so Settings can explain itself.
    const stranded = buildLlmSettings(user('default', {}));
    expect(stranded.providers[0]).toMatchObject({ id: 'default', configured: false, managed: true });
    const err = (() => { try { resolveProvider(user('default', {})); } catch (e) { return e; } })();
    expect(err).toMatchObject({ code: 'llm_not_configured', retryable: false });
    expect((err as Error).message).toContain('not available on this server');
  });

  it('is listed first and resolves to the server key and the pinned model, ignoring account data', () => {
    env.DEFAULT_LLM_API_KEY = serverKey;
    const account = user('default', { default: { apiKeyEnc: encryptSecret('sk-smuggled-user-key'), model: 'gemini-9-ultra', baseUrl: 'http://evil.example/v1' } });
    expect(resolveProvider(account)).toEqual({
      id: 'default', protocol: 'openai-compatible', label: 'Default', shortLabel: 'Gemini',
      apiKey: serverKey, model: 'gemini-3.5-flash-lite', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    });

    const settings = buildLlmSettings(account);
    expect(settings.providers.map((p) => p.id)).toEqual(['default', 'anthropic', 'openai', 'gemini', 'deepseek', 'qwen', 'kimi', 'custom']);
    expect(settings.providers[0]).toEqual({
      id: 'default', label: 'Default', shortLabel: 'Gemini', protocol: 'openai-compatible', configured: true, managed: true,
      apiKeyMasked: null, model: null, defaultModel: 'gemini-3.5-flash-lite', baseUrl: null, defaultBaseUrl: null,
      keyPlaceholder: null, consoleUrl: null, requiresKey: true,
    });
    expect(settings.providers.slice(1).every((p) => p.managed === false)).toBe(true);
    // Not even the last four characters of the server's key reach a client.
    expect(JSON.stringify(settings)).not.toContain('9876');
    expect(JSON.stringify(settings)).not.toContain('smuggled');
  });

  it('is where new accounts start when the server offers it, without moving anyone else', () => {
    expect(initialProviderId()).toBe('anthropic');
    env.DEFAULT_LLM_API_KEY = serverKey;
    expect(initialProviderId()).toBe('default');

    // What the auth controller creates: summaries work straight away, nothing else is preset.
    const created = new User({ email: 'new@example.com', llm: { provider: initialProviderId() } });
    expect(resolveProvider(created)).toMatchObject({ id: 'default', apiKey: serverKey, model: 'gemini-3.5-flash-lite' });
    expect([...created.llm.credentials.keys()]).toEqual([]);

    // Accounts that never stored a provider, or stored one, stay where they were.
    expect(buildLlmSettings({}).provider).toBe('anthropic');
    expect(buildLlmSettings(new User({ email: 'old@example.com' })).provider).toBe('anthropic');
    expect(buildLlmSettings(user('openai', {})).provider).toBe('openai');
  });

  it('keeps vendor wording for transient failures and hides fixes the reader cannot make', async () => {
    env.DEFAULT_LLM_API_KEY = serverKey;
    const provider = resolveProvider(user('default', {}));
    const input = { title: 'T', byline: null, publishedAt: new Date('2026-12-02T00:00:00Z'), articleText: 'Body '.repeat(50), provider };
    const failing = (status: number) => createOpenAiCompatibleAdapter(async () => new Response('{}', { status, headers: { 'content-type': 'application/json' } }));

    const rejectedKey = await summarize(input, { adapter: failing(401) }).catch((e) => e);
    expect(rejectedKey).toMatchObject({ code: 'invalid_api_key', retryable: false });
    expect(rejectedKey.message).toBe('The default AI provider is not working right now. Try again later, or choose another provider in Settings.');

    const overloaded = await summarize(input, { adapter: failing(503) }).catch((e) => e);
    expect(overloaded).toMatchObject({ code: 'model_overloaded', retryable: true, message: 'Gemini is temporarily unavailable. Try again shortly.' });
  });
});
