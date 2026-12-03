import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useAuthStore } from '@/stores/auth';
import { useFeedStore } from '@/stores/feed';
import { useThemeStore, type ThemePreference } from '@/stores/theme';
import { api } from '@/lib/api';
import type {
  FailedEntry,
  FailuresResponse,
  LlmProviderId,
  LlmProviderState,
  UpsertLlmCredentialRequest,
} from '@a-rss/shared';

import { DEFAULT_SPEECH_MODEL, DEFAULT_SPEECH_VOICE } from '@a-rss/shared';

const THEME_OPTIONS: ThemePreference[] = ['system', 'light', 'dark'];

export default function SettingsPage() {
  const me = useAuthStore((s) => s.me);
  const logout = useAuthStore((s) => s.logout);
  const themePreference = useThemeStore((s) => s.preference);
  const setThemePreference = useThemeStore((s) => s.setPreference);
  const changePassword = useAuthStore((s) => s.changePassword);
  const reloadMe = useAuthStore((s) => s.reloadMe);
  useEffect(() => { void reloadMe(); }, [reloadMe]);

  // Diagnostics is collapsed by default; the first page loads the first time it's opened.
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [failures, setFailures] = useState<FailedEntry[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const hasPassword = me?.authMethods.includes('password') ?? false;
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  async function handlePasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);
    if (newPassword.length < 8) {
      setPwError('New password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New passwords do not match');
      return;
    }
    setPwSaving(true);
    try {
      await changePassword(newPassword, hasPassword ? currentPassword : undefined);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwSuccess(hasPassword ? 'Password updated' : 'Password set');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Could not update password');
    } finally {
      setPwSaving(false);
    }
  }

  async function load(cursor: string | null = null) {
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({ limit: '20' });
      if (cursor) query.set('cursor', cursor);
      const data = await api<FailuresResponse>(`/entries/failures?${query}`);
      setFailures((prev) => (cursor ? [...(prev ?? []), ...data.items] : data.items));
      setNextCursor(data.nextCursor);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load failures');
    } finally {
      setLoading(false);
    }
  }

  function toggleDiagnostics() {
    const open = !diagnosticsOpen;
    setDiagnosticsOpen(open);
    if (open && failures === null && !loading) void load();
  }

  async function handleRetry(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await api(`/entries/${id}/retry`, { method: 'POST' });
      setFailures((prev) => prev?.filter((f) => f.id !== id) ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retry failed');
    } finally {
      setBusyId(null);
    }
  }

  /** Hides the article for good — it also leaves the feed and the unread counts. */
  async function handleDismiss(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await api(`/entries/${id}/dismiss`, { method: 'POST' });
      setFailures((prev) => prev?.filter((f) => f.id !== id) ?? null);
      useFeedStore.getState().removeEntry(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not dismiss the article');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <header className="border-b-2 border-ink pb-6">
        <p className="font-mono text-chip uppercase text-muted">Operating room</p>
        <h1 className="font-display mt-3 text-5xl font-semibold leading-[0.95] tracking-tight">
          Settings
        </h1>
      </header>

      <section className="mt-10">
        <h2 className="font-mono text-chip uppercase text-muted">Account</h2>
        {me && (
          <dl className="mt-4 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="font-mono text-chip uppercase text-muted">Email</dt>
            <dd className="font-display text-base">{me.email}</dd>
            {me.displayName && (
              <>
                <dt className="font-mono text-chip uppercase text-muted">Name</dt>
                <dd className="font-display text-base">{me.displayName}</dd>
              </>
            )}
            <dt className="font-mono text-chip uppercase text-muted">Sign-in</dt>
            <dd className="font-mono text-chip uppercase text-ink">
              {me.authMethods.join(' · ')}
            </dd>
          </dl>
        )}
        <button
          onClick={() => logout()}
          className="mt-6 border border-vermilion px-4 py-2 font-mono text-chip uppercase text-vermilion hover:bg-vermilion hover:text-paper"
        >
          Sign out
        </button>
      </section>

      <section className="mt-14 border-t-2 border-ink pt-8">
        <h2 className="font-mono text-chip uppercase text-muted">Appearance</h2>
        <h3 className="font-display mt-2 text-2xl font-semibold tracking-tight">Theme</h3>
        <p className="mt-2 max-w-prose text-sm text-muted">
          Choose how a-RSS looks. “System” follows your device’s light or dark setting.
        </p>
        <div
          role="group"
          aria-label="Theme"
          className="mt-6 inline-flex border border-ink"
        >
          {THEME_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setThemePreference(opt)}
              aria-pressed={themePreference === opt}
              className={`border-l border-ink px-5 py-2 font-mono text-chip uppercase transition-colors first:border-l-0 ${
                themePreference === opt
                  ? 'bg-ink text-paper'
                  : 'text-ink hover:bg-ink hover:text-paper'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      </section>

      <AIProviderSection />
      <SpeechSection />

      <section className="mt-14 border-t-2 border-ink pt-8">
        <h2 className="font-mono text-chip uppercase text-muted">Password</h2>
        <h3 className="font-display mt-2 text-2xl font-semibold tracking-tight">
          {hasPassword ? 'Change password' : 'Set a password'}
        </h3>
        <p className="mt-2 max-w-prose text-sm text-muted">
          {hasPassword
            ? 'Update the password used to sign in with email. Other sessions will be signed out.'
            : 'Add a password so you can sign in with email, alongside your current method.'}
        </p>

        <form onSubmit={handlePasswordSubmit} className="mt-6 max-w-md space-y-5">
          {hasPassword && (
            <div>
              <label
                htmlFor="current-password"
                className="font-mono text-chip uppercase text-muted"
              >
                Current password
              </label>
              <input
                id="current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                className="mt-2 w-full border-0 border-b border-rule bg-transparent py-2 font-display text-base focus:border-ink focus:outline-none"
              />
            </div>
          )}
          <div>
            <label htmlFor="new-password" className="font-mono text-chip uppercase text-muted">
              New password
            </label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={8}
              required
              className="mt-2 w-full border-0 border-b border-rule bg-transparent py-2 font-display text-base focus:border-ink focus:outline-none"
            />
            <p className="mt-1 font-mono text-[11px] text-muted">At least 8 characters.</p>
          </div>
          <div>
            <label
              htmlFor="confirm-password"
              className="font-mono text-chip uppercase text-muted"
            >
              Confirm new password
            </label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              minLength={8}
              required
              className="mt-2 w-full border-0 border-b border-rule bg-transparent py-2 font-display text-base focus:border-ink focus:outline-none"
            />
          </div>

          {pwError && (
            <p
              role="alert"
              className="border-l-2 border-vermilion pl-3 text-sm text-vermilion-deep"
            >
              {pwError}
            </p>
          )}
          {pwSuccess && (
            <p className="border-l-2 border-ink pl-3 font-mono text-chip uppercase text-ink">
              {pwSuccess}
            </p>
          )}

          <button
            type="submit"
            disabled={pwSaving}
            className="border border-ink px-4 py-2 font-mono text-chip uppercase text-ink hover:bg-ink hover:text-paper disabled:opacity-50"
          >
            {pwSaving ? 'Saving…' : hasPassword ? 'Update password' : 'Set password'}
          </button>
        </form>
      </section>

      <section className="mt-14 border-t-2 border-ink pt-8">
        <div className="flex items-baseline justify-between gap-3">
          <button
            type="button"
            onClick={toggleDiagnostics}
            aria-expanded={diagnosticsOpen}
            aria-controls="diagnostics-panel"
            className="group text-left"
          >
            <h2 className="font-mono text-chip uppercase text-muted">Diagnostics</h2>
            <h3 className="font-display mt-2 flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <span
                aria-hidden
                className={`inline-block text-base text-muted transition-transform group-hover:text-ink ${
                  diagnosticsOpen ? 'rotate-90' : ''
                }`}
              >
                ▸
              </span>
              Recent processing failures
            </h3>
          </button>
          {diagnosticsOpen && (
            <button
              onClick={() => void load()}
              disabled={loading}
              className="font-mono text-chip uppercase text-muted hover:text-ink disabled:opacity-50"
            >
              {loading ? 'Loading…' : 'Refresh'}
            </button>
          )}
        </div>
        <p className="mt-2 max-w-prose text-sm text-muted">
          Entries the summarizer couldn't fetch or summarize. Common causes: pages that need a
          sign-in, unavailable archives, transient network errors. Retry re-fetches; Dismiss
          hides the article for good.
        </p>

        {diagnosticsOpen && (
          <div id="diagnostics-panel">
            {error && (
              <p
                role="alert"
                className="mt-4 border-l-2 border-vermilion pl-3 text-sm text-vermilion-deep"
              >
                {error}
              </p>
            )}

            {loading && failures === null && (
              <p className="mt-6 font-mono text-chip uppercase text-muted">Loading…</p>
            )}

            {failures && failures.length === 0 && (
              <p className="mt-6 font-display italic text-muted">
                All clear — nothing failed recently.
              </p>
            )}

            {failures && failures.length > 0 && (
              <ul className="mt-6 divide-y divide-rule border-y border-rule">
                {failures.map((f) => (
                  <li key={f.id} className="py-5">
                    <div className="flex items-baseline justify-between gap-4">
                      <p className="font-display text-lg text-ink">{f.title}</p>
                      <span className="flex-none font-mono text-chip uppercase text-muted">
                        {f.sourceTitle}
                      </span>
                    </div>
                    <a
                      href={f.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 block truncate font-mono text-[11px] text-muted underline-offset-2 hover:text-ink hover:underline"
                      title={f.url}
                    >
                      {f.url}
                    </a>
                    {f.error && (
                      <p className="mt-2 break-words font-mono text-[11px] text-vermilion-deep">
                        {f.error}
                      </p>
                    )}
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        onClick={() => void handleRetry(f.id)}
                        disabled={busyId !== null}
                        className="border border-ink px-3 py-1.5 font-mono text-chip uppercase text-ink hover:bg-ink hover:text-paper disabled:opacity-50"
                      >
                        {busyId === f.id ? 'Working…' : 'Retry'}
                      </button>
                      <button
                        onClick={() => void handleDismiss(f.id)}
                        disabled={busyId !== null}
                        title="Hide this article for good"
                        className="border border-rule px-3 py-1.5 font-mono text-chip uppercase text-muted hover:border-ink hover:text-ink disabled:opacity-50"
                      >
                        Dismiss
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {nextCursor && (
              <button
                onClick={() => void load(nextCursor)}
                disabled={loading}
                className="mt-6 w-full border border-rule py-3 font-mono text-chip uppercase text-muted hover:border-ink hover:text-ink disabled:opacity-50"
              >
                {loading ? 'Loading…' : 'Load more'}
              </button>
            )}
          </div>
        )}
      </section>

      <DeleteAccountSection />

      <section className="mt-14 border-t-2 border-ink pt-8">
        <h2 className="font-mono text-chip uppercase text-muted">Legal</h2>
        <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <Link to="/privacy" className="text-ink underline decoration-vermilion underline-offset-4 hover:text-vermilion">
            Privacy Policy
          </Link>
          <Link to="/terms" className="text-ink underline decoration-vermilion underline-offset-4 hover:text-vermilion">
            Terms and Conditions
          </Link>
        </p>
      </section>
    </div>
  );
}

/**
 * Which LLM summarizes articles for this account, and each provider's credentials. The
 * catalog (labels, defaults, console links) comes from /me so it stays in sync with the API.
 */
function AIProviderSection() {
  const me = useAuthStore((s) => s.me);
  const selectLlmProvider = useAuthStore((s) => s.selectLlmProvider);
  const saveLlmCredential = useAuthStore((s) => s.saveLlmCredential);
  const removeLlmCredential = useAuthStore((s) => s.removeLlmCredential);
  const [selecting, setSelecting] = useState(false);
  const [selectError, setSelectError] = useState<string | null>(null);

  const llm = me?.llm;
  const active = llm ? llm.providers.find((p) => p.id === llm.provider) ?? null : null;
  if (!llm || !active) return null;

  async function handleSelect(provider: LlmProviderId) {
    setSelecting(true);
    setSelectError(null);
    try {
      await selectLlmProvider(provider);
    } catch (err) {
      setSelectError(err instanceof Error ? err.message : 'Could not change provider');
    } finally {
      setSelecting(false);
    }
  }

  return (
    <section className="mt-14 border-t-2 border-ink pt-8">
      <h2 className="font-mono text-chip uppercase text-muted">AI provider</h2>
      <h3 className="font-display mt-2 text-2xl font-semibold tracking-tight">Summaries</h3>
      <p className="mt-2 max-w-prose text-sm text-muted">
        Article summaries are generated by the provider you choose. Every provider except the
        built-in default uses your own account there. Keys are encrypted at rest. Saved keys
        are shown masked, with only the last four characters visible.
      </p>

      <div className="mt-6 max-w-md">
        <label htmlFor="llm-provider" className="font-mono text-chip uppercase text-muted">
          Provider
        </label>
        <select
          id="llm-provider"
          value={llm.provider}
          disabled={selecting}
          onChange={(e) => void handleSelect(e.target.value as LlmProviderId)}
          className="mt-2 w-full border-0 border-b border-rule bg-transparent py-2 text-sm focus:border-ink focus:outline-none disabled:opacity-50"
        >
          {llm.providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
              {p.configured ? ' ✓' : ''}
            </option>
          ))}
        </select>
        {selectError && (
          <p role="alert" className="mt-3 border-l-2 border-vermilion pl-3 text-sm text-vermilion-deep">
            {selectError}
          </p>
        )}
      </div>

      {active.managed ? (
        <ManagedProviderPanel provider={active} />
      ) : (
        <ProviderPanel key={active.id} provider={active} onSave={saveLlmCredential} onRemove={removeLlmCredential} />
      )}
    </section>
  );
}

/**
 * The server-run default: its key and model belong to the server, so there is nothing to
 * enter. It can still be the saved selection on a server that no longer offers it, which is
 * the only time it shows as unavailable.
 */
function ManagedProviderPanel({ provider: p }: { provider: LlmProviderState }) {
  return (
    <div className="mt-6 max-w-md">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="font-mono text-chip uppercase text-muted">Status</dt>
        <dd className="font-mono text-chip uppercase text-ink">{p.configured ? 'Ready' : 'Unavailable'}</dd>
        <dt className="font-mono text-chip uppercase text-muted">Model</dt>
        <dd className="min-w-0 break-all font-mono">{p.defaultModel ?? 'Not set'}</dd>
      </dl>
      {p.configured ? (
        <p className="mt-3 text-sm text-muted">
          Summaries use the model this server provides. There is no key to add and nothing to set up.
        </p>
      ) : (
        <p role="alert" className="mt-3 border-l-2 border-vermilion pl-3 text-sm text-vermilion-deep">
          The default provider isn’t available on this server. Choose another provider to summarize articles.
        </p>
      )}
    </div>
  );
}

function ProviderPanel({
  provider: p,
  onSave,
  onRemove,
}: {
  provider: LlmProviderState;
  onSave: (id: LlmProviderId, body: UpsertLlmCredentialRequest) => Promise<void>;
  onRemove: (id: LlmProviderId) => Promise<void>;
}) {
  const isCustom = p.id === 'custom';
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(p.model ?? '');
  const [baseUrl, setBaseUrl] = useState(p.baseUrl ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Saved fields can change without switching providers (save, clear, or account refresh).
  useEffect(() => { setModel(p.model ?? ''); }, [p.model]);
  useEffect(() => { setBaseUrl(p.baseUrl ?? ''); }, [p.baseUrl]);

  const key = apiKey.trim();
  const keyLooksValid = key.length === 0 || key.length >= 8;
  const hasKeyToSave = key.length > 0 || p.configured || isCustom;
  const customComplete = !isCustom || (baseUrl.trim().length > 0 && model.trim().length > 0);
  const canSave = !saving && keyLooksValid && hasKeyToSave && customComplete;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (key.length > 0 && key.length < 8) {
      setError('That doesn’t look like a valid API key');
      return;
    }
    if (!p.configured && !isCustom && key.length === 0) {
      setError(`Enter an API key for ${p.label}`);
      return;
    }
    if (isCustom && !customComplete) {
      setError('Enter the base URL and the model name of your endpoint');
      return;
    }
    setSaving(true);
    try {
      const hadKey = p.configured;
      await onSave(p.id, {
        apiKey: key || undefined,
        model: model.trim() || null,
        baseUrl: isCustom ? baseUrl.trim() : undefined,
      });
      setApiKey('');
      setSuccess(key ? (hadKey ? 'API key replaced' : 'API key saved') : 'Settings saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings');
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove() {
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      await onRemove(p.id);
      setApiKey('');
      setModel('');
      setBaseUrl('');
      setSuccess('API key removed');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove API key');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-6 max-w-md">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="font-mono text-chip uppercase text-muted">Status</dt>
        <dd className="font-mono text-chip uppercase text-ink">{p.configured ? 'Configured' : 'Not set'}</dd>
        <dt className="font-mono text-chip uppercase text-muted">Current model</dt>
        <dd className="min-w-0 break-all font-mono">{p.model ?? p.defaultModel ?? 'Not set'}{!p.model && p.defaultModel && <span className="text-muted"> (default)</span>}</dd>
        <dt className="font-mono text-chip uppercase text-muted">Saved API key</dt>
        <dd className="font-mono">{p.apiKeyMasked ?? (p.configured && p.requiresKey ? 'Saved (hidden)' : 'Not set')}</dd>
        {(p.baseUrl ?? p.defaultBaseUrl) && <>
          <dt className="font-mono text-chip uppercase text-muted">Endpoint</dt>
          <dd className="min-w-0 break-all font-mono">{p.baseUrl ?? p.defaultBaseUrl}</dd>
        </>}
      </dl>

      <p className="mt-3 text-sm text-muted">
        {isCustom ? (
          <>
            Any OpenAI-compatible endpoint (Ollama, LM Studio, OpenRouter…). Leave the key blank
            if your server doesn’t need one.
          </>
        ) : p.consoleUrl ? (
          <>
            Get a key at{' '}
            <a
              href={p.consoleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-ink"
            >
              {new URL(p.consoleUrl).host}
            </a>
            .
          </>
        ) : null}
      </p>

      <form onSubmit={handleSubmit} className="mt-5 space-y-5">
        <div>
          <label htmlFor="llm-api-key" className="font-mono text-chip uppercase text-muted">
            {p.apiKeyMasked || (p.requiresKey && p.configured) ? 'Replace key' : 'API key'}
            {isCustom ? ' (optional)' : ''}
          </label>
          <input
            id="llm-api-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={p.apiKeyMasked ? 'Leave blank to keep the saved key' : p.keyPlaceholder ?? 'API key'}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            className="mt-2 w-full border-0 border-b border-rule bg-transparent py-2 font-mono text-sm tracking-tight focus:border-ink focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="llm-model" className="font-mono text-chip uppercase text-muted">
            Model
          </label>
          <input
            id="llm-model"
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder={p.defaultModel ?? 'e.g. llama3.1:8b'}
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="mt-2 w-full border-0 border-b border-rule bg-transparent py-2 font-mono text-sm tracking-tight focus:border-ink focus:outline-none"
          />
          {!isCustom && <p className="mt-1 text-xs text-muted">Leave blank for the default.</p>}
        </div>

        {isCustom && (
          <div>
            <label htmlFor="llm-base-url" className="font-mono text-chip uppercase text-muted">
              Base URL
            </label>
            <input
              id="llm-base-url"
              type="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="http://localhost:11434/v1"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              className="mt-2 w-full border-0 border-b border-rule bg-transparent py-2 font-mono text-sm tracking-tight focus:border-ink focus:outline-none"
            />
          </div>
        )}

        {error && (
          <p role="alert" className="border-l-2 border-vermilion pl-3 text-sm text-vermilion-deep">
            {error}
          </p>
        )}
        {success && (
          <p className="border-l-2 border-ink pl-3 font-mono text-chip uppercase text-ink">{success}</p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={!canSave}
            className="border border-ink px-4 py-2 font-mono text-chip uppercase text-ink hover:bg-ink hover:text-paper disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
          {p.configured && (
            <button
              type="button"
              onClick={() => void handleRemove()}
              disabled={saving}
              className="border border-vermilion px-4 py-2 font-mono text-chip uppercase text-vermilion hover:bg-vermilion hover:text-paper disabled:opacity-50"
            >
              Clear
            </button>
          )}
        </div>
      </form>
    </div>
  );
}


function SpeechSection() {
  const speech = useAuthStore((s) => s.me?.speech);
  const save = useAuthStore((s) => s.saveSpeechSettings);
  const remove = useAuthStore((s) => s.removeSpeechCredential);
  const [provider, setProvider] = useState<'system' | 'elevenlabs'>('system');
  const [apiKey, setApiKey] = useState('');
  const [voiceId, setVoiceId] = useState(DEFAULT_SPEECH_VOICE);
  const [modelId, setModelId] = useState(DEFAULT_SPEECH_MODEL);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  useEffect(() => {
    setProvider(speech?.provider ?? 'system');
    setVoiceId(speech?.voiceId ?? DEFAULT_SPEECH_VOICE);
    setModelId(speech?.modelId ?? DEFAULT_SPEECH_MODEL);
  }, [speech]);

  async function submit(clear = false) {
    setBusy(true); setError(null); setStatus(null);
    try {
      if (clear) await remove();
      else await save({ provider, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}), voiceId: voiceId.trim(), modelId: modelId.trim() });
      setApiKey('');
      setStatus(clear ? 'Key removed. Using the system voice.' : 'Read aloud settings saved.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save read aloud settings'); }
    finally { setBusy(false); }
  }

  return (
    <section className="mt-10 border-t border-rule pt-6">
      <h2 className="font-display text-2xl font-semibold">Read aloud</h2>
      <p className="mt-2 text-sm text-muted">Use the system voice or ElevenLabs on web, iOS and CarPlay. ElevenLabs receives the text you play and uses your account’s credits.</p>
      <form className="mt-4 max-w-xl space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <fieldset disabled={busy} className="space-y-4">
          <label className="block text-sm">Voice provider
            <select value={provider} onChange={(e) => setProvider(e.target.value as 'system' | 'elevenlabs')} className="mt-1 block w-full border border-rule bg-paper p-2 text-ink">
              <option value="system">System voice</option><option value="elevenlabs">ElevenLabs</option>
            </select>
          </label>
          {provider === 'elevenlabs' && <>
            <p className="text-sm text-muted">Saved API key: <span className="font-mono text-ink">{speech?.apiKeyMasked ?? (speech?.configured ? 'Saved (hidden)' : 'Not set')}</span></p>
            <label className="block text-sm">{speech?.configured ? 'Replace API key (optional)' : 'ElevenLabs API key'}
              <input type="password" autoComplete="new-password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} className="mt-1 block w-full border border-rule bg-paper p-2" />
            </label>
            <label className="block text-sm">Voice ID
              <input required value={voiceId} onChange={(e) => setVoiceId(e.target.value)} className="mt-1 block w-full border border-rule bg-paper p-2" />
            </label>
            <p className="text-sm text-muted">The default voice is George. Copy another voice ID from your <a href="https://elevenlabs.io/app/voice-library" target="_blank" rel="noreferrer" className="underline">ElevenLabs voice library</a>.</p>
            <label className="block text-sm">Model ID
              <input required value={modelId} onChange={(e) => setModelId(e.target.value)} className="mt-1 block w-full border border-rule bg-paper p-2" />
            </label>
            <p className="text-sm text-muted">Your API key is encrypted on the server. Leave it blank to keep the saved key.</p>
          </>}
          <div className="flex gap-3">
            <button type="submit" disabled={provider === 'elevenlabs' && !speech?.configured && !apiKey.trim()} className="border border-ink bg-ink px-4 py-2 text-paper disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>
            {speech?.configured && <button type="button" onClick={() => void submit(true)} className="border border-rule px-4 py-2 text-vermilion">Remove key</button>}
          </div>
        </fieldset>
        {error && <p role="alert" className="text-sm text-vermilion">{error}</p>}
        {status && <p role="status" className="text-sm text-muted">{status}</p>}
      </form>
    </section>
  );
}

// Deleting is immediate and permanent, so it takes two deliberate steps: open the form,
// then type the account's own email. The server checks the same thing (`confirmation_mismatch`).
// On success the auth store goes anonymous and RequireAuth sends the browser to the sign-in page.
function DeleteAccountSection() {
  const me = useAuthStore((s) => s.me);
  const deleteAccount = useAuthStore((s) => s.deleteAccount);
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!me) return null;
  const typed = confirmation.trim().toLowerCase();
  const matches = typed === me.email;

  function close() {
    setOpen(false);
    setConfirmation('');
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!matches || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteAccount(typed);
      toast('Your account has been deleted');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the account');
      setDeleting(false);
    }
  }

  return (
    <section className="mt-14 border-t-2 border-ink pt-8">
      <h2 className="font-mono text-chip uppercase text-muted">Danger zone</h2>
      <h3 className="font-display mt-2 text-2xl font-semibold tracking-tight">Delete account</h3>
      <p className="mt-2 max-w-prose text-sm text-muted">
        Permanently deletes your account and everything stored for it: your feeds and categories,
        the articles and summaries collected for you, your reading history, and any provider keys
        you saved. This takes effect immediately and cannot be undone. Export your feeds from the
        Sources page first if you want to keep the list.
      </p>

      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-6 border border-vermilion px-4 py-2 font-mono text-chip uppercase text-vermilion hover:bg-vermilion hover:text-paper"
        >
          Delete account…
        </button>
      ) : (
        <form onSubmit={handleSubmit} className="mt-6 max-w-md space-y-5">
          <div>
            <label htmlFor="delete-account-email" className="font-mono text-chip uppercase leading-normal text-muted">
              Type your email to confirm
            </label>
            <input
              id="delete-account-email"
              type="email"
              autoComplete="off"
              autoFocus
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              placeholder={me.email}
              aria-describedby="delete-account-hint"
              required
              className="mt-2 w-full border-0 border-b border-rule bg-transparent py-2 font-display text-base placeholder:text-muted/60 focus:border-ink focus:outline-none"
            />
            <p id="delete-account-hint" className="mt-1 font-mono text-[11px] text-muted">
              Enter {me.email} exactly.
            </p>
          </div>

          {error && (
            <p role="alert" className="border-l-2 border-vermilion pl-3 text-sm text-vermilion-deep">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={!matches || deleting}
              className="bg-vermilion px-4 py-2 font-mono text-chip uppercase text-paper hover:bg-vermilion-deep disabled:opacity-50"
            >
              {deleting ? 'Deleting…' : 'Delete my account permanently'}
            </button>
            <button
              type="button"
              onClick={close}
              disabled={deleting}
              className="border border-ink px-4 py-2 font-mono text-chip uppercase text-ink hover:bg-ink hover:text-paper disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
