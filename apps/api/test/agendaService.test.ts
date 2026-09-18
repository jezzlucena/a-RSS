import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  define: vi.fn(), start: vi.fn(), stop: vi.fn(), cancel: vi.fn(),
  every: vi.fn(), now: vi.fn(), schedule: vi.fn(),
  sourceSelect: vi.fn(), pendingLimit: vi.fn(),
  sourceFind: vi.fn(), sourceUpdateMany: vi.fn(),
  pollSource: vi.fn(), processEntry: vi.fn(),
}));

vi.mock('agenda', async () => {
  const { EventEmitter } = await import('node:events');
  return {
    default: class extends EventEmitter {
      define = mocks.define;
      start = mocks.start;
      stop = mocks.stop;
      cancel = mocks.cancel;
      every = mocks.every;
      now = mocks.now;
      schedule = mocks.schedule;
      constructor() {
        super();
        queueMicrotask(() => this.emit('ready'));
      }
    },
  };
});
vi.mock('../src/models/source.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/models/source.js')>(),
  Source: { find: mocks.sourceFind, updateMany: mocks.sourceUpdateMany },
}));
vi.mock('../src/models/entry.js', () => ({
  Entry: { find: () => ({ select: () => ({ limit: mocks.pendingLimit }) }) },
}));
vi.mock('../src/jobs/pollSource.js', () => ({ pollSource: mocks.pollSource }));
vi.mock('../src/jobs/processEntry.js', () => ({ processEntry: mocks.processEntry }));
vi.mock('../src/services/logger.js', () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));

vi.mock('../src/services/briefings/scheduler.js', () => ({ initBriefingScheduler: vi.fn(), detachBriefingScheduler: vi.fn() }));

import { initAgenda, shutdownAgenda, pollNow, unschedulePoll } from '../src/services/agendaService.js';

function runJob(name: string, data = {}) {
  const definition = mocks.define.mock.calls.find(([jobName]) => jobName === name);
  if (!definition) throw new Error(`Missing job: ${name}`);
  return definition[2]({ attrs: { data } });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.sourceUpdateMany.mockResolvedValue({ modifiedCount: 0 });
  mocks.sourceFind.mockReturnValue({ select: mocks.sourceSelect });
  mocks.sourceSelect.mockResolvedValue([]);
  mocks.pendingLimit.mockResolvedValue([]);
  mocks.pollSource.mockResolvedValue({ inserted: 0, insertedIds: [] });
});
afterEach(() => shutdownAgenda());

describe('fixed feed schedule', () => {
  it('replaces only legacy repeating polls before starting one 30-minute job', async () => {
    await initAgenda();

    expect(mocks.cancel).toHaveBeenCalledOnce();
    expect(mocks.cancel).toHaveBeenCalledWith({
      name: 'poll-source', repeatInterval: { $exists: true },
    });
    expect(mocks.every).toHaveBeenCalledOnce();
    expect(mocks.every).toHaveBeenCalledWith('30 minutes', 'poll-all-sources');
    expect(mocks.cancel.mock.invocationCallOrder[0]).toBeLessThan(mocks.start.mock.invocationCallOrder[0]);
    expect(mocks.every.mock.invocationCallOrder[0]).toBeLessThan(mocks.start.mock.invocationCallOrder[0]);
  });

  it('fetches every current source on each cycle, including later imports and excluding deletions', async () => {
    await initAgenda();
    mocks.sourceSelect.mockResolvedValueOnce([{ id: 'a' }, { id: 'b' }]);
    await runJob('poll-all-sources');
    expect(mocks.sourceFind).toHaveBeenLastCalledWith({});
    expect(mocks.now.mock.calls).toEqual([
      ['poll-source', { sourceId: 'a' }], ['poll-source', { sourceId: 'b' }],
    ]);

    mocks.now.mockClear();
    mocks.sourceSelect.mockResolvedValueOnce([{ id: 'b' }, { id: 'imported' }]);
    await runJob('poll-all-sources');
    expect(mocks.now.mock.calls).toEqual([
      ['poll-source', { sourceId: 'b' }], ['poll-source', { sourceId: 'imported' }],
    ]);
  });

  it('allows immediate user fetches without moving the recurring schedule', async () => {
    await initAgenda();
    mocks.every.mockClear();
    mocks.cancel.mockClear();

    await pollNow('manual');
    expect(mocks.now).toHaveBeenCalledWith('poll-source', { sourceId: 'manual' });
    expect(mocks.every).not.toHaveBeenCalled();
    expect(mocks.cancel).not.toHaveBeenCalled();
  });

  it('keeps the schedule fixed through new entries, unchanged feeds and failed feeds', async () => {
    await initAgenda();
    mocks.every.mockClear();
    mocks.cancel.mockClear();
    mocks.pollSource
      .mockResolvedValueOnce({ inserted: 1, insertedIds: ['entry'] })
      .mockResolvedValueOnce({ inserted: 0, insertedIds: [] })
      .mockRejectedValueOnce(new Error('feed responded 503'));

    for (const sourceId of ['new', 'unchanged', 'failed']) {
      await runJob('poll-source', { sourceId });
    }
    expect(mocks.now).toHaveBeenCalledOnce();
    expect(mocks.now).toHaveBeenCalledWith('process-entry', { entryId: 'entry', attempt: 1 });
    expect(mocks.every).not.toHaveBeenCalled();
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.schedule).not.toHaveBeenCalled();
  });

  it('cancels a deleted source without cancelling the all-source schedule', async () => {
    await initAgenda();
    mocks.cancel.mockClear();
    await unschedulePoll('deleted');
    expect(mocks.cancel).toHaveBeenCalledOnce();
    expect(mocks.cancel).toHaveBeenCalledWith({ name: 'poll-source', 'data.sourceId': 'deleted' });
  });
});
