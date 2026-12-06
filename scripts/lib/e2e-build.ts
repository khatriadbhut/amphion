export interface DriverOptions { request: string; edit?: string; appId?: string }
export interface JobStatus {
  jobId: string; appId?: string | null; kind: 'create' | 'change'; state: string; error?: string | null; warning?: string;
  events: { stage: string; at: string }[];
  budget: { attemptsUsed: number; repairsUsed: number; wallMs: number };
  result?: { appId?: string; versionId?: string; decline?: { reason: string }; dismissed?: boolean };
  questions?: unknown;
  preview?: { revisionId: string; frameId: string; src: string };
  meta?: { calls?: unknown[]; seedReport?: unknown[] };
}
export interface DriverIO {
  request<T>(path: string, body?: unknown): Promise<T>;
  openPreview(jobId: string, revisionId: string): Promise<void>;
  wait(): Promise<void>;
  now(): number;
}
interface JobSummary {
  jobId: string; state: string; timingsMs: Record<string, number>; aiCalls: unknown[];
  repairs: number; versionId: string | null; appId: string | null; seedReport: unknown[]; error: string | null;
}
export interface DriverSummary extends Omit<JobSummary, 'jobId'> { jobs: JobSummary[] }

export function parseArgs(args: string[]): DriverOptions {
  const [request, ...flags] = args;
  if (!request?.trim() || request.startsWith('--')) throw new Error('Usage: e2e-build.ts "<request>" [--edit "<change>"] [--app-id id]');
  const options: DriverOptions = { request };
  for (let i = 0; i < flags.length; i += 2) {
    const flag = flags[i], value = flags[i + 1];
    if (!['--edit', '--app-id'].includes(flag) || !value?.trim() || value.startsWith('--')) throw new Error(`Invalid argument: ${flag}`);
    const key = flag === '--edit' ? 'edit' : 'appId';
    if (options[key] !== undefined) throw new Error(`Repeated argument: ${flag}`);
    options[key] = value;
  }
  return options;
}

function summarize(job: JobStatus): JobSummary {
  const timingsMs: Record<string, number> = {};
  job.events.forEach((event, i) => {
    const end = job.events[i + 1]?.at;
    if (end) timingsMs[event.stage] = (timingsMs[event.stage] ?? 0) + Math.max(0, Date.parse(end) - Date.parse(event.at));
  });
  return { jobId: job.jobId, state: job.state, timingsMs, aiCalls: job.meta?.calls ?? [],
    repairs: job.budget.repairsUsed, versionId: job.result?.versionId ?? null,
    appId: job.result?.appId ?? job.appId ?? null, seedReport: job.meta?.seedReport ?? [],
    error: job.warning ?? job.error ?? job.result?.decline?.reason ?? null };
}

/** Transport and preview mounting are injectable so the real harness can exercise this offline. */
export async function runBuildDriver(options: DriverOptions, io: DriverIO): Promise<DriverSummary> {
  const jobs: JobSummary[] = [];
  const finish = (): DriverSummary => {
    const last = jobs.at(-1)!;
    const timingsMs: Record<string, number> = {};
    for (const job of jobs) for (const [stage, ms] of Object.entries(job.timingsMs)) timingsMs[stage] = (timingsMs[stage] ?? 0) + ms;
    return { state: last.state, timingsMs, aiCalls: jobs.flatMap(j => j.aiCalls), repairs: jobs.reduce((n, j) => n + j.repairs, 0),
      versionId: [...jobs].reverse().find(j => j.versionId)?.versionId ?? null,
      appId: last.appId, seedReport: jobs.flatMap(j => j.seedReport), error: last.error, jobs };
  };
  try {
    await io.request('/api/login', { userId: 'usr_nora' });
    const follow = async (request: string, appId?: string): Promise<JobSummary> => {
      let { jobId } = await io.request<{ jobId: string }>(appId ? `/api/apps/${encodeURIComponent(appId)}/change` : '/api/build', appId ? { message: request } : { request });
      const mounted = new Set<string>();
      const answered = new Set<string>();
      const started = io.now();
      let latest: JobStatus | undefined;
      try {
        for (;;) {
          const job = latest = await io.request<JobStatus>(`/api/jobs/${encodeURIComponent(jobId)}`);
          if (['done', 'failed', 'cancelled', 'needs_confirmation'].includes(job.state)) return summarize(job);
          // Keeper questions have no guesses. Stop for a person instead of inventing an answer.
          if (job.state === 'waiting_for_answers') {
            if (job.kind === 'change') return { ...summarize(job), error: typeof job.questions === 'string' ? job.questions : 'An edit clarification needs your answer.' };
            if (!answered.has(jobId)) {
              answered.add(jobId);
              await io.request(`/api/jobs/${encodeURIComponent(jobId)}/answers`, { justBuildIt: true });
            }
          }
          if (job.preview && !mounted.has(job.preview.revisionId)) {
            mounted.add(job.preview.revisionId);
            await io.openPreview(jobId, job.preview.revisionId);
          }
          if (io.now() - started > 120_000) throw new Error('Timed out following the job after 120 s');
          await io.wait();
        }
      } catch (error) {
        // Keep measured calls/reports and ids when browser startup or polling fails.
        return { ...(latest ? summarize(latest) : { jobId, timingsMs: {}, aiCalls: [], repairs: 0, versionId: null, appId: appId ?? null, seedReport: [] }),
          state: 'driver_error', error: error instanceof Error ? error.message : String(error) };
      }
    };
    const first = await follow(options.request, options.appId);
    jobs.push(first);
    if (options.edit && first.state === 'done' && first.versionId && first.appId) jobs.push(await follow(options.edit, first.appId));
    return finish();
  } catch (error) {
    jobs.push({ jobId: '', state: 'driver_error', timingsMs: {}, aiCalls: [], repairs: 0, versionId: null,
      appId: options.appId ?? jobs.at(-1)?.appId ?? null, seedReport: [], error: error instanceof Error ? error.message : String(error) });
    return finish();
  }
}
