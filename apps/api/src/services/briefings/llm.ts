import Anthropic from '@anthropic-ai/sdk';
import { SummarizeError, type ResolvedProvider } from '../llm/types.js';
import { anthropicAdapter } from '../llm/anthropic.js';
import { createOpenAiCompatibleAdapter, UpstreamHttpError } from '../llm/openaiCompatible.js';
import { SummaryParseError } from '../llm/prompt.js';

export type TokenParameter = 'max_tokens' | 'max_completion_tokens';
export class TokenParameterError extends SummarizeError {
  constructor() { super('bad_request', 'This model requires a different token limit parameter. Test the connection again.', false); }
}
const compatible = createOpenAiCompatibleAdapter();

/** Briefings never retries a paid generation request, including at the SDK layer. */
export async function requestJson(
  provider: ResolvedProvider, system: string, input: unknown, maxTokens: number,
  tokenParameter: TokenParameter = 'max_tokens',
  timeoutMs = 60_000,
): Promise<unknown> {
  try {
    let text: string;
    if (provider.protocol === 'anthropic') {
      const client = new Anthropic({ apiKey: provider.apiKey!, maxRetries: 0, timeout: timeoutMs });
      const result = await client.messages.create({
        model: provider.model, max_tokens: maxTokens, system,
        messages: [{ role: 'user', content: JSON.stringify(input) }],
      });
      if (result.stop_reason === 'max_tokens') throw new SummaryParseError('Truncated response');
      text = result.content.filter((b) => b.type === 'text').map((b) => b.type === 'text' ? b.text : '').join('');
    } else {
      const result = await fetch(`${provider.baseUrl!.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST', signal: AbortSignal.timeout(timeoutMs),
        headers: { 'content-type': 'application/json', ...(provider.apiKey ? { authorization: `Bearer ${provider.apiKey}` } : {}) },
        body: JSON.stringify({ model: provider.model, [tokenParameter]: maxTokens, messages: [
          { role: 'system', content: system }, { role: 'user', content: JSON.stringify(input) },
        ] }),
      });
      const body = await result.json().catch(() => null);
      if (!result.ok) {
        const message = typeof body?.error?.message === 'string' ? body.error.message : null;
        if (result.status === 400 && tokenParameter === 'max_tokens' && /max_completion_tokens/i.test(message ?? '')) {
          throw new TokenParameterError();
        }
        throw new UpstreamHttpError(result.status, body, message);
      }
      const choice = body?.choices?.[0];
      if (!choice || choice.finish_reason === 'length') throw new SummaryParseError('Missing or truncated response');
      const content = choice.message?.content;
      text = Array.isArray(content)
        ? content.filter((p: { type?: string }) => p.type === 'text').map((p: { text: string }) => p.text).join('')
        : content;
    }
    if (typeof text !== 'string') throw new SummaryParseError('Missing response text');
    try { return JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')); }
    catch { throw new SummaryParseError('Invalid JSON'); }
  } catch (err) {
    if (err instanceof SummarizeError) throw err;
    const classified = (provider.protocol === 'anthropic' ? anthropicAdapter : compatible).classifyError(err, provider);
    // Provider errors sometimes echo request bodies. Keep diagnostics safe to persist/display.
    if (classified.code === 'bad_request') classified.message = 'The selected model rejected the request. Check the model and its context limit in Settings.';
    if (classified.code === 'unknown') classified.message = 'The selected AI provider could not complete the Briefings request.';
    throw classified;
  }
}

export async function testConnection(provider: ResolvedProvider, beforeCall: () => Promise<void> = async () => {}): Promise<TokenParameter> {
  const prompt = 'Return only the JSON object {"ok":true}. Do not add any other text.';
  let parameter: TokenParameter = 'max_tokens';
  let result: unknown;
  try { await beforeCall(); result = await requestJson(provider, prompt, { test: 'Briefings connection' }, 1024, parameter); }
  catch (err) {
    // Only the explicit connection test negotiates compatibility; generation never does.
    if (!(err instanceof TokenParameterError)) throw err;
    parameter = 'max_completion_tokens';
    await beforeCall();
    result = await requestJson(provider, prompt, { test: 'Briefings connection' }, 1024, parameter);
  }
  if (!result || typeof result !== 'object' || (result as { ok?: unknown }).ok !== true) {
    throw new SummarizeError('invalid_response', 'The model did not return the required structured response. Test another model or try again.', true);
  }
  return parameter;
}
