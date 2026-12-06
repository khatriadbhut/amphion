import type { RequestBudget } from '../ai/budget.js';
/** One shared rolling-minute dispatch queue per model; queue time counts against the deadline. */
export class ModelLimiter {
  private tails = new Map<string, Promise<void>>();
  private starts = new Map<string, number[]>();
  constructor(private limits: Record<string, number> = { 'gemini-3.8-flash': 10, 'gemini-3.5-flash-lite': 20 }) {
    if (Object.values(limits).some(n => !Number.isSafeInteger(n) || n < 1)) throw new Error('Model limits must be positive integer calls per minute');
  }
  async acquire(model: string, budget: RequestBudget, signal: AbortSignal): Promise<void> {
    const previous = this.tails.get(model) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>(resolve => { release = resolve; });
    this.tails.set(model, next);
    const endWait = budget.beginQueueWait();
    try {
      await waitTurn(previous, signal);
      const limit = this.limits[model] ?? 60;
      let starts = (this.starts.get(model) ?? []).filter(t => t > Date.now() - 60_000);
      while (starts.length >= limit) {
        await delay(Math.min(starts[0] + 60_000 - Date.now(), budget.remainingActiveMs()), signal);
        if (!budget.hasRemainingActiveMs()) throw new Error('timeout');
        starts = starts.filter(t => t > Date.now() - 60_000);
      }
      if (signal.aborted || !budget.hasRemainingActiveMs()) throw new Error('expired');
      starts.push(Date.now()); this.starts.set(model, starts);
    } finally {
      endWait();
      // A cancelled waiter may not let later calls overtake the waiter before it.
      void previous.then(release);
    }
  }
}
function waitTurn(previous: Promise<void>, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new Error('cancelled'));
    if (signal.aborted) { abort(); return; }
    signal.addEventListener('abort', abort, { once: true });
    void previous.then(() => { signal.removeEventListener('abort', abort); if (signal.aborted) abort(); else resolve(); });
  });
}
export function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(new Error('cancelled')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, Math.max(0, ms));
    if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true });
  });
}
