// A hand-written app for the sealed-frame lab: uses the bridge the way generated apps will.
(async () => {
  const root = document.getElementById('root');
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) k === 'style' ? n.setAttribute('style', v) : (n[k] = v);
    for (const k of kids) n.append(k);
    return n;
  };
  document.body.setAttribute('style', 'margin:0;font:15px/1.5 system-ui, sans-serif;color:#1d1b19;background:#fdfcfc');
  root.setAttribute('style', 'padding:24px;max-width:640px');

  const me = await app.me();
  root.append(el('h1', { style: 'font-weight:500;font-size:22px;margin:0 0 4px' }, 'Sealed frame demo'));
  root.append(el('p', { style: 'margin:0 0 20px;color:#6b655e' }, `Signed in as ${me.name} (${me.title}). Everything below came through the bridge.`));

  const health = await app.query('customer_health');
  root.append(el('p', {}, `Company data: ${health.rows.length} customers via the read-only "customer_health" query.`));

  const list = el('ul', { id: 'notes' });
  const render = async () => {
    list.replaceChildren(...(await app.list('notes')).map((r) => el('li', {}, String(r.text))));
  };
  const input = el('input', { id: 'note', placeholder: 'Type a note' , style: 'padding:6px 8px;border:1px solid #ebe8e4;border-radius:8px'});
  const add = el('button', { id: 'add', textContent: 'Save note', style: 'margin-left:8px;padding:6px 12px;border-radius:8px;border:0;background:#000;color:#fff' });
  add.onclick = async () => { if (!input.value) return; await app.save('notes', { text: input.value }); input.value = ''; await render(); };
  root.append(el('h2', { style: 'font-weight:500;font-size:16px;margin:24px 0 8px' }, 'Notes (saved in this app)'), el('div', {}, input, add), list);
  const link = el('button', { id: 'open-link', textContent: 'Open useharmony.ai', style: 'margin-top:16px;padding:6px 12px;border-radius:8px;border:1px solid #ebe8e4;background:#fff' });
  link.onclick = () => app.open('https://useharmony.ai/');
  root.append(link);
  await render();
  app.ready();
})().catch((e) => { throw e; });
