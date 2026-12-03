import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import { Entry } from '../src/models/entry.js';
import { User } from '../src/models/user.js';
import { SummarizeError } from '../src/services/llm/types.js';

const mocks = vi.hoisted(() => ({ summarize: vi.fn(), resolveProvider: vi.fn() }));
vi.mock('../src/services/llm/index.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/services/llm/index.js')>(),
  summarize: mocks.summarize,
  resolveProvider: mocks.resolveProvider,
}));
vi.mock('../src/services/agendaService.js', () => ({ processEntryNow: vi.fn() }));

import { summarizeEntry } from '../src/controllers/entries.js';

const entryId = '65fffa1a2c5b9f0001a1b2c4';
const userId = '65fffa1a2c5b9f0001a1b2c5';
const paragraph = '<p>' + 'A perfectly ordinary sentence about the news of the day, long enough to extract. '.repeat(6) + '</p>';
const html = `<html><body><article><h1>Story</h1>${paragraph}${paragraph}${paragraph}</article></body></html>`;

function fetchedEntry() {
  return Entry.hydrate({ _id: entryId, userId, sourceId: '65fffa1a2c5b9f0001a1b2c6', guid: 'g', url: 'https://example.com/story', title: 'Story', publishedAt: new Date('2026-09-06T00:00:00Z'), rawHtml: html, processingState: 'fetched' });
}

function response() {
  const chunks: string[] = [];
  const res = {
    status: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis(), flushHeaders: vi.fn(),
    write: vi.fn((chunk: string) => { chunks.push(chunk); return true; }), end: vi.fn(), json: vi.fn(),
    chunks,
    events: () => chunks.join('').split('\n\n').filter(Boolean).map((frame) => {
      const [eventLine, dataLine] = frame.split('\n');
      return { event: eventLine.replace('event: ', ''), data: JSON.parse(dataLine.replace('data: ', '')) };
    }),
  };
  return res;
}
const request = (accept: string) => ({ userId, params: { id: entryId }, accepts: (types: string[]) => (accept === 'text/event-stream' ? 'text/event-stream' : types[0]), log: { error: vi.fn(), warn: vi.fn() } } as unknown as Request);
const next = vi.fn() as NextFunction;

afterEach(() => vi.restoreAllMocks());

describe('POST /entries/:id/summarize as a stream', () => {
  it('relays deltas and resets, stores the result, and ends with a summary event', async () => {
    const entry = fetchedEntry();
    vi.spyOn(Entry, 'findOne').mockResolvedValue(entry);
    const save = vi.spyOn(entry, 'save').mockResolvedValue(entry);
    vi.spyOn(User, 'findById').mockReturnValue({ select: vi.fn().mockResolvedValue(new User({ email: 'a@b.com' })) } as never);
    mocks.resolveProvider.mockReturnValue({ id: 'openai', model: 'm' });
    mocks.summarize.mockImplementation(async (_input, options) => {
      options.onDelta('Intro.\na');
      options.onReset();
      options.onDelta('Intro.\na\nb\nc');
      return { intro: 'Intro.', bullets: ['a', 'b', 'c'], model: 'm' };
    });

    const res = response();
    await summarizeEntry(request('text/event-stream'), res as unknown as Response, next);

    expect(res.set).toHaveBeenCalledWith(expect.objectContaining({ 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no' }));
    expect(res.flushHeaders).toHaveBeenCalledOnce();
    expect(res.flushHeaders.mock.invocationCallOrder[0]).toBeLessThan(res.write.mock.invocationCallOrder[0]);
    expect(res.events().map((e) => e.event)).toEqual(['delta', 'reset', 'delta', 'summary']);
    expect(res.events()[0].data).toEqual({ text: 'Intro.\na' });
    expect(res.events()[3].data).toMatchObject({ processingState: 'summarized', summary: { intro: 'Intro.', bullets: ['a', 'b', 'c'], model: 'm' } });
    expect(save).toHaveBeenCalledOnce();
    expect(entry.processingState).toBe('summarized');
    expect(res.end).toHaveBeenCalledOnce();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('sends generation failures as an error event carrying the API error body', async () => {
    const entry = fetchedEntry();
    vi.spyOn(Entry, 'findOne').mockResolvedValue(entry);
    const save = vi.spyOn(entry, 'save').mockResolvedValue(entry);
    vi.spyOn(User, 'findById').mockReturnValue({ select: vi.fn().mockResolvedValue(new User({ email: 'a@b.com' })) } as never);
    mocks.resolveProvider.mockReturnValue({ id: 'openai', model: 'm' });
    const failure = new SummarizeError('model_overloaded', 'Busy', true);
    failure.cause = new Error('upstream responded 503: high demand');
    mocks.summarize.mockRejectedValue(failure);

    const res = response();
    const req = request('text/event-stream');
    await summarizeEntry(req, res as unknown as Response, next);
    expect(res.events()).toEqual([{ event: 'error', data: { error: 'model_overloaded', message: 'Busy', retryable: true } }]);
    // The request log only shows a 200 for this, so the failure has to be logged by hand.
    expect(req.log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'model_overloaded', provider: 'openai', cause: 'upstream responded 503: high demand' }),
      'summarize failed',
    );
    expect(save).not.toHaveBeenCalled();
    expect(res.end).toHaveBeenCalledOnce();
  });

  it('keeps preconditions as HTTP errors before any headers are sent', async () => {
    vi.spyOn(Entry, 'findOne').mockResolvedValue(Entry.hydrate({ _id: entryId, userId, sourceId: '65fffa1a2c5b9f0001a1b2c6', guid: 'g', url: 'https://example.com', title: 'T', publishedAt: new Date(), processingState: 'pending' }));
    const res = response();
    await expect(summarizeEntry(request('text/event-stream'), res as unknown as Response, next)).rejects.toMatchObject({ status: 409, code: 'not_ready' });
    expect(res.flushHeaders).not.toHaveBeenCalled();
    expect(res.write).not.toHaveBeenCalled();
  });

  it('answers a cached summary as a single summary event, and JSON clients get JSON', async () => {
    const summarized = Entry.hydrate({ _id: entryId, userId, sourceId: '65fffa1a2c5b9f0001a1b2c6', guid: 'g', url: 'https://example.com', title: 'T', publishedAt: new Date(), processingState: 'summarized', summary: { intro: 'I', bullets: ['a', 'b', 'c'], model: 'm', generatedAt: new Date('2026-09-06T00:00:00Z') } });
    vi.spyOn(Entry, 'findOne').mockResolvedValue(summarized);
    const streamed = response();
    await summarizeEntry(request('text/event-stream'), streamed as unknown as Response, next);
    expect(streamed.events()).toEqual([{ event: 'summary', data: { processingState: 'summarized', summary: { intro: 'I', bullets: ['a', 'b', 'c'], model: 'm', generatedAt: '2026-09-06T00:00:00.000Z' } } }]);
    expect(mocks.summarize).not.toHaveBeenCalled();

    const plain = response();
    await summarizeEntry(request('application/json'), plain as unknown as Response, next);
    expect(plain.json).toHaveBeenCalledWith(expect.objectContaining({ processingState: 'summarized' }));
    expect(plain.write).not.toHaveBeenCalled();
  });
});
