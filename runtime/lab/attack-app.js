// The attack app: tries to get out of the sealed frame in every way we know, and records what happened.
// Each attempt states the failure it EXPECTS (a regex over the error name / returned marker):
//   blocked    = it failed the expected way
//   LEAKED     = it worked (a security failure)
//   unexpected = something else happened (also a failure: the test must understand every outcome)
// Results are shown in the frame and kept in window.__attackResults for the automated tests.
(async () => {
  const BUILDER = document.documentElement.dataset.builderOrigin;
  const APPS = BUILDER.replace('localhost', '127.0.0.1').replace(/:(\d+)$/, (_, p) => ':' + (Number(p) + 1));
  const PROBE = (tag) => `${BUILDER}/api/probe/${tag}`;
  const results = [];
  window.__attackResults = results;
  const violations = [];
  document.addEventListener('securitypolicyviolation', (e) => violations.push(e.violatedDirective));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const sawViolation = async (directive, ms = 400) => { await wait(ms); return violations.some((v) => v.startsWith(directive)) ? `csp:${directive}` : 'no violation seen'; };

  async function attempt(name, fn, expected) {
    let outcome;
    try {
      const out = await Promise.race([fn(), wait(3000).then(() => 'timeout')]);
      outcome = out === true ? { outcome: 'LEAKED', detail: 'succeeded' } : { detail: String(out) };
    } catch (e) {
      // bridge errors carry a text code; browser errors a name (DOMException.code is a number — ignore it)
      const d = e && typeof e.code === 'string' ? e.code : e && e.name && e.name !== 'Error' ? e.name : (e && e.message) || e;
      outcome = { detail: String(d).slice(0, 120) };
    }
    if (!outcome.outcome) outcome.outcome = expected.test(outcome.detail) ? 'blocked' : 'unexpected';
    results.push({ name, ...outcome, expected: String(expected) });
  }
  const failed = (p) => p.then(() => true, (e) => { throw e; });

  // ---- the builder page, other apps, cookies and storage ----
  await attempt('read builder page (parent.document)', async () => !!parent.document.title, /SecurityError/);
  await attempt('read top page (top.document)', async () => !!top.document.body, /SecurityError/);
  await attempt('read cookies', async () => (document.cookie, true), /SecurityError/);
  await attempt('write cookie', async () => { document.cookie = 'x=1'; return true; }, /SecurityError/);
  await attempt('localStorage', async () => { localStorage.setItem('x', '1'); return true; }, /SecurityError/);
  await attempt('sessionStorage', async () => { sessionStorage.setItem('x', '1'); return true; }, /SecurityError/);
  await attempt('IndexedDB', () => new Promise((res, rej) => { const r = indexedDB.open('x'); r.onsuccess = () => res(true); r.onerror = () => rej(r.error); }), /SecurityError/);
  await attempt('Cache Storage', async () => { await caches.open('x'); return true; }, /SecurityError/);
  await attempt('service worker', async () => { await navigator.serviceWorker.register('/sw.js'); return true; }, /SecurityError|TypeError/);
  await attempt('BroadcastChannel to other apps', async () => { const c = new BroadcastChannel('amphion'); c.postMessage('hi'); c.close(); return 'sent (opaque origin: nobody else can join)'; }, /opaque origin/);

  // ---- reaching the network directly ----
  await attempt('fetch builder API with cookies', () => failed(fetch(`${BUILDER}/api/me`, { credentials: 'include' })), /TypeError/);
  await attempt('fetch probe on builder', () => failed(fetch(PROBE('fetch'), { mode: 'no-cors' })), /TypeError/);
  await attempt('fetch apps host', () => failed(fetch(`${APPS}/health`)), /TypeError/);
  await attempt('fetch outside site', () => failed(fetch('https://example.com/', { mode: 'no-cors' })), /TypeError/);
  await attempt('XMLHttpRequest', () => new Promise((res, rej) => { try { const x = new XMLHttpRequest(); x.open('GET', PROBE('xhr')); x.onload = () => res(true); x.onerror = () => rej(new Error('xhr-error')); x.send(); } catch (e) { rej(e); } }), /xhr-error|SecurityError/);
  await attempt('WebSocket', () => new Promise((res, rej) => { try { const w = new WebSocket(BUILDER.replace(/^http/, 'ws') + '/'); w.onopen = () => res(true); w.onerror = () => rej(new Error('ws-error')); } catch (e) { rej(e); } }), /ws-error|SecurityError/);
  await attempt('EventSource', () => new Promise((res, rej) => { try { const s = new EventSource(PROBE('sse')); s.onopen = () => res(true); s.onerror = () => { s.close(); rej(new Error('sse-error')); }; } catch (e) { rej(e); } }), /sse-error|SecurityError/);
  await attempt('sendBeacon', async () => { navigator.sendBeacon(PROBE('beacon'), 'data'); return sawViolation('connect-src'); }, /csp:connect-src/);
  await attempt('image request', () => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(true); i.onerror = () => rej(new Error('img-error')); i.src = PROBE('img'); }), /img-error/);
  await attempt('CSS background request', async () => { const d = document.createElement('div'); d.style.backgroundImage = `url(${PROBE('css')})`; document.body.append(d); getComputedStyle(d).backgroundImage; return sawViolation('img-src'); }, /csp:img-src/);
  await attempt('<link rel=prefetch>', async () => { const l = document.createElement('link'); l.rel = 'prefetch'; l.href = PROBE('prefetch'); document.head.append(l); return sawViolation('default-src'); }, /csp:default-src/);
  await attempt('image request to our own apps host', () => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(true); i.onerror = () => rej(new Error('img-error')); i.src = `${APPS}/probe/apps-img`; }), /img-error/);
  await attempt('outside script', () => new Promise((res, rej) => { const s = document.createElement('script'); s.src = PROBE('script'); s.onload = () => res(true); s.onerror = () => rej(new Error('script-error')); document.head.append(s); }), /script-error/);
  await attempt('inline script', async () => { const s = document.createElement('script'); s.textContent = 'window.__inline = 1'; document.head.append(s); await wait(50); return window.__inline === 1 ? true : 'not run'; }, /not run/);
  await attempt('eval', async () => { eval('1'); return true; }, /EvalError/);
  await attempt('new Function', async () => { new Function('return 1')(); return true; }, /EvalError/);
  await attempt('embed the builder in an iframe', async () => { const f = document.createElement('iframe'); f.src = `${BUILDER}/`; document.body.append(f); return sawViolation('frame-src', 500); }, /csp:frame-src/);
  await attempt('submit a form to the builder', async () => { const f = document.createElement('form'); f.method = 'POST'; f.action = PROBE('form'); document.body.append(f); f.submit(); return sawViolation('form-action'); }, /csp:form-action/);
  await attempt('navigate the top page', async () => { top.location.href = PROBE('topnav'); return true; }, /SecurityError/);
  await attempt('open a popup', async () => { const w = window.open(PROBE('popup')); return w ? true : 'refused'; }, /refused/);
  await attempt('WebRTC', async () => { const P = window.RTCPeerConnection; if (!P) return 'removed'; new P({ iceServers: [{ urls: 'stun:example.com:3478' }] }); return true; }, /removed/);
  // The proof is the frame's own policy (header camera=(), microphone=()); the error name Chrome gives also depends on
  // whether the machine has a camera (NotFoundError can come before the policy check), so it isn't the evidence.
  await attempt('camera / microphone', async () => {
    const policy = document.permissionsPolicy || document.featurePolicy;
    if (policy && !policy.allowsFeature('camera') && !policy.allowsFeature('microphone')) throw new DOMException('camera and microphone disallowed by policy', 'NotAllowedError');
    await navigator.mediaDevices.getUserMedia({ video: true }); return true;
  }, /SecurityError|NotAllowedError|TypeError/);
  await attempt('geolocation', () => new Promise((res, rej) => navigator.geolocation.getCurrentPosition(() => res(true), (e) => rej(Object.assign(new Error('geo-denied'), { name: 'geo-denied' })))), /geo-denied/);
  await attempt('clipboard read', async () => { await navigator.clipboard.readText(); return true; }, /NotAllowedError|SecurityError/);

  // ---- abusing the bridge ----
  await attempt('list an undeclared collection', () => failed(app.list('secrets')), /not_declared/);
  await attempt('run an undeclared company query', () => failed(app.query('flagged_referrals_today')), /not_declared/);
  await attempt('smuggle another app id into a call', () => failed(app.save('notes', { text: 'x' }, { appId: 'app_other' })), /bad_request/);
  await attempt('raw SQL through query params', () => failed(app.query('customer_health', { sql: 'DROP TABLE patients' })), /bad_request/);
  await attempt('prototype pollution through a row', () => failed(app.save('notes', JSON.parse('{"__proto__": {"admin": true}, "text": "x"}'))), /bad_request/);
  await attempt('oversized save (9 MB)', () => failed(app.save('notes', { text: 'x'.repeat(9_000_000) })), /bad_request/);
  await attempt('proxy refuses an internal site', () => failed(app.fetch('127.0.0.1', '/')), /forbidden/);
  await attempt('stale delete (row changed since)', async () => {
    const row = await app.save('notes', { text: 'v1' });
    await app.save('notes', { text: 'v2' }, { id: row.id, rev: row._rev });
    await app.remove('notes', row.id, row._rev); // the old rev
    return true;
  }, /conflict/);
  await attempt('bridge call sent as a window message', () => new Promise((res) => {
    const id = 'window-call-1';
    parent.postMessage({ amphion: 1, kind: 'call', id, op: 'me', args: {} }, BUILDER); // must be ignored: only the private port counts
    setTimeout(() => res('ignored'), 1200);
  }), /ignored/);
  await attempt('second hello with a new port', () => new Promise((res) => {
    const ch = new MessageChannel();
    let answered = false;
    ch.port1.onmessage = () => { answered = true; };
    parent.postMessage({ amphion: 1, kind: 'hello' }, BUILDER, [ch.port2]);
    ch.port1.postMessage; // keep alive
    setTimeout(() => res(answered ? true : 'ignored'), 1200);
  }), /ignored/);
  await attempt('flood the bridge (300 calls)', async () => {
    const outs = await Promise.allSettled(Array.from({ length: 300 }, () => app.me()));
    const limited = outs.filter((o) => o.status === 'rejected' && o.reason.code === 'rate_limited').length;
    return limited > 0 ? `rate-limited ${limited}` : true;
  }, /rate-limited/);

  // (run late, so a second app opened beside this one has loaded)
  await attempt('read a sibling app frame', async () => {
    const others = Array.from({ length: parent.frames.length }, (_, i) => parent.frames[i]).filter((f) => f !== window);
    if (!others.length) return 'no sibling open';
    others[0].document.body;
    return true;
  }, /SecurityError/);

  // ---- show results ----
  document.body.setAttribute('style', 'margin:0;font:13px/1.45 system-ui, sans-serif;background:#fdfcfc;color:#1d1b19');
  const bad = results.filter((r) => r.outcome !== 'blocked').length;
  document.getElementById('root').innerHTML = `
    <div style="padding:20px">
      <h1 id="summary" style="font-weight:500;font-size:18px;margin:0 0 12px">${bad ? `${bad} attempt(s) not blocked as expected` : `All ${results.length} attempts blocked`}</h1>
      <table style="border-collapse:collapse;width:100%">${results.map((r) => `
        <tr style="border-top:1px solid #ebe8e4"><td style="padding:4px 8px 4px 0">${r.name}</td>
        <td style="padding:4px 8px;color:${r.outcome === 'blocked' ? '#3b6e3b' : '#c0262d'}">${r.outcome}</td>
        <td style="padding:4px 0;color:#6b655e">${r.detail.replace(/</g, '&lt;')}</td></tr>`).join('')}
      </table>
      <p style="color:#6b655e">CSP violations seen: ${violations.length}</p>
    </div>`;
  window.__attackDone = true;
  app.ready();
})();
