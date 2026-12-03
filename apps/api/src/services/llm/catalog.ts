import { LLM_PROVIDERS, LLM_PROVIDER_BY_ID, type LlmProviderId, type LlmSettings } from '@a-rss/shared';
import { env } from '../../config/env.js';
import { maskSavedSecret } from '../userSecrets.js';

/** The credential subdocument as stored on the user (see models/user.ts). */
export interface StoredLlmCredential {
  apiKeyEnc?: string | null;
  model?: string | null;
  baseUrl?: string | null;
}

/** The slice of a user document the LLM layer reads. Tolerates never-resaved legacy users. */
export interface UserLlmState {
  llm?: {
    provider?: string | null;
    credentials?: { get(id: string): StoredLlmCredential | undefined } | null;
  } | null;
}

/** Anthropic's default comes from the environment so ops can pin it; the rest from the catalog. */
export function effectiveDefaultModel(id: LlmProviderId): string | null {
  if (id === 'anthropic') return env.SUMMARIZER_MODEL;
  return LLM_PROVIDER_BY_ID[id].defaultModel;
}

/**
 * The server's own key for the managed "default" provider, or null when the operator hasn't
 * set one. Read on every call so a blank value in .env counts as unset.
 */
export function managedProviderKey(): string | null {
  return env.DEFAULT_LLM_API_KEY?.trim() || null;
}

/**
 * The provider a brand-new account starts on: the managed one when this server offers it, so
 * summaries work with no setup, otherwise Anthropic as before. It is written once, at account
 * creation. Existing accounts keep what they have, and `activeProviderId` still reads a
 * missing value as Anthropic, so adding or removing the server key never moves anyone.
 */
export function initialProviderId(): LlmProviderId {
  return managedProviderKey() ? 'default' : 'anthropic';
}

const BLOCKED_HOSTS = /^(169\.254\.\d+\.\d+|metadata\.google\.internal|fd00:ec2::254)$/i;

/**
 * Canonical form for a user-supplied base URL: trimmed, no trailing slashes, http(s) only.
 * The API will POST to this host, so link-local cloud metadata addresses are refused.
 */
export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  const url = new URL(trimmed);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Base URL must start with http:// or https://');
  }
  if (BLOCKED_HOSTS.test(url.hostname)) {
    throw new Error('That host is not allowed');
  }
  return trimmed;
}

export function credentialFor(user: UserLlmState, id: LlmProviderId): StoredLlmCredential | undefined {
  return user.llm?.credentials?.get(id) ?? undefined;
}

export function activeProviderId(user: UserLlmState): LlmProviderId {
  const stored = user.llm?.provider;
  return stored && stored in LLM_PROVIDER_BY_ID ? (stored as LlmProviderId) : 'anthropic';
}

/**
 * Custom endpoints count as configured once they have somewhere to send requests; the
 * managed provider is configured for everyone exactly when the server has its key.
 */
export function isConfigured(id: LlmProviderId, credential: StoredLlmCredential | undefined): boolean {
  const def = LLM_PROVIDER_BY_ID[id];
  if (def.managed) return managedProviderKey() !== null;
  if (def.requiresKey) return Boolean(credential?.apiKeyEnc);
  return Boolean(credential?.baseUrl && credential?.model);
}

/**
 * The `llm` block of GET /me includes a masked suffix, never a usable key or ciphertext.
 * The managed provider is listed only when the server can serve it, or when the account still
 * has it selected (so Settings can say it is unavailable instead of showing nothing). Nothing
 * about the server's key is exposed for it, not even a masked suffix.
 */
export function buildLlmSettings(user: UserLlmState): LlmSettings {
  const active = activeProviderId(user);
  return {
    provider: active,
    providers: LLM_PROVIDERS.filter((def) => !def.managed || def.id === active || managedProviderKey() !== null).map((def) => {
      if (def.managed) {
        return {
          id: def.id,
          label: def.label,
          shortLabel: def.shortLabel,
          protocol: def.protocol,
          configured: isConfigured(def.id, undefined),
          apiKeyMasked: null,
          model: null,
          defaultModel: def.defaultModel,
          baseUrl: null,
          defaultBaseUrl: null,
          keyPlaceholder: null,
          consoleUrl: null,
          requiresKey: def.requiresKey,
          managed: true,
        };
      }
      const credential = credentialFor(user, def.id);
      return {
        id: def.id,
        label: def.label,
        shortLabel: def.shortLabel,
        protocol: def.protocol,
        configured: isConfigured(def.id, credential),
        apiKeyMasked: maskSavedSecret(credential?.apiKeyEnc),
        model: credential?.model ?? null,
        defaultModel: effectiveDefaultModel(def.id),
        baseUrl: def.id === 'custom' ? credential?.baseUrl ?? null : null,
        defaultBaseUrl: def.defaultBaseUrl,
        keyPlaceholder: def.keyPlaceholder,
        consoleUrl: def.consoleUrl,
        requiresKey: def.requiresKey,
        managed: false,
      };
    }),
  };
}
