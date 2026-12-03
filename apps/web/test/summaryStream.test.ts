import { afterEach, expect, it, vi } from 'vitest';
import { createSseParser, type SseEvent } from '@/lib/sse';
import { partialSummary } from '@/lib/summaryStream';

afterEach(() => vi.unstubAllGlobals());

const sse = (...events: Array<[string, unknown]>) =>
  events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join('');

function streamResponse(chunks: string[], contentType = 'text/event-stream; charset=utf-8'): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'Content-Type': contentType } });
}

it('parses events split across arbitrary chunk boundaries', () => {
  const seen: SseEvent[] = [];
  const parser = createSseParser((e) => seen.push(e));
  const text = ': keep-alive\nevent: delta\ndata: {"text":"Hel\ndata: lo"}\n\ndata: plain\r\n\r\nevent: summary\ndata: {"a":1}\n\n';
  for (const char of text) parser.push(char);
  parser.end();
  expect(seen).toEqual([
    { event: 'delta', data: '{"text":"Hel\nlo"}' },
    { event: 'message', data: 'plain' },
    { event: 'summary', data: '{"a":1}' },
  ]);
});

it('splits streamed text into the intro and up to three bullets, stripping stray markers', () => {
  expect(partialSummary('')).toEqual({ intro: null, bullets: [] });
  expect(partialSummary('The intro so fa')).toEqual({ intro: 'The intro so fa', bullets: [] });
  expect(partialSummary('Intro.\n- First bullet\n2. Second bul')).toEqual({ intro: 'Intro.', bullets: ['First bullet', 'Second bul'] });
  expect(partialSummary('Intro.\na\nb\nc\nd').bullets).toEqual(['a', 'b', 'c']);
});

it('streams partial text, then resolves with the stored summary', async () => {
  vi.resetModules();
  const summary = { intro: 'Intro.', bullets: ['a', 'b', 'c'], model: 'm', generatedAt: '2026-09-06T00:00:00.000Z' };
  const fetcher = vi.fn().mockResolvedValue(streamResponse([
    sse(['delta', { text: 'Intro' }], ['delta', { text: '.\na' }]),
    sse(['reset', {}], ['delta', { text: 'Intro.\na\nb\nc' }]),
    sse(['summary', { summary, processingState: 'summarized' }]),
  ]));
  vi.stubGlobal('fetch', fetcher);
  const { streamSummary } = await import('@/lib/summaryStream');
  const partials: string[] = [];
  const response = await streamSummary('e1', (text) => partials.push(text));
  expect(partials).toEqual(['Intro', 'Intro.\na', '', 'Intro.\na\nb\nc']);
  expect(response).toEqual({ summary, processingState: 'summarized' });
  expect(fetcher.mock.calls[0][0]).toBe('/api/v1/entries/e1/summarize');
  expect(fetcher.mock.calls[0][1].headers.Accept).toBe('text/event-stream');
});

it('turns an error event into an ApiError with the server’s code and retryable flag', async () => {
  vi.resetModules();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(streamResponse([
    sse(['delta', { text: 'Half' }], ['error', { error: 'model_overloaded', message: 'Busy', retryable: true }]),
  ])));
  const { streamSummary } = await import('@/lib/summaryStream');
  await expect(streamSummary('e1', () => {})).rejects.toMatchObject({ code: 'model_overloaded', message: 'Busy', retryable: true, status: 503 });
});

it('keeps HTTP preconditions as ordinary ApiErrors and accepts a plain JSON answer from an older server', async () => {
  vi.resetModules();
  const fetcher = vi.fn()
    .mockResolvedValueOnce(new Response('{"error":"not_ready","message":"Not yet","retryable":true}', { status: 409 }))
    .mockResolvedValueOnce(new Response('{"summary":{"intro":"I","bullets":["a","b","c"],"model":"m","generatedAt":"2026-09-06T00:00:00.000Z"},"processingState":"summarized"}', { headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetcher);
  const { streamSummary } = await import('@/lib/summaryStream');
  await expect(streamSummary('e1', () => {})).rejects.toMatchObject({ code: 'not_ready', status: 409 });
  const partials: string[] = [];
  expect((await streamSummary('e1', (t) => partials.push(t))).summary.intro).toBe('I');
  expect(partials).toEqual([]);
});
