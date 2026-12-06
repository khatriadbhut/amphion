import { mountSealedFrame } from '../bridge/host.js';

export interface PendingPreview { revisionId: string; frameId: string; src: string }

/** Pending builds use the same sealed iframe and private bridge as saved apps. */
export function mountPendingPreview(container: HTMLElement, jobId: string, preview: PendingPreview,
  report: (body: { revisionId: string; ok: boolean; error?: string }) => Promise<void>,
  onReportError: (error: unknown) => void) {
  let reported = false;
  const send = (ok: boolean, error?: string) => {
    if (reported) return;
    reported = true;
    void report({ revisionId: preview.revisionId, ok, ...(error ? { error: error.slice(0, 2000) } : {}) }).catch(onReportError);
  };
  container.dataset.job = jobId;
  container.dataset.revision = preview.revisionId;
  return mountSealedFrame(container, preview, {
    onReady: () => send(true),
    onError: message => send(false, message),
    onDead: reason => send(false, reason),
  });
}
