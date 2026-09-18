import type { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  find: vi.fn(), select: vi.fn(), findOne: vi.fn(), findById: vi.fn(),
  pollNow: vi.fn(), pollSource: vi.fn(), processEntryNow: vi.fn(),
}));
vi.mock('../src/models/source.js', () => ({
  Source: { find: mocks.find, findOne: mocks.findOne, findById: mocks.findById },
  SOURCE_POLL_INTERVAL_MS: 30 * 60_000,
}));
vi.mock('../src/services/agendaService.js', () => ({
  pollNow: mocks.pollNow, processEntryNow: mocks.processEntryNow, unschedulePoll: vi.fn(),
}));
vi.mock('../src/jobs/pollSource.js', () => ({ pollSource: mocks.pollSource }));

import { refreshSource, refreshSources } from '../src/controllers/sources.js';

const userId = '65fffa1a2c5b9f0001a1b2c3';
const sourceId = '65fffa1a2c5b9f0001a1b2c4';
function response() {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  return res;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.find.mockReturnValue({ select: mocks.select });
});

describe('explicit fetching', () => {
  it('queues all of the requesting user’s sources immediately', async () => {
    const res = response();
    mocks.select.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);
    await refreshSources({ userId, body: {} } as Request, res as unknown as Response, vi.fn());

    expect(mocks.find).toHaveBeenCalledWith({ userId });
    expect(mocks.pollNow.mock.calls).toEqual([['a'], ['b']]);
    expect(res.status).toHaveBeenCalledWith(202);
    expect(res.json).toHaveBeenCalledWith({ enqueued: 2 });
  });

  it('processes entries discovered through a single-source refresh', async () => {
    const res = response();
    const source = { id: sourceId, title: 'Example', feedUrl: 'https://example.com/feed' };
    mocks.findOne.mockResolvedValue(source);
    mocks.findById.mockResolvedValue(source);
    mocks.pollSource.mockResolvedValue({ inserted: 1, insertedIds: ['new-entry', 'backfilled-entry'] });

    await refreshSource({ userId, params: { id: sourceId } } as unknown as Request, res as unknown as Response, vi.fn());
    expect(mocks.findOne).toHaveBeenCalledWith({ _id: sourceId, userId });
    expect(mocks.pollSource).toHaveBeenCalledWith(sourceId);
    expect(mocks.processEntryNow.mock.calls).toEqual([['new-entry'], ['backfilled-entry']]);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ id: sourceId, pollIntervalMs: 30 * 60_000 }));
  });

  it('does not fetch a source owned by another user', async () => {
    mocks.findOne.mockResolvedValue(null);
    await expect(refreshSource(
      { userId, params: { id: sourceId } } as unknown as Request,
      response() as unknown as Response, vi.fn(),
    )).rejects.toMatchObject({ status: 404 });
    expect(mocks.pollSource).not.toHaveBeenCalled();
    expect(mocks.processEntryNow).not.toHaveBeenCalled();
  });
});
