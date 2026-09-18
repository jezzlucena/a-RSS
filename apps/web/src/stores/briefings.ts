import { create } from 'zustand';
import type { Briefing, BriefingArticlePage, BriefingBucket, BriefingGenerateResponse, BriefingPage, BriefingSettings, BriefingStatus } from '@a-rss/shared';
import { api } from '@/lib/api';

export type BriefingsView = 'briefings' | BriefingBucket;
const message = (err: unknown) => err instanceof Error ? err.message : 'Briefings could not be loaded';
export const isBriefingRunActive = (status: BriefingStatus | null) => status?.run?.status === 'queued' || status?.run?.status === 'running';
interface BriefingsState {
  view: BriefingsView; unread: boolean; items: Briefing[]; articles: BriefingArticlePage['items'];
  cursor: string | null; status: BriefingStatus | null; loading: boolean; submitting: boolean; error: string | null;
  select: (view: BriefingsView, unread?: boolean) => void;
  reset: () => void; load: (more?: boolean) => Promise<void>; refreshStatus: () => Promise<void>;
  generate: () => Promise<void>; testConnection: () => Promise<void>; setEnabled: (enabled: boolean) => Promise<void>;
  setRead: (id: string, isRead: boolean) => Promise<void>;
}
let version = 0;
let statusRequest = 0;
let session = 0;
const initial = { view: 'briefings' as BriefingsView, unread: false, items: [], articles: [], cursor: null, status: null, loading: false, submitting: false, error: null };
export const useBriefingsStore = create<BriefingsState>((set, get) => ({
  ...initial,
  reset: () => { version++; statusRequest++; session++; set(initial); },
  select: (view, unread = get().unread) => {
    if (view === get().view && unread === get().unread) return;
    version++; set({ view, unread, items: [], articles: [], cursor: null, loading: false, error: null });
  },
  load: async (more = false) => {
    const { view, unread, cursor, loading } = get();
    if (loading || (more && !cursor)) return;
    const own = version;
    set({ loading: true, error: null });
    const params = new URLSearchParams({ limit: '30' });
    if (more && cursor) params.set('cursor', cursor);
    if (view === 'briefings' && unread) params.set('unread', '1');
    if (view !== 'briefings') params.set('bucket', view);
    try {
      if (view === 'briefings') {
        const page = await api<BriefingPage>(`/briefings?${params}`);
        if (own === version) set({ items: more ? [...get().items, ...page.items] : page.items, cursor: page.nextCursor });
      } else {
        const page = await api<BriefingArticlePage>(`/briefings/articles?${params}`);
        if (own === version) set({ articles: more ? [...get().articles, ...page.items] : page.items, cursor: page.nextCursor });
      }
    } catch (err) { if (own === version) set({ error: message(err) }); }
    finally { if (own === version) set({ loading: false }); }
  },
  refreshStatus: async () => {
    const request = ++statusRequest;
    try {
      const previous = get().status;
      const status = await api<BriefingStatus>('/briefings/status');
      if (request !== statusRequest) return;
      set({ status });
      if (status.run?.finishedAt && status.run.finishedAt !== previous?.run?.finishedAt) await get().load();
    } catch (err) { if (request === statusRequest) set({ error: message(err) }); }
  },
  generate: async () => {
    if (get().submitting || isBriefingRunActive(get().status)) return;
    const own = session;
    set({ submitting: true, error: null });
    try { await api<BriefingGenerateResponse>('/briefings/generate', { method: 'POST' }); if (own === session) await get().refreshStatus(); }
    catch (err) { if (own === session) set({ error: message(err) }); }
    finally { if (own === session) set({ submitting: false }); }
  },
  testConnection: async () => {
    if (get().submitting || isBriefingRunActive(get().status)) return;
    const own = session;
    set({ submitting: true, error: null });
    try { await api<BriefingGenerateResponse>('/me/llm/test', { method: 'POST' }); if (own === session) await get().refreshStatus(); }
    catch (err) { if (own === session) set({ error: message(err) }); }
    finally { if (own === session) set({ submitting: false }); }
  },
  setEnabled: async (enabled) => {
    const own = session;
    set({ submitting: true, error: null });
    try {
      await api<BriefingSettings>('/me/briefings', { method: 'PUT', body: { enabled } });
      if (own === session) await get().refreshStatus();
    } catch (err) { if (own === session) set({ error: message(err) }); }
    finally { if (own === session) set({ submitting: false }); }
  },
  setRead: async (id, isRead) => {
    const own = session;
    try {
      const result = await api<{ isRead: boolean }>(`/briefings/${id}/read`, { method: 'PUT', body: { isRead } });
      if (own !== session) return;
      set({ items: get().items.map((item) => item.id === id ? { ...item, isRead: result.isRead } : item) });
      await get().refreshStatus();
    } catch (err) { if (own === session) set({ error: message(err) }); }
  },
}));


/** One account-wide polling loop; page refresh never queues paid work. */
export function startBriefingsPolling(isVisible: () => boolean = () => !document.hidden): { stop: () => void; refresh: () => Promise<void> } {
  let cancelled = false;
  let inFlight = false;
  let timer: ReturnType<typeof setTimeout>;
  const schedule = () => {
    clearTimeout(timer);
    if (!cancelled) timer = setTimeout(tick, isBriefingRunActive(useBriefingsStore.getState().status) ? 3_000 : 60_000);
  };
  const tick = async () => {
    if (cancelled || inFlight) return;
    inFlight = true;
    try { if (isVisible()) await useBriefingsStore.getState().refreshStatus(); }
    finally { inFlight = false; schedule(); }
  };
  const unsubscribe = useBriefingsStore.subscribe((state, previous) => {
    if (!inFlight && isBriefingRunActive(state.status) && !isBriefingRunActive(previous.status)) schedule();
  });
  void tick();
  return { refresh: tick, stop: () => { cancelled = true; clearTimeout(timer); unsubscribe(); } };
}
