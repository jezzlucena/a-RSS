import type { SummarizeResponse, SummarizeStreamEvent } from '@a-rss/shared';
import { apiRaw, makeApiError } from '@/lib/api';
import { createSseParser } from '@/lib/sse';

/** What the card can show of a summary that is still arriving. */
export interface PartialSummary {
  intro: string | null;
  bullets: string[];
}

// Mirrors `splitSummaryLines` in the API's prompt.ts: markers a model may add despite the prompt.
const LINE_DECORATION = /^(?:(?:[-•*–—]|\d+[.)])\s+|(?:intro|bullet\s*\d)\s*:\s*)/i;

/**
 * Splits streamed model text into the lines the prompt promises: the intro, then three bullets.
 * The last line is usually incomplete while streaming and is shown as-is; the final, validated
 * summary replaces all of it when the `summary` event lands.
 */
export function partialSummary(text: string): PartialSummary {
  const lines = text
    .split('\n')
    .map((line) => line.trim().replace(LINE_DECORATION, '').trim())
    .filter((line) => line.length > 0);
  return { intro: lines[0] ?? null, bullets: lines.slice(1, 4) };
}

/**
 * `POST /entries/:id/summarize` as a stream. `onPartial` receives the whole text so far after
 * every delta (and an empty string when the server abandons an attempt and retries), so the
 * caller only ever renders the latest value. Resolves with the stored summary; rejects with an
 * `ApiError` for both HTTP failures and `error` events. A server that answers with plain JSON
 * (an older API) resolves without any partials.
 */
export async function streamSummary(id: string, onPartial: (text: string) => void): Promise<SummarizeResponse> {
  const path = `/entries/${id}/summarize`;
  const res = await apiRaw(path, { method: 'POST', headers: { Accept: 'text/event-stream' } });
  if (!/text\/event-stream/i.test(res.headers.get('content-type') ?? '')) {
    return JSON.parse(await res.text()) as SummarizeResponse;
  }
  if (!res.body) throw makeApiError(502, { error: 'empty_stream', message: 'The server sent an empty response.', retryable: true }, path, 'POST');

  let text = '';
  let outcome: { summary: SummarizeResponse } | { error: Error } | null = null;
  const parser = createSseParser(({ event, data }) => {
    if (outcome) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      return;
    }
    const message = { event, data: parsed } as SummarizeStreamEvent;
    switch (message.event) {
      case 'delta':
        text += message.data.text;
        onPartial(text);
        break;
      case 'reset':
        text = '';
        onPartial('');
        break;
      case 'summary':
        outcome = { summary: message.data };
        break;
      case 'error':
        // Same status split the JSON mode uses: 503 when retrying may help, 422 when it won't.
        outcome = { error: makeApiError(message.data.retryable ? 503 : 422, message.data, path, 'POST') };
        break;
    }
  });

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    parser.push(decoder.decode(value, { stream: true }));
  }
  parser.push(decoder.decode());
  parser.end();

  if (!outcome) {
    throw makeApiError(502, { error: 'stream_ended', message: 'The summary stream ended before a summary arrived. Try again.', retryable: true }, path, 'POST');
  }
  const settled = outcome as { summary: SummarizeResponse } | { error: Error };
  if ('error' in settled) throw settled.error;
  return settled.summary;
}
