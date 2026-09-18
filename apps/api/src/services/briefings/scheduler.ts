import type Agenda from 'agenda';
import type { Job } from 'agenda';
import { logger } from '../logger.js';
import { User } from '../../models/user.js';
import { Briefing } from '../../models/briefing.js';
import { BriefingRun } from '../../models/briefingRun.js';
import { buildBriefingSettings, BriefingError, issueFor } from './settings.js';
import { expireInterruptedRuns, requestRun, runBriefings, type RunTrigger } from './runs.js';

const DISPATCH = 'briefings-dispatch';
const RUN = 'briefings-run';
let scheduler: Agenda | null = null;
export async function enqueueBriefings(userId: string, trigger: RunTrigger = 'manual'): Promise<string> {
  if (!scheduler) throw new BriefingError('scheduler_unavailable', 'Briefings scheduling is temporarily unavailable.', true);
  const run = await requestRun(userId, trigger);
  if (run.status === 'queued') await scheduler.now(RUN, { runId: run.id });
  return run.id;
}
export async function enqueueIfEligible(userId: string): Promise<void> {
  const user = await User.findById(userId);
  if (user && user.briefingsEnabled !== false && buildBriefingSettings(user).configured) await enqueueBriefings(userId, 'enabled');
}
export async function nextBriefingRunAt(): Promise<Date | null> {
  if (!scheduler) return null;
  const jobs = await scheduler.jobs({ name: DISPATCH, type: 'single' });
  return jobs[0]?.attrs.nextRunAt ?? null;
}
export function detachBriefingScheduler(): void { scheduler = null; }
export async function initBriefingScheduler(agenda: Agenda): Promise<void> {
  scheduler = agenda;
  await Promise.all([BriefingRun.init(), Briefing.init()]);
  // Do not replay a running paid call after a crash. Only jobs that never started resume.
  await expireInterruptedRuns();
  agenda.define(DISPATCH, { concurrency: 1 }, async () => {
    await expireInterruptedRuns();
    for await (const user of User.find({ briefingsEnabled: { $ne: false } }).cursor()) {
      if (!buildBriefingSettings(user).configured) continue;
      try { await enqueueBriefings(user.id, 'scheduled'); }
      catch (err) { logger.warn({ userId: user.id, errorCode: issueFor(err).code }, 'briefings: account could not be queued'); }
    }
  });
  agenda.define(RUN, { concurrency: 2, lockLifetime: 120_000 }, async (job: Job) => {
    const { runId } = job.attrs.data as { runId: string };
    const changed = await runBriefings(runId);
    if (changed) {
      const run = await BriefingRun.findById(runId);
      if (run) await enqueueIfEligible(String(run.userId));
    }
  });
  await agenda.every('6 hours', DISPATCH);
  for await (const run of BriefingRun.find({ active: true, status: 'queued' }).cursor()) {
    await agenda.now(RUN, { runId: run.id });
  }
}
