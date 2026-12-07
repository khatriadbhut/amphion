import type { SharingInfo, SharingSource, ProspectLink } from '../../shared/sharing.js';

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const localDate = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
function ago(iso: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
  return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : minutes < 1440 ? `${Math.floor(minutes / 60)} h ago` : `${Math.floor(minutes / 1440)} days ago`;
}

interface ShareOptions {
  appId: string;
  api: <T = any>(path: string, method?: string, body?: unknown) => Promise<T>;
  toast: (text: string) => void;
  publish: () => Promise<void>;
  isCurrent: () => boolean;
}

/** Compact Obsidian dock panel. Each prospect form starts with an empty source selection. */
export async function mountSharing(root: HTMLElement, opts: ShareOptions) {
  const { api, appId, toast } = opts, base = `/api/apps/${appId}`;
  let disposed = false, tab: 'team' | 'prospect' = 'team', info: SharingInfo;
  let previewSeq = 0, previewId: string | undefined, previewTimer: ReturnType<typeof setTimeout> | undefined;
  let selected = new Set<string>();
  const dispose = () => {
    disposed = true; ++previewSeq; clearTimeout(previewTimer);
    if (previewId) void api(`${base}/prospect-links/${previewId}`, 'DELETE').catch(() => {});
  };
  const active = () => !disposed && root.isConnected && opts.isCurrent();
  const error = (message: string) => { if (active()) { const el = root.querySelector<HTMLElement>('[data-share-error]')!; el.textContent = message; el.hidden = false; } };
  const run = async (fn: () => Promise<void>) => {
    const el = root.querySelector<HTMLElement>('[data-share-error]'); if (el) el.hidden = true;
    try { await fn(); } catch (e) { error((e as Error).message); }
  };
  info = await api<SharingInfo>(`${base}/access`);
  if (!active()) return dispose;
  root.innerHTML = '<div class="tabs" role="tablist" aria-label="Share"><button role="tab" data-team>Team</button><button role="tab" data-prospect>Prospect link</button></div><p class="share-error" data-share-error role="alert" hidden></p><div data-share-body></div>';
  const body = root.querySelector<HTMLElement>('[data-share-body]')!;
  const sourcesHtml = (sources: SharingSource[]) => sources.map(s => `<div class="share-source"><b>${esc(s.label)}</b><small>${s.kind === 'collection' ? 'Saved entries' : 'Company query'}${s.patientDetails ? ' · Patient details' : ''}</small>${s.description ? `<small>${esc(s.description)}</small>` : ''}</div>`).join('') || '<p class="hint">This app has no saved entries or company queries.</p>';
  function tabs(next: typeof tab) {
    tab = next; ++previewSeq; clearTimeout(previewTimer);
    if (previewId) { void api(`${base}/prospect-links/${previewId}`, 'DELETE').catch(() => {}); previewId = undefined; }
    root.querySelectorAll<HTMLButtonElement>('[role=tab]').forEach(b => {
      const on = next === (b.hasAttribute('data-team') ? 'team' : 'prospect');
      b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on));
    });
    root.querySelector<HTMLElement>('[data-share-error]')!.hidden = true;
  }
  function team() {
    tabs('team');
    body.innerHTML = `<p class="hint">Use opens the app and enters data. Edit also changes its design, versions and code.</p><p class="hint">${esc(info.owner)} always has Edit as the creator.</p>
      <form data-access>${info.groups.map(g => {
        const level = info.access.edit.includes(g.id) ? 'edit' : info.access.use.includes(g.id) ? 'use' : 'none';
        return `<div class="share-group"><label for="share-${esc(g.id)}">${esc(g.name)}</label><select id="share-${esc(g.id)}" data-group="${esc(g.id)}" aria-label="${esc(g.name)} access">
          <option value="none" ${level === 'none' ? 'selected' : ''}>None</option><option value="use" ${level === 'use' ? 'selected' : ''} ${g.blockedReason ? 'disabled' : ''}>Use</option><option value="edit" ${level === 'edit' ? 'selected' : ''} ${g.blockedReason ? 'disabled' : ''}>Edit</option></select>
          ${g.blockedReason ? `<small>${esc(g.blockedReason)}</small>` : ''}</div>`;
      }).join('')}<button class="wide primary" type="submit">Save team access</button></form>
      <h4>What this app shows</h4>${info.teamSources.some(s => s.patientDetails) ? '<p class="hint">This app holds patient details.</p>' : ''}${sourcesHtml(info.teamSources)}
      <h4>Internal link</h4><p class="hint">${info.publishedVersion ? 'Only people with access can open this link.' : 'Publish a version to get its internal link.'}</p>${info.publishedVersion ? '<input class="share-input" data-app-link aria-label="App link" readonly><button class="wide" data-copy-internal>Copy link</button>' : '<button class="wide primary" data-publish>Publish</button>'}`;
    body.querySelector<HTMLFormElement>('[data-access]')!.onsubmit = e => {
      e.preventDefault(); void run(async () => {
        const button = body.querySelector<HTMLButtonElement>('[type=submit]')!;
        button.disabled = true;
        try {
          const access = { use: [] as string[], edit: [] as string[] };
          body.querySelectorAll<HTMLSelectElement>('[data-group]').forEach(s => { if (s.value === 'use' || s.value === 'edit') access[s.value].push(s.dataset.group!); });
          info.access = await api(`${base}/access`, 'PUT', access); toast('Saved team access.');
        } finally { button.disabled = false; }
      });
    };
    const link = body.querySelector<HTMLInputElement>('[data-app-link]');
    if (link) {
      link.value = `${location.origin}/?app=${encodeURIComponent(appId)}&mode=published`;
      body.querySelector<HTMLButtonElement>('[data-copy-internal]')!.onclick = () => { void run(async () => { await navigator.clipboard.writeText(link.value); toast('Copied the app link.'); }); };
    } else body.querySelector<HTMLButtonElement>('[data-publish]')!.onclick = () => { void run(async () => { await opts.publish(); info = await api(`${base}/access`); if (active() && tab === 'team') team(); }); };
  }

  async function updatePreview() {
    const seq = ++previewSeq;
    const old = previewId; previewId = undefined;
    if (old) void api(`${base}/prospect-links/${old}`, 'DELETE').catch(() => {});
    if (!active() || tab !== 'prospect') return;
    const container = body.querySelector<HTMLElement>('[data-preview]')!;
    container.textContent = 'Loading preview…';
    try {
      const preview = await api<{ id: string; url: string; versionN: number }>(`${base}/prospect-links/preview`, 'POST', { sources: [...selected], versionId: info.publishedVersion!.id });
      if (!active() || tab !== 'prospect' || seq !== previewSeq) { void api(`${base}/prospect-links/${preview.id}`, 'DELETE').catch(() => {}); return; }
      previewId = preview.id;
      const iframe = document.createElement('iframe'); iframe.title = `Published prospect preview v${preview.versionN}`;
      iframe.referrerPolicy = 'no-referrer'; iframe.src = preview.url;
      container.replaceChildren(iframe);
    } catch (e) { if (active() && seq === previewSeq) { container.textContent = 'Preview unavailable.'; error((e as Error).message); } }
  }

  async function links() {
    const list = await api<ProspectLink[]>(`${base}/prospect-links`);
    if (!active() || tab !== 'prospect') return;
    const box = body.querySelector<HTMLElement>('[data-links]')!;
    box.innerHTML = list.map(p => {
      const closed = !!p.revokedAt || p.expiresAt <= new Date().toISOString();
      return `<div class="prospect-link" data-link="${esc(p.id)}"><b>${esc(p.name)}</b><small>v${p.versionN} · ${p.revokedAt ? 'Revoked' : closed ? 'Expired' : `Expires ${esc(new Date(p.expiresAt).toLocaleDateString())}`}</small><small>Opened ${p.opens} ${p.opens === 1 ? 'time' : 'times'}${p.lastOpenedAt ? `, last ${esc(ago(p.lastOpenedAt))}` : ''}</small>${closed ? '' : '<div class="share-actions"><button class="ghost" data-copy>Copy link</button><button class="ghost" data-revoke>Revoke</button></div>'}</div>`;
    }).join('') || '<p class="hint">No prospect links yet.</p>';
    for (const p of list) {
      const row = box.querySelector<HTMLElement>(`[data-link="${p.id}"]`)!;
      const copy = row.querySelector<HTMLButtonElement>('[data-copy]');
      if (copy) copy.onclick = () => { void run(async () => { await navigator.clipboard.writeText(p.url); toast('Copied the prospect link.'); }); };
      const revoke = row.querySelector<HTMLButtonElement>('[data-revoke]');
      if (revoke) revoke.onclick = () => { void run(async () => { revoke.disabled = true; try { await api(`${base}/prospect-links/${p.id}`, 'DELETE'); await links(); toast('Revoked the prospect link.'); } finally { revoke.disabled = false; } }); };
    }
  }

  async function prospect() {
    tabs('prospect'); selected = new Set();
    body.textContent = 'Loading…';
    const seq = previewSeq;
    const latest = await api<SharingInfo>(`${base}/access`);
    if (!active() || tab !== 'prospect' || seq !== previewSeq) return;
    info = latest;
    if (!info.publishedVersion) { body.innerHTML = '<p class="hint">Publish a version before making a prospect link.</p>'; return; }
    body.innerHTML = `<p class="hint">A frozen copy of published v${info.publishedVersion.n}. Only the sources you tick are included. Changes cannot be saved.</p>
      <form data-prospect-form><label class="share-label">Prospect name<input class="share-input" name="name" required maxlength="120" autocomplete="off"></label>
      <h4>Data to include</h4>${info.sources.map(s => `<label class="share-check ${s.disabledReason ? 'off' : ''}"><input type="checkbox" data-source="${esc(s.id)}" ${s.disabledReason ? 'disabled' : ''}><span>${esc(s.label)}${s.patientDetails ? '<small>Patient details</small>' : ''}<small>${esc(s.disabledReason ?? s.description ?? 'Saved entries')}</small></span></label>`).join('') || '<p class="hint">This app has no data sources. Calculator inputs still work.</p>'}
      <label class="share-label">Expires<input class="share-input" type="datetime-local" name="expires" required value="${localDate(new Date(Date.now() + 30 * 86400_000))}" min="${localDate(new Date())}"></label>
      <h4>What the prospect will see · v${info.publishedVersion.n}</h4><div class="prospect-preview" data-preview></div><button class="wide primary" type="submit">Create prospect link</button></form>
      <p class="meta">People can still take screenshots.</p><h4>Prospect links</h4><button class="lnk" data-refresh>Refresh openings</button><div data-links></div>`;
    body.querySelectorAll<HTMLInputElement>('[data-source]').forEach(input => { input.onchange = () => {
      if (input.checked) selected.add(input.dataset.source!); else selected.delete(input.dataset.source!);
      // Clear the old preview immediately so it never shows data that was just unticked.
      body.querySelector<HTMLElement>('[data-preview]')!.textContent = 'Loading preview…';
      ++previewSeq; clearTimeout(previewTimer); previewTimer = setTimeout(() => { void updatePreview(); }, 150);
    }; });
    body.querySelector<HTMLButtonElement>('[data-refresh]')!.onclick = () => { void run(links); };
    body.querySelector<HTMLFormElement>('[data-prospect-form]')!.onsubmit = e => {
      e.preventDefault(); void run(async () => {
        const form = e.target as HTMLFormElement, button = form.querySelector<HTMLButtonElement>('[type=submit]')!;
        button.disabled = true;
        try {
          const reply = await api<{ url: string }>(`${base}/prospect-links`, 'POST', { name: (form.elements.namedItem('name') as HTMLInputElement).value,
            expiresAt: new Date((form.elements.namedItem('expires') as HTMLInputElement).value).toISOString(), sources: [...selected], versionId: info.publishedVersion!.id });
          if (!active() || tab !== 'prospect') return;
          await links();
          body.querySelector<HTMLInputElement>('[aria-label="New prospect link"]')?.remove();
          const copy = document.createElement('input'); copy.className = 'share-input'; copy.readOnly = true; copy.value = reply.url; copy.setAttribute('aria-label', 'New prospect link');
          form.after(copy); toast('Created the prospect link.');
          (form.elements.namedItem('name') as HTMLInputElement).value = '';
          (form.elements.namedItem('expires') as HTMLInputElement).value = localDate(new Date(Date.now() + 30 * 86400_000));
          selected.clear(); form.querySelectorAll<HTMLInputElement>('[data-source]').forEach(input => { input.checked = false; });
          await updatePreview();
        } finally { button.disabled = false; }
      });
    };
    await Promise.all([updatePreview(), links()]);
  }
  root.querySelector<HTMLButtonElement>('[data-team]')!.onclick = team;
  root.querySelector<HTMLButtonElement>('[data-prospect]')!.onclick = () => { void run(prospect); };
  team();
  return dispose;
}
