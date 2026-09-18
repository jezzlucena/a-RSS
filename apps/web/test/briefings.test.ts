import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Briefing, BriefingStatus } from '@a-rss/shared';
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));
import { useBriefingsStore, startBriefingsPolling } from '@/stores/briefings';
const status = (active = false): BriefingStatus => ({
  settings: { enabled: true, active: true, configured: true, validation: 'valid', validatedAt: null, error: null },
  run: active ? { id: 'run', status: 'running', phase: 'generation', counts: { candidates: 2, created: 0, vague: 0, promotional: 0, deferred: 0, failed: 0 }, startedAt: null, finishedAt: null, error: null } : null,
  unreadCount: 1, vagueCount: 0, promotionalCount: 0, nextRunAt: null,
});
const item = { id: 'briefing', isRead: false } as Briefing;
beforeEach(() => { api.mockReset(); useBriefingsStore.getState().reset(); });
afterEach(() => vi.useRealTimers());

it('loads and refreshes saved data without generating or summarizing', async () => {
  api.mockResolvedValueOnce({ items: [item], nextCursor: null }).mockResolvedValueOnce(status());
  await useBriefingsStore.getState().load(); await useBriefingsStore.getState().refreshStatus();
  expect(api.mock.calls.map(([url]) => url)).toEqual(['/briefings?limit=30', '/briefings/status']);
  expect(useBriefingsStore.getState().items).toEqual([item]);
});
it('loads both buckets without requesting summaries', async () => {
  api.mockResolvedValue({ items: [], nextCursor: null });
  useBriefingsStore.getState().select('vague'); await useBriefingsStore.getState().load();
  useBriefingsStore.getState().select('promotional'); await useBriefingsStore.getState().load();
  expect(api.mock.calls.map(([url]) => url)).toEqual(['/briefings/articles?limit=30&bucket=vague', '/briefings/articles?limit=30&bucket=promotional']);
});
it('paginates with a cursor and a separate unread filter', async () => {
  api.mockResolvedValueOnce({ items: [item], nextCursor: 'a/b+c' }).mockResolvedValueOnce({ items: [{ ...item, id: 'second' }], nextCursor: null });
  useBriefingsStore.getState().select('briefings', true);
  await useBriefingsStore.getState().load(); await useBriefingsStore.getState().load(true);
  expect(api.mock.calls[1][0]).toBe('/briefings?limit=30&cursor=a%2Fb%2Bc&unread=1');
  expect(useBriefingsStore.getState().items).toHaveLength(2);
});
it('ignores a stale list response after selecting another bucket', async () => {
  let finish!: (value: unknown) => void;
  api.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; })).mockResolvedValueOnce({ items: [], nextCursor: null });
  const pending = useBriefingsStore.getState().load();
  useBriefingsStore.getState().select('vague'); await useBriefingsStore.getState().load();
  finish({ items: [item], nextCursor: 'old' }); await pending;
  expect(useBriefingsStore.getState().items).toEqual([]); expect(useBriefingsStore.getState().cursor).toBeNull();
});
it('updates only Briefing read state', async () => {
  useBriefingsStore.setState({ items: [item] });
  api.mockResolvedValueOnce({ isRead: true }).mockResolvedValueOnce(status());
  await useBriefingsStore.getState().setRead(item.id, true);
  expect(api.mock.calls[0]).toEqual(['/briefings/briefing/read', { method: 'PUT', body: { isRead: true } }]);
  expect(useBriefingsStore.getState().items[0].isRead).toBe(true);
  expect(api.mock.calls.some(([url]) => url.startsWith('/entries/'))).toBe(false);
});
it('queues generation once and then reads status instead of sleeping a fixed time', async () => {
  api.mockResolvedValueOnce({ runId: 'run' }).mockResolvedValueOnce(status(true));
  await useBriefingsStore.getState().generate(); await useBriefingsStore.getState().generate();
  expect(api.mock.calls.map(([url]) => url)).toEqual(['/briefings/generate', '/briefings/status']);
});
it('retains history when generation is disabled', async () => {
  useBriefingsStore.setState({ items: [item] });
  const off = status(); off.settings.enabled = false; off.settings.active = false;
  api.mockResolvedValueOnce(off.settings).mockResolvedValueOnce(off);
  await useBriefingsStore.getState().setEnabled(false);
  expect(useBriefingsStore.getState().items).toEqual([item]);
  expect(api.mock.calls[0][1].body).toEqual({ enabled: false });
});
it('polls active work every three seconds and stops when disposed', async () => {
  vi.useFakeTimers(); api.mockResolvedValue(status(true));
  const polling = startBriefingsPolling(() => true);
  await vi.advanceTimersByTimeAsync(0); expect(api).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(2_999); expect(api).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1); expect(api).toHaveBeenCalledTimes(2);
  polling.stop(); await vi.advanceTimersByTimeAsync(60_000); expect(api).toHaveBeenCalledTimes(2);
});
it('re-arms idle polling when an explicit request starts a run', async () => {
  vi.useFakeTimers(); api.mockResolvedValue(status());
  const polling = startBriefingsPolling(() => true); await vi.advanceTimersByTimeAsync(0);
  useBriefingsStore.setState({ status: status(true) });
  api.mockResolvedValue(status(true)); await vi.advanceTimersByTimeAsync(3_000);
  expect(api).toHaveBeenCalledTimes(2); polling.stop();
});
it('does not fetch while hidden and does not queue paid work while polling', async () => {
  vi.useFakeTimers(); const polling = startBriefingsPolling(() => false);
  await vi.advanceTimersByTimeAsync(120_000); expect(api).not.toHaveBeenCalled(); polling.stop();
});
it('does not leak a late account error after reset', async () => {
  let reject!: (error: Error) => void;
  api.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
  const pending = useBriefingsStore.getState().generate(); useBriefingsStore.getState().reset();
  reject(new Error('Old account')); await pending;
  expect(useBriefingsStore.getState().error).toBeNull();
});
