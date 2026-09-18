import { useEffect } from 'react';
import { useAuthStore } from '@/stores/auth';
import { isBriefingRunActive, useBriefingsStore } from '@/stores/briefings';

export function BriefingsSettings() {
  const { status, submitting, error, refreshStatus, setEnabled, testConnection } = useBriefingsStore();
  const llm = useAuthStore((s) => s.me?.llm);
  useEffect(() => { void refreshStatus(); }, [refreshStatus, llm]);
  const settings = status?.settings;
  return (
    <section className="space-y-4 border-t-2 border-rule pt-6">
      <h2 className="font-display text-2xl">Briefings</h2>
      <p className="text-sm text-muted">Group coverage from different feeds into a paragraph and three sourced bullet points. Uses your selected server-side AI every six hours. Connection tests and generation may incur provider charges. On-device AI is not used.</p>
      <label className="flex items-center gap-3">
        <input type="checkbox" checked={settings?.enabled ?? false} disabled={!settings || submitting} onChange={(e) => void setEnabled(e.target.checked)} />
        Generate Briefings automatically
      </label>
      <p className="text-sm text-muted" role="status">
        {!settings?.configured ? 'Set up an AI provider above to use Briefings.' : isBriefingRunActive(status) ? `Working: ${status?.run?.phase}…` : settings.validation === 'valid' ? 'Connection verified. ' + (settings.enabled ? 'Automatic generation is enabled.' : 'Generation is off. Saved history remains available.') : settings.validation === 'invalid' ? settings.error?.message : 'The connection must be tested before generation can start.'}
      </p>
      <button className="border border-ink px-3 py-2 font-mono text-chip uppercase disabled:opacity-50" disabled={!settings?.configured || submitting || isBriefingRunActive(status)} onClick={() => void testConnection()}>Test connection</button>
      {error && <p role="alert" className="text-sm text-vermilion">{error}</p>}
    </section>
  );
}
