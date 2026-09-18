import { createHash } from 'node:crypto';
import type { BriefingSettings } from '@a-rss/shared';
import { User, type UserDoc } from '../../models/user.js';
import { resolveProvider, SummarizeError, type ResolvedProvider } from '../llm/index.js';
import { testConnection, type TokenParameter } from './llm.js';

export class BriefingError extends Error {
  constructor(public code: string, message: string, public retryable = false) { super(message); }
}
export interface BriefingIssue { code: string; message: string; retryable: boolean }
export function issueFor(err: unknown): BriefingIssue {
  if (err instanceof SummarizeError || err instanceof BriefingError) return { code: err.code, message: err.message, retryable: err.retryable };
  return { code: 'briefings_failed', message: 'Briefings could not finish. Try again on the next run.', retryable: true };
}
export function providerFingerprint(user: UserDoc, provider = resolveProvider(user)): string {
  return createHash('sha256').update(JSON.stringify([
    user.llmRevision ?? 0, provider.id, provider.model, provider.baseUrl, provider.apiKey,
  ])).digest('hex');
}
export function buildBriefingSettings(user: UserDoc): BriefingSettings {
  const enabled = user.briefingsEnabled !== false;
  try {
    const fingerprint = providerFingerprint(user);
    const stored = user.briefingValidation;
    const matches = stored?.fingerprint === fingerprint;
    const validation = matches ? stored!.status as 'valid' | 'invalid' : 'untested';
    const error = matches && stored?.error ? {
      code: stored.error.code ?? 'invalid_response', message: stored.error.message ?? 'Test the connection again.', retryable: stored.error.retryable ?? false,
    } : null;
    return { enabled, configured: true, active: enabled && validation === 'valid', validation,
      validatedAt: matches ? stored!.checkedAt.toISOString() : null, error };
  } catch (err) {
    return { enabled, active: false, configured: false, validation: 'untested', validatedAt: null, error: issueFor(err) };
  }
}

/** Conditional update prevents a slow connection test from validating replacement credentials. */
export async function saveValidation(user: UserDoc, fingerprint: string, value: {
  status: 'valid' | 'invalid'; tokenParameter?: TokenParameter; error?: BriefingIssue | null;
}): Promise<void> {
  const revision = user.llmRevision ?? 0;
  await User.updateOne({ _id: user._id, ...(revision === 0
    ? { $or: [{ llmRevision: 0 }, { llmRevision: { $exists: false } }] }
    : { llmRevision: revision }) }, { $set: { briefingValidation: {
      fingerprint, checkedAt: new Date(), tokenParameter: value.tokenParameter ?? 'max_tokens',
      status: value.status, error: value.error ?? null,
    } } });
}
export async function validateProvider(user: UserDoc, provider: ResolvedProvider, force = false, beforeCall: () => Promise<void> = async () => {}): Promise<TokenParameter> {
  const fingerprint = providerFingerprint(user, provider);
  const saved = user.briefingValidation;
  if (!force && saved?.fingerprint === fingerprint) {
    if (saved.status === 'valid') return saved.tokenParameter as TokenParameter;
    if (saved.error && !saved.error.retryable) {
      throw new BriefingError(saved.error.code ?? 'invalid_response', saved.error.message ?? 'Test the connection in Settings.', false);
    }
  }
  try {
    const tokenParameter = await testConnection(provider, beforeCall);
    await saveValidation(user, fingerprint, { status: 'valid', tokenParameter });
    return tokenParameter;
  } catch (err) {
    if (!(err instanceof BriefingError)) await saveValidation(user, fingerprint, { status: 'invalid', error: issueFor(err) });
    throw err;
  }
}
export const invalidatesValidation = (err: unknown): boolean => err instanceof SummarizeError &&
  ['invalid_api_key', 'permission_denied', 'bad_request', 'llm_not_configured'].includes(err.code);
