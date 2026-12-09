import type { Express, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { requirePerson } from '../auth/sessions.js';
import { getApp } from '../apps/store.js';
import { canEdit } from '../apps/access.js';
import { Harness, JobError, TERMINAL, type JobRow } from './jobs.js';
import { openJobPreview } from './preview.js';
import { PATIENT_WARNING } from './patient.js';

export function mountHarness(app: Express, h: Harness) {
  const wrap = (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) => {
    try { fn(req, res); } catch (e) {
      if (e instanceof JobError) return res.status(e.status).json({ error: e.message });
      if (e instanceof z.ZodError) return res.status(400).json({ error: e.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ') });
      next(e);
    }
  };
  const editable = (req: Request, appId: string) => {
    const a = getApp(h.db, appId);
    if (!a) throw new JobError(404, 'No such app.');
    if (!canEdit(req.person!, a)) throw new JobError(403, 'Only editors can change this app.');
  };
  const authorized = (req: Request): JobRow => {
    const row = h.get(req.params.id);
    if (row.created_by !== req.person!.id) throw new JobError(403, 'This job belongs to another person.');
    if (row.app_id) editable(req, row.app_id);
    return row;
  };
  const reply = (res: Response, row: JobRow) => res.status(202).json({ jobId: row.id, ...(row.state === 'needs_confirmation' ? { state: row.state, warning: PATIENT_WARNING } : {}) });
  app.post('/api/build', requirePerson, wrap((req, res) => {
    const body = z.object({ request: z.string(), confirmPatientDetails: z.boolean().optional() }).strict().parse(req.body);
    reply(res, h.start('create', body.request, req.person!.id, undefined, body.confirmPatientDetails));
  }));
  app.post('/api/apps/:id/change', requirePerson, wrap((req, res) => {
    editable(req, req.params.id);
    const body = z.object({ message: z.string(), confirmPatientDetails: z.boolean().optional() }).strict().parse(req.body);
    reply(res, h.start('change', body.message, req.person!.id, req.params.id, body.confirmPatientDetails));
  }));
  app.get('/api/jobs/:id', requirePerson, wrap((req, res) => {
    const row = authorized(req);
    const c = h.live.get(row.id);
    res.setHeader('Cache-Control', 'no-store');
    const result = row.result ? JSON.parse(row.result) : undefined;
    res.json({ jobId: row.id, appId: row.app_id, kind: row.kind, state: row.state, request: row.request, error: row.error,
      events: h.db.prepare('SELECT seq, stage, text, at FROM job_events WHERE job_id = ? ORDER BY seq').all(row.id),
      budget: c?.budget.snapshot() ?? JSON.parse(row.budget), result,
      meta: c ? h.metadata(c) : JSON.parse(row.meta),
      // Option labels stay a plain list (scripts and older clients read them); descriptions and headers ride beside.
      questions: row.state !== 'waiting_for_answers' ? undefined : Array.isArray(result?.questions)
        ? result.questions.map((q: any) => typeof q.options?.[0] === 'string' ? q : { id: q.id, header: q.header, question: q.question,
            options: q.options.map((o: any) => o.label), descriptions: q.options.map((o: any) => o.description), guess: q.guess })
        : result?.question,
      warning: row.state === 'needs_confirmation' ? PATIENT_WARNING : undefined,
      preview: openJobPreview(h.db, row, req.person!.id, req.sessionId!) });
  }));
  app.get('/api/jobs/:id/events', requirePerson, wrap((req, res) => {
    const row = authorized(req);
    const raw = req.headers['last-event-id'] ?? req.query.after ?? '0';
    let seq = Number(raw);
    if (!Number.isSafeInteger(seq) || seq < 0) throw new JobError(400, 'Invalid event sequence.');
    res.status(200).set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    let timer: ReturnType<typeof setInterval> | undefined;
    const send = () => {
      try {
        authorized(req);
        const session = h.db.prepare('SELECT 1 FROM sessions WHERE id = ? AND expires_at > ?').get(req.sessionId, new Date().toISOString());
        if (!session) { res.end(); return; }
        const events = h.db.prepare('SELECT seq, stage, text, at FROM job_events WHERE job_id = ? AND seq > ? ORDER BY seq').all(row.id, seq) as { seq: number }[];
        for (const event of events) { seq = event.seq; res.write(`id: ${seq}\nevent: progress\ndata: ${JSON.stringify(event)}\n\n`); }
        if (TERMINAL.has(h.get(row.id).state)) res.end();
      } catch { res.end(); }
    };
    timer = setInterval(send, 250); timer.unref();
    res.on('close', () => clearInterval(timer)); send();
  }));
  app.post('/api/jobs/:id/answers', requirePerson, wrap((req, res) => {
    const row = authorized(req);
    const body = z.object({ justBuildIt: z.boolean().optional(), answers: z.record(z.string(), z.union([z.number().int(), z.string()])).optional(), assumptions: z.record(z.string(), z.string().max(300)).optional(), dismiss: z.boolean().optional(), confirmPatientDetails: z.boolean().optional() }).strict().parse(req.body);
    if (row.state === 'needs_confirmation') {
      if (!body.confirmPatientDetails) throw new JobError(400, 'Confirm patient details or submit an adjusted request.');
      h.confirm(row.id);
    } else {
      const next = h.answer(row.id, body);
      if (next) { reply(res, next); return; }
    }
    res.json({ jobId: row.id });
  }));
  app.post('/api/jobs/:id/cancel', requirePerson, wrap((req, res) => {
    const row = authorized(req); if (!TERMINAL.has(row.state)) h.cancel(row.id); res.json({ jobId: row.id });
  }));
  app.post('/api/jobs/:id/preview', requirePerson, wrap((req, res) => {
    const row = authorized(req);
    const body = z.object({ ok: z.boolean(), revisionId: z.string(), error: z.string().max(4000).optional(), pieceId: z.string().max(48).optional() }).strict().parse(req.body);
    h.preview(row.id, body.revisionId, body.ok, body.error, body.pieceId);
    res.json({ jobId: row.id, state: h.get(row.id).state });
  }));
  app.post('/api/jobs/:id/retry', requirePerson, wrap((req, res) => {
    const row = authorized(req);
    if (!['failed', 'cancelled'].includes(row.state)) throw new JobError(409, 'Only failed or cancelled jobs can be retried.');
    const body = z.object({ confirmPatientDetails: z.boolean().optional() }).strict().parse(req.body ?? {});
    reply(res, h.start(row.kind, row.request, req.person!.id, row.app_id ?? undefined, body.confirmPatientDetails));
  }));
}
