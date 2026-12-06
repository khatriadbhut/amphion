// The sealed-frame lab page (builder side). Temporary until the real builder interface (step 5).
import { mountSealedFrame, saveFile, type BridgeHost } from '../bridge/host.js';
import { mountPendingPreview, type PendingPreview } from './pending.js';

const $ = (id: string) => document.getElementById(id)!;
const post = (url: string, body: unknown) => fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const log = (line: string) => { const l = $('log'); l.textContent = `${new Date().toLocaleTimeString()}  ${line}\n` + l.textContent; };

let current: { host: BridgeHost; iframe: HTMLIFrameElement } | undefined;

async function main() {
  let me = await fetch('/api/me', { credentials: 'same-origin' });
  if (me.status === 401) {
    const people = await (await fetch('/api/people')).json();
    const sel = document.createElement('select');
    for (const p of people) sel.append(new Option(`${p.name} · ${p.title}`, p.id));
    const go = document.createElement('button');
    go.textContent = 'Sign in';
    go.onclick = async () => { await post('/api/login', { userId: sel.value }); location.reload(); };
    $('who').append(sel, ' ', go);
    return;
  }
  const person = await me.json();
  $('who').textContent = `Signed in as ${person.name}`;
  const params = new URLSearchParams(location.search);
  if (params.has('job')) {
    const jobId = params.get('job')!;
    const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, { credentials: 'same-origin' });
    const job: { preview?: PendingPreview; error?: string } = await res.json();
    if (!res.ok || !job.preview || (params.has('revision') && job.preview.revisionId !== params.get('revision'))) {
      $('state').textContent = job.error ?? 'This preview is no longer current.';
      return;
    }
    $('state').textContent = 'Checking it opens…';
    current = mountPendingPreview($('stage'), jobId, job.preview, async body => {
      const reply = await post(`/api/jobs/${encodeURIComponent(jobId)}/preview`, body);
      if (!reply.ok) throw new Error((await reply.json()).error ?? 'Could not report preview');
      $('state').textContent = body.ok ? 'Preview ready' : `Preview error: ${body.error}`;
      document.body.dataset.previewReport = body.ok ? 'ready' : 'error';
    }, error => {
      document.body.dataset.previewError = String(error);
      $('state').textContent = String(error);
    });
    return;
  }
  const apps: { id: string; title: string }[] = await (await fetch('/api/lab/apps', { credentials: 'same-origin' })).json();
  for (const a of apps) {
    const b = document.createElement('button');
    b.textContent = a.title;
    b.dataset.app = a.id;
    b.onclick = () => open(a.id, a.title);
    $('apps').append(b, ' ');
  }
  const pick = apps.find((a) => a.title === params.get('app')) ?? apps[0];
  if (pick) await open(pick.id, pick.title);
  // ?also=<title> opens a second app beside it (to prove apps can't reach each other)
  const also = apps.find((a) => a.title === params.get('also'));
  if (also) {
    const r = await post(`/api/apps/${also.id}/frames`, { mode: 'draft' });
    const box = document.createElement('div');
    box.id = 'also';
    $('stage').append(box);
    mountSealedFrame(box, await r.json(), { onReady: () => { document.body.dataset.alsoReady = '1'; } });
  }
}

async function open(appId: string, title: string) {
  current?.host.kill('closed');
  current?.iframe.remove();
  $('state').textContent = `Opening ${title}…`;
  const r = await post(`/api/apps/${appId}/frames`, { mode: 'draft' });
  if (!r.ok) { $('state').textContent = (await r.json()).error; return; }
  const frame = await r.json();
  const params = new URLSearchParams(location.search);
  current = mountSealedFrame($('stage'), frame, {
    theme: params.get('theme') === 'dark' ? 'dark' : 'light',
    onHeight: (px) => { if (params.get('full')) current!.iframe.style.height = `${px}px`; },
    onReady: () => { $('state').textContent = `${title}: running (version ${frame.versionN})`; document.body.dataset.ready = '1'; },
    onError: (m) => { log(`app error: ${m}`); },
    onDead: (reason) => { $('state').innerHTML = `<span class="dead">${reason}</span>`; document.body.dataset.dead = reason; log(`bridge shut: ${reason}`); },
    onOpen: (url) => askToOpen(url),
    onDownload: (file) => { saveFile(file); log(`saved file ${file.name}`); },
    onLog: (e) => { if (!e.accepted || e.op === 'save') log(`${e.accepted ? 'accepted' : 'REJECTED'} ${e.reason}${e.op ? ' ' + e.op : ''}`); },
  });
  if (params.get('w')) { current.iframe.style.width = `${Number(params.get('w'))}px`; current.iframe.style.display = 'block'; current.iframe.style.margin = '0 auto'; }
  document.body.dataset.ready = '';
  document.body.dataset.dead = '';
}

/** Links from apps: never opened silently. Approved sites will open directly (step 7); here every link asks. */
function askToOpen(url: string) {
  const box = document.createElement('div');
  box.className = 'prompt';
  const u = new URL(url);
  box.innerHTML = `<div>The app wants to open:</div><div style="word-break:break-all;color:var(--ink)"><b>${u.host}</b>${u.pathname}${u.search.replace(/</g, '&lt;')}</div>`;
  const yes = document.createElement('button'); yes.textContent = 'Open in new tab';
  const no = document.createElement('button'); no.textContent = 'Don’t open';
  yes.onclick = () => { window.open(url, '_blank', 'noopener,noreferrer'); box.remove(); };
  no.onclick = () => box.remove();
  box.append(yes, ' ', no);
  $('prompts').prepend(box);
}

main();
