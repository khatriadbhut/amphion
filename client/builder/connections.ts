const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
interface Registry {
  isAdmin: boolean; sendsEnabled: boolean;
  sites: { domain: string; mode: string; approved: number; secretSet: number }[];
  connections: { id: string; destination: string; approved: number }[];
  apps: { id: string; title: string; perHour: number }[];
  requests: { appId: string; appTitle: string; domain: string }[];
  messages: { id: string; appId: string; destination: string; payload: unknown; sample: number; sentAt: string }[];
}
async function api<T = unknown>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(url, { method, credentials: 'same-origin', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error?.message ?? result.error ?? 'Could not save these settings.');
  return result;
}
function badgeCount(count: number) {
  const button = document.querySelector<HTMLButtonElement>('[data-panel="connect"]')!;
  let badge = button.querySelector<HTMLElement>('.badge');
  if (!badge) { badge = document.createElement('span'); badge.className = 'badge'; button.append(badge); }
  badge.hidden = !count; badge.textContent = String(count);
  badge.setAttribute('aria-label', `${count} sites awaiting approval`);
}
export async function updateConnectionsBadge() {
  const { pendingSites } = await api<{ pendingSites: number }>('/api/connections/status');
  badgeCount(pendingSites);
}
export async function renderConnections(box: HTMLElement, toast: (line: string) => void, active: () => boolean) {
  const data = await api<Registry>('/api/connections');
  badgeCount(data.isAdmin ? new Set(data.requests.map(r => r.domain)).size : 0);
  if (!active()) return;
  const disabled = data.isAdmin ? '' : 'disabled';
  const sites = new Map(data.sites.map(s => [s.domain, s]));
  for (const r of data.requests) if (!sites.has(r.domain)) sites.set(r.domain, { domain: r.domain, mode: 'read', approved: 0, secretSet: 0 });

  const limitsHtml = data.apps.length
    ? `<div class="quota-list">${data.apps.map(a => `<div class="quota-row"><label for="quota-${esc(a.id)}">${esc(a.title)}</label><input id="quota-${esc(a.id)}" class="quota-input" name="perHour" type="number" min="0" max="10000" value="${a.perHour}" data-app="${esc(a.id)}" data-initial="${a.perHour}" ${disabled}></div>`).join('')}</div>`
    : '<p class="hint">No apps yet.</p>';

  const messagesHtml = data.messages.length
    ? data.messages.map(m => `<details class="sink-message"><summary>${esc(m.destination)}${m.sample ? ' · draft' : ''}</summary><small>${esc(data.apps.find(a => a.id === m.appId)?.title ?? '')} · ${esc(new Date(m.sentAt).toLocaleString())}</small><pre>${esc(JSON.stringify(m.payload, null, 2))}</pre></details>`).join('')
    : '<p class="hint">No messages yet.</p>';

  box.innerHTML = `<div class="connections-panel">
    ${!data.isAdmin ? '<p class="hint">You can view connections. An admin can change them.</p>' : ''}
    <section class="conn-first"><h3>Send controls</h3><label class="connection-toggle"><input type="checkbox" id="sendsEnabled" ${data.sendsEnabled ? 'checked' : ''} ${disabled}><span>Sends enabled</span></label><p class="hint">Turning this off stops all sends.</p></section>
    <section><h3>Sites</h3>${[...sites.values()].map(s => `<form class="connection-site" data-domain="${esc(s.domain)}"><b>${esc(s.domain)}</b>
      ${data.requests.filter(r => r.domain === s.domain).map(r => `<small>Requested by ${esc(r.appTitle)}</small>`).join('')}
      <label>Access<select name="mode" ${disabled}><option value="read" ${s.mode === 'read' ? 'selected' : ''}>Read-only</option><option value="read_send" ${s.mode === 'read_send' ? 'selected' : ''}>Read and send</option></select></label>
      <label class="connection-toggle"><input name="approved" type="checkbox" ${s.approved ? 'checked' : ''} ${disabled}><span>Approved</span></label>
      <small>${s.secretSet ? 'Secret key stored on server' : 'No secret key'}</small>
      ${data.isAdmin ? '<label>Replace secret key<input name="secret" type="password" autocomplete="new-password" placeholder="Leave blank to keep it"></label><label class="connection-toggle"><input name="removeSecret" type="checkbox"><span>Remove key</span></label><button class="ghost" type="submit">Save site</button>' : ''}</form>`).join('') || '<p class="hint">No sites yet.</p>'}
      ${data.isAdmin ? '<details class="conn-fold conn-add"><summary><span>Add site</span></summary><div class="conn-fold-body"><form id="addSite" class="connection-form"><label>Domain<input name="domain" required maxlength="253" placeholder="api.example.com"></label><button class="wide" type="submit">Add site</button></form></div></details>' : ''}</section>
    <section><h3>Send connections</h3><p class="hint">No messages leave this builder.</p>
    ${data.connections.map(c => `<form class="connection-destination" data-id="${esc(c.id)}"><label>Destination<input name="destination" value="${esc(c.destination)}" required maxlength="160" ${disabled}></label><small>${esc(c.id)}</small><label class="connection-toggle"><input name="approved" type="checkbox" ${c.approved ? 'checked' : ''} ${disabled}><span>Approved</span></label>${data.isAdmin ? '<button class="ghost">Save connection</button>' : ''}</form>`).join('') || '<p class="hint">No send connections yet.</p>'}
    ${data.isAdmin ? '<details class="conn-fold conn-add"><summary><span>Add connection</span></summary><div class="conn-fold-body"><form id="addDestination" class="connection-form"><label>Connection name<input name="id" required pattern="[a-z][a-z0-9_]{0,47}" placeholder="ops_alerts"></label><label>Fixed destination<input name="destination" required maxlength="160" placeholder="Slack · #ops-alerts"></label><button class="wide">Add connection</button></form></div></details>' : ''}</section>
    <section><details class="conn-fold" id="connLimits"><summary><span>Send limits per app (${data.apps.length})</span><small>per hour</small></summary><div class="conn-fold-body">${limitsHtml}</div></details></section>
    <section><details class="conn-fold" id="connMessages"><summary><span>Local messages (${data.messages.length})</span></summary><div class="conn-fold-body">${messagesHtml}</div></details></section></div>`;

  const field = (form: HTMLFormElement, name: string) => form.elements.namedItem(name) as HTMLInputElement;
  const save = async (url: string, body: unknown, line: string) => {
    try { await api(url, 'PUT', body); toast(line); await renderConnections(box, toast, active); }
    catch (e) { toast((e as Error).message); }
  };
  const forms = (selector: string, fn: (form: HTMLFormElement) => Promise<unknown>) => box.querySelectorAll<HTMLFormElement>(selector).forEach(form => { form.onsubmit = e => { e.preventDefault(); void fn(form); }; });
  if (!data.isAdmin) return;
  box.querySelector<HTMLInputElement>('#sendsEnabled')!.onchange = e => { void save('/api/connections/controls', { sendsEnabled: (e.target as HTMLInputElement).checked }, 'Send controls saved.'); };
  forms('.connection-site', form => save('/api/connections/sites', { domain: form.dataset.domain, mode: field(form, 'mode').value, approved: field(form, 'approved').checked,
    ...(field(form, 'removeSecret').checked ? { secret: '' } : field(form, 'secret').value ? { secret: field(form, 'secret').value } : {}) }, 'Site saved.'));
  // Approval is an immediate admin toggle, including sites requested by an admin creator.
  box.querySelectorAll<HTMLInputElement>('.connection-site [name="approved"]').forEach(input => { input.onchange = () => input.form!.requestSubmit(); });
  forms('#addSite', form => save('/api/connections/sites', { domain: field(form, 'domain').value, mode: 'read', approved: false }, 'Site added. Use Approved to allow it for every app.'));
  forms('.connection-destination', form => save('/api/connections/destinations', { id: form.dataset.id, destination: field(form, 'destination').value, approved: field(form, 'approved').checked }, 'Connection saved.'));
  forms('#addDestination', form => save('/api/connections/destinations', { id: field(form, 'id').value, destination: field(form, 'destination').value, approved: false }, 'Connection added.'));

  box.querySelectorAll<HTMLInputElement>('.quota-input').forEach(input => {
    const commit = async () => {
      const prev = input.dataset.initial ?? '0';
      const raw = input.value.trim();
      const val = Number(raw);
      if (raw === '' || !Number.isFinite(val) || val < 0 || val > 10000 || !Number.isInteger(val)) {
        input.value = prev;
        return;
      }
      if (String(val) === prev) return;
      input.disabled = true;
      try {
        await api('/api/connections/quotas', 'PUT', { appId: input.dataset.app, perHour: val });
        input.dataset.initial = String(val);
        toast('Hourly limit saved.');
      } catch (e) {
        input.value = prev;
        toast((e as Error).message);
      } finally {
        input.disabled = false;
      }
    };
    input.addEventListener('blur', () => { void commit(); });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        input.blur();
      }
    });
  });
}
