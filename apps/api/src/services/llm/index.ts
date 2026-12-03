import { LLM_PROVIDER_BY_ID } from '@a-rss/shared';
import { decryptSecret } from '../userSecrets.js';
import { anthropicAdapter } from './anthropic.js';
import { createOpenAiCompatibleAdapter } from './openaiCompatible.js';
import { SummaryParseError } from './prompt.js';
import { activeProviderId, credentialFor, effectiveDefaultModel, managedProviderKey, type UserLlmState } from './catalog.js';
import { SummarizeError, type DeltaHandler, type LlmAdapter, type ResolvedProvider, type SummarizeInput, type SummarizeResult } from './types.js';

export { SummarizeError } from './types.js';
export type { ResolvedProvider, SummarizeInput, SummarizeResult, SummarizeArticle, DeltaHandler } from './types.js';
export { buildLlmSettings, normalizeBaseUrl, isConfigured, activeProviderId, credentialFor, effectiveDefaultModel, managedProviderKey, initialProviderId } from './catalog.js';
export type { UserLlmState, StoredLlmCredential } from './catalog.js';

export const NOT_CONFIGURED_MESSAGE = 'Choose an AI provider and add its API key in Settings to summarize articles';
export const MANAGED_NOT_AVAILABLE_MESSAGE = 'The default AI provider is not available on this server. Choose another provider in Settings to summarize articles';
// For failures of the managed provider that only the server's operator can fix (its key,
// quota or model name). The vendor-specific messages would send the reader to Settings to
// check a key they don't have.
const MANAGED_BROKEN_MESSAGE = 'The default AI provider is not working right now. Try again later, or choose another provider in Settings.';
const CUSTOM_INCOMPLETE_MESSAGE = 'Finish setting up your custom endpoint in Settings (base URL and model) to summarize articles';

const openAiCompatibleAdapter = createOpenAiCompatibleAdapter();

function adapterFor(provider: ResolvedProvider): LlmAdapter {
  return provider.protocol === 'anthropic' ? anthropicAdapter : openAiCompatibleAdapter;
}

/**
 * Turns the user's stored settings into something an adapter can call: the active provider,
 * its decrypted key, and the model/base URL with defaults applied. Throws a non-retryable
 * `llm_not_configured` when anything required is missing.
 */
export function resolveProvider(user: UserLlmState): ResolvedProvider {
  const id = activeProviderId(user);
  const def = LLM_PROVIDER_BY_ID[id];

  // The managed provider takes everything from the server: its key from the environment, its
  // model and host from the catalog. Anything stored on the account under its id is ignored.
  if (def.managed) {
    const serverKey = managedProviderKey();
    if (!serverKey || !def.defaultModel) {
      throw new SummarizeError('llm_not_configured', MANAGED_NOT_AVAILABLE_MESSAGE, false);
    }
    return { id, protocol: def.protocol, label: def.label, shortLabel: def.shortLabel, apiKey: serverKey, model: def.defaultModel, baseUrl: def.defaultBaseUrl };
  }

  const credential = credentialFor(user, id);

  const apiKey = credential?.apiKeyEnc ? decryptSecret(credential.apiKeyEnc) : null;
  if (!apiKey && def.requiresKey) {
    throw new SummarizeError('llm_not_configured', NOT_CONFIGURED_MESSAGE, false);
  }
  const model = credential?.model ?? effectiveDefaultModel(id);
  const baseUrl = id === 'custom' ? credential?.baseUrl ?? null : def.defaultBaseUrl;
  if (!model || (def.protocol === 'openai-compatible' && !baseUrl)) {
    throw new SummarizeError('llm_not_configured', CUSTOM_INCOMPLETE_MESSAGE, false);
  }
  return { id, protocol: def.protocol, label: def.label, shortLabel: def.shortLabel, apiKey, model, baseUrl };
}

export interface SummarizeOptions {
  /** Test seam; defaults to the adapter for the provider's protocol. */
  adapter?: LlmAdapter;
  /** Streams model text as it arrives. Without it the call is a plain request/response. */
  onDelta?: DeltaHandler;
  /** Called before the retry when text had already been streamed: whatever was shown is stale. */
  onReset?: () => void;
}

/** One call, one retry for upstream 5xx or an unparseable answer, then a classified error. */
export async function summarize(input: SummarizeInput, options: SummarizeOptions = {}): Promise<SummarizeResult> {
  const adapter = options.adapter ?? adapterFor(input.provider);
  let streamed = false;
  const onDelta: DeltaHandler | undefined = options.onDelta
    ? (text) => { streamed = true; options.onDelta?.(text); }
    : undefined;
  // The classified error is what the user reads; the vendor's own failure rides along as
  // `cause` so the caller can log what actually happened upstream.
  const classify = (err: unknown): SummarizeError => {
    const classified = adapter.classifyError(err, input.provider);
    classified.cause = err;
    if (LLM_PROVIDER_BY_ID[input.provider.id]?.managed && !classified.retryable) classified.message = MANAGED_BROKEN_MESSAGE;
    return classified;
  };
  try {
    return await adapter.callOnce(input, onDelta);
  } catch (err) {
    const retry = adapter.shouldRetryOnce(err) || err instanceof SummaryParseError;
    if (!retry) throw classify(err);
    if (streamed) options.onReset?.();
    try {
      return await adapter.callOnce(input, onDelta);
    } catch (retryErr) {
      throw classify(retryErr);
    }
  }
}
