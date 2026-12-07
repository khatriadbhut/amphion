import { afterEach, describe, expect, it, vi } from 'vitest';
import { openBuilderDb } from '../server/db/index.js';
import { seedPeople } from '../server/auth/people.js';
import { createBuilderApp } from '../server/app.js';
import { config, builderOrigin } from '../server/config.js';
import { createApp, addVersion, publish } from '../server/apps/store.js';
import { AppSpecSchema } from '../shared/app-spec.js';
import { inject } from './helpers/http.js';
import { isPublicAddress, proxyFetch, MAX_RESPONSE_BYTES, TIMEOUT_MS, type Hop, type ProxyDeps } from '../server/connections/proxy.js';

const dbs: ReturnType<typeof openBuilderDb>[] = [];
afterEach(() => { vi.useRealTimers(); for (const db of dbs.splice(0)) db.close(); });
function setup(patient = false, extra: { sites?: string[]; connections?: string[] } = {}) {
  const db = openBuilderDb(':memory:'); dbs.push(db); seedPeople(db);
  const resolve = vi.fn(async () => [{ address: '93.184.216.34', family: 4 }]);
  const request = vi.fn(async (_hop: Hop) => ({ status: 200, contentType: 'application/json', text: '{"hello":"world"}' }));
  const server = createBuilderApp(db, {}, { proxy: { resolve, request } });
  const call = async (url: string, method = 'GET', body?: unknown, cookie?: string, origin = builderOrigin()) => {
    const r = await inject(server, { path: url, method, body, headers: { host: `${config.builder.host}:${config.builder.port}`, origin, ...(cookie ? { cookie } : {}) } });
    return { ...r, data: JSON.parse(r.body) };
  };
  const login = async (userId = 'usr_maya') => String((await call('/api/login', 'POST', { userId })).headers['set-cookie']![0]).split(';')[0];
  const spec = AppSpecSchema.parse({ schema: 1, title: 'Outside data', capabilities: { sites: ['api.example.com'], connections: ['ops_alerts'], ...extra },
    pieces: [{ id: 'note', kind: 'text', size: 'full', markdown: 'Hello' }], collections: patient ? [{ id: 'patients', label: 'Patients', fields: [{ id: 'patient_name', label: 'Patient', type: 'text', patientDetail: true }] }] : [] });
  const first = { kind: 'generate' as const, summary: 'First', spec, source: '', bundle: 'app.ready()', createdBy: 'usr_maya', health: 'ok' as const };
  const { app, version } = createApp(db, { title: 'Outside data', ownerId: 'usr_maya', access: { use: ['sales'], edit: ['engineering'] }, first });
  const frame = async (cookie: string, mode = 'draft', versionId?: string) => (await call(`/api/apps/${app.id}/frames`, 'POST', { mode, versionId }, cookie)).data.frameId as string;
  const bridge = (cookie: string, frameId: string, op: string, args: unknown) => call('/api/bridge', 'POST', { frameId, op, args }, cookie);
  const site = (cookie: string, approved = true, mode = 'read', domain = 'api.example.com', secret?: string) => call('/api/connections/sites', 'PUT', { domain, approved, mode, ...(secret !== undefined ? { secret } : {}) }, cookie);
  const destination = (cookie: string, approved = true, label = 'Slack · #ops-alerts') => call('/api/connections/destinations', 'PUT', { id: 'ops_alerts', destination: label, approved }, cookie);
  return { db, app, version, spec, first, call, login, frame, bridge, site, destination, request, resolve };
}

describe('proxy SSRF boundaries (offline)', () => {
  it.each(['0.0.0.0','10.0.0.1','127.0.0.1','127.10.20.30','169.254.169.254','168.63.129.16','172.16.0.1','172.31.255.255','192.168.1.1','100.64.0.1','198.18.0.1','224.0.0.1','255.255.255.255', '::','::1','::ffff:127.0.0.1','::ffff:7f00:1','fc00::1','fd12::1','fe80::1','ff02::1','2001:db8::1','2002:7f00:1::','64:ff9b::a00:1'])('denies nonpublic IP %s', address => expect(isPublicAddress(address)).toBe(false));
  it.each(['8.8.8.8','93.184.216.34','172.32.0.1','2606:4700:4700::1111'])('accepts public unicast %s', address => expect(isPublicAddress(address)).toBe(true));
  it.each(['https://localhost/a','https://foo.localhost/a','https://169.254.169.254/latest/meta-data','https://127.1/','https://2130706433/','https://0x7f000001/','https://[::ffff:7f00:1]/','https://10.0.0.1/','https://public.example:8443/','https://u:p@public.example/','file:///etc/passwd'])('refuses URL tricks %s before transport', async value => {
    const resolve = vi.fn(), request = vi.fn(), log = vi.fn();
    await expect(proxyFetch(new URL(value), 'GET', undefined, () => ({}), log, { resolve, request })).rejects.toMatchObject({ code: 'forbidden' });
    expect(request).not.toHaveBeenCalled(); expect(log).toHaveBeenCalledTimes(1);
  });
  it('denies private, mapped and mixed DNS answers', async () => {
    for (const addresses of [[{ address: '10.0.0.1', family: 4 }], [{ address: '::ffff:169.254.169.254', family: 6 }], [{ address: '8.8.8.8', family: 4 }, { address: '127.0.0.1', family: 4 }], []]) {
      const request = vi.fn();
      await expect(proxyFetch(new URL('https://public.example/'), 'GET', undefined, () => ({}), () => {}, { resolve: async () => addresses, request })).rejects.toMatchObject({ code: 'forbidden' });
      expect(request).not.toHaveBeenCalled();
    }
  });
  it('pins the first DNS answer and never resolves again before connecting (rebind stub)', async () => {
    const resolve = vi.fn().mockResolvedValueOnce([{ address: '8.8.8.8', family: 4 }]).mockResolvedValue([{ address: '127.0.0.1', family: 4 }]);
    const request = vi.fn(async (hop: Hop) => {
      expect(hop.address).toEqual({ address: '8.8.8.8', family: 4 }); expect(hop.url.hostname).toBe('public.example');
      return { status: 200, contentType: 'text/plain', text: 'ok' };
    });
    await expect(proxyFetch(new URL('https://public.example/'), 'GET', undefined, () => ({}), () => {}, { resolve, request })).resolves.toEqual({ status: 200, data: 'ok' });
    expect(resolve).toHaveBeenCalledTimes(1);
  });
  it.each(['https://127.0.0.1/secret','https://169.254.169.254/','https://private.example/'])('rechecks a redirect to %s', async location => {
    const request = vi.fn(async () => ({ status: 302, location, contentType: '', text: '' })), log = vi.fn();
    await expect(proxyFetch(new URL('https://public.example/'), 'GET', undefined, () => ({}), log, {
      resolve: async host => [{ address: host === 'private.example' ? '10.0.0.1' : '8.8.8.8', family: 4 }], request,
    })).rejects.toMatchObject({ code: 'forbidden' });
    expect(request).toHaveBeenCalledTimes(1); expect(log.mock.calls.map(c => c[1])).toEqual([true, false]);
  });
  it('re-resolves and blocks same-host redirects if DNS rebinds', async () => {
    const resolve = vi.fn().mockResolvedValueOnce([{ address: '8.8.8.8', family: 4 }]).mockResolvedValue([{ address: '127.0.0.1', family: 4 }]);
    const request = vi.fn(async () => ({ status: 302, location: '/next', contentType: '', text: '' }));
    await expect(proxyFetch(new URL('https://public.example/'), 'GET', undefined, () => ({}), () => {}, { resolve, request })).rejects.toMatchObject({ code: 'forbidden' });
    expect(resolve).toHaveBeenCalledTimes(2); expect(request).toHaveBeenCalledTimes(1);
  });
  it('caps responses, requests, redirect chains and the whole DNS/request deadline', async () => {
    const resolve = async () => [{ address: '8.8.8.8', family: 4 }];
    const run = (request: ProxyDeps['request'], body?: string) => proxyFetch(new URL('https://public.example/'), 'GET', body, () => ({}), () => {}, { resolve, request });
    await expect(run(async () => ({ status: 200, contentType: '', text: 'x'.repeat(MAX_RESPONSE_BYTES + 1) }))).rejects.toMatchObject({ code: 'not_available' });
    await expect(run(vi.fn(), 'x'.repeat(64_001))).rejects.toMatchObject({ code: 'bad_request' });
    const redirects = vi.fn(async () => ({ status: 307, location: '/again', contentType: '', text: '' }));
    await expect(run(redirects)).rejects.toMatchObject({ code: 'not_available' }); expect(redirects).toHaveBeenCalledTimes(6);
    vi.useFakeTimers();
    const pending = proxyFetch(new URL('https://public.example/'), 'GET', undefined, () => ({}), () => {}, { resolve: () => new Promise(() => {}), request: vi.fn() });
    const rejected = expect(pending).rejects.toMatchObject({ code: 'not_available' });
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS + 1); await rejected;
  });
});

it('admin-only registry never returns a secret; readers cannot modify it; writes reject foreign origins', async () => {
  const s = setup(), admin = await s.login('usr_nora'), creator = await s.login();
  expect((await s.call('/api/connections')).status).toBe(401);
  expect((await s.site(creator)).status).toBe(403);
  expect((await s.site(admin, true, 'read', 'API.Example.com', 'SERVER-SECRET')).status).toBe(200);
  expect((await s.destination(admin)).status).toBe(200);
  for (const endpoint of ['controls','quotas','destinations']) expect((await s.call(`/api/connections/${endpoint}`, 'PUT', {}, creator)).status).toBe(403);
  const registry = await s.call('/api/connections', 'GET', undefined, creator);
  expect(registry.body).not.toContain('SERVER-SECRET'); expect(registry.data.sites[0]).toEqual({ domain: 'api.example.com', mode: 'read', approved: 1, secretSet: 1 });
  expect((await s.call('/api/connections/controls','PUT',{sendsEnabled:false},admin,'https://bad.example')).status).toBe(403);
  await s.site(admin, false); expect(s.db.prepare('SELECT secret FROM connection_sites').pluck().get()).toBe('SERVER-SECRET');
  await s.site(admin, true, 'read', 'api.example.com', ''); expect(s.db.prepare('SELECT secret FROM connection_sites').pluck().get()).toBe('');
});
it('creator-only drafts can fetch unapproved sites; published needs approval and declaration; approval works across apps', async () => {
  const s = setup(), owner = await s.login(), editor = await s.login('usr_kai'), admin = await s.login('usr_nora');
  const draft = await s.frame(owner), peerDraft = await s.frame(editor);
  const fetch = (cookie: string, f: string, domain = 'api.example.com') => s.bridge(cookie, f, 'fetch', { site: domain, path: '/items', params: { query: { sample: 'yes' } } });
  expect((await fetch(owner,draft)).data.result).toEqual({ status: 200, data: { hello: 'world' } });
  expect((await fetch(editor,peerDraft)).data.error.code).toBe('forbidden');
  publish(s.db,s.app.id,s.version.id); const live = await s.frame(owner,'published');
  expect((await fetch(owner,live)).data.error.code).toBe('forbidden');
  await s.site(admin); expect((await fetch(owner,live)).status).toBe(200);
  await s.site(admin,true,'read','other.example.com'); expect((await fetch(owner,live,'other.example.com')).data.error.code).toBe('not_declared');
  const other = createApp(s.db,{title:'Second',ownerId:'usr_maya',first:s.first}); publish(s.db,other.app.id,other.version.id);
  const f = (await s.call(`/api/apps/${other.app.id}/frames`,'POST',{mode:'published'},owner)).data.frameId;
  expect((await fetch(owner,f)).status).toBe(200);
});
it('read-only sites block POST; approved write sites enforce the kill switch and app quota', async () => {
  const s=setup(), owner=await s.login(), admin=await s.login('usr_nora'), f=await s.frame(owner);
  const post=()=>s.bridge(owner,f,'fetch',{site:'api.example.com',path:'/items',params:{method:'POST',body:{text:'hello'}}});
  await s.site(admin); expect((await post()).data.error.code).toBe('forbidden');
  expect((await s.bridge(owner,f,'fetch',{site:'api.example.com',path:'/',params:{method:'HEAD'}})).data.error.code).toBe('forbidden');
  expect(s.request).not.toHaveBeenCalled();
  await s.site(admin,true,'read_send'); await s.call('/api/connections/controls','PUT',{sendsEnabled:false},admin);
  expect((await post()).data.error.code).toBe('forbidden');
  await s.call('/api/connections/controls','PUT',{sendsEnabled:true},admin); await s.call('/api/connections/quotas','PUT',{appId:s.app.id,perHour:1},admin);
  expect((await post()).status).toBe(200); expect((await post()).data.error.code).toBe('rate_limited');
  expect(s.request.mock.calls[0][0].body).toBe('{"text":"hello"}');
});
it('redirects need independent approval and use only their own credential; responses and logs never contain secrets or content', async () => {
  const s=setup(), owner=await s.login(), admin=await s.login('usr_nora');
  await s.site(admin,true,'read','api.example.com','SECRET-ONE'); publish(s.db,s.app.id,s.version.id); const f=await s.frame(owner,'published');
  s.request.mockImplementation(async hop => hop.url.hostname==='api.example.com' ? {status:302,location:'https://other.example.com/redirected',contentType:'',text:''} : {status:200,contentType:'application/json',text:'{"echo":"SECRET-ONE SECRET-TWO"}'});
  const fetch=()=>s.bridge(owner,f,'fetch',{site:'api.example.com',path:'/patient-content',params:{query:{q:'PRIVATE-CONTENT'}}});
  expect((await fetch()).data.error.code).toBe('forbidden'); expect(s.request).toHaveBeenCalledTimes(1);
  await s.site(admin,true,'read','other.example.com','SECRET-TWO');
  const result=await fetch(); expect(result.status).toBe(200); expect(result.body).not.toMatch(/SECRET-ONE|SECRET-TWO/);
  expect(s.request.mock.calls.at(-1)![0].secret).toBe('SECRET-TWO');
  const logs=s.db.prepare("SELECT * FROM audit_log WHERE action = 'outside.call'").all();
  expect(JSON.stringify(logs)).not.toMatch(/SECRET|PRIVATE-CONTENT|patient-content|redirected|hello/);
  for(const entry of logs as {detail:string}[]) expect(Object.keys(JSON.parse(entry.detail)).sort()).toEqual(['allowed','site']);
});
it('publish records unapproved declared and tested sites as admin requests without granting access', async () => {
  const s=setup(false,{sites:['declared.example.com']}), owner=await s.login(), admin=await s.login('usr_nora'), f=await s.frame(owner);
  await s.bridge(owner,f,'fetch',{site:'tested.example.com',path:'/'});
  const published=await s.call(`/api/apps/${s.app.id}/publish`,'POST',{},owner);
  expect(published.data.requestedSites.sort()).toEqual(['declared.example.com','tested.example.com']);
  expect((await s.call('/api/connections','GET',undefined,admin)).data.requests).toHaveLength(2);
  expect((await s.call('/api/connections/status','GET',undefined,admin)).data.pendingSites).toBe(2);
  expect((await s.call('/api/connections/status','GET',undefined,owner)).data.pendingSites).toBe(0);
  await s.site(admin,true,'read','declared.example.com');
  expect((await s.call('/api/connections','GET',undefined,admin)).data.requests).toHaveLength(1);
});
it('send needs a declared approved fixed connection; quota spans frames and hours, and kill switch blocks immediately', async () => {
  const s=setup(), owner=await s.login(), admin=await s.login('usr_nora'), f=await s.frame(owner), f2=await s.frame(owner);
  const send=(frame=f,connection='ops_alerts')=>s.bridge(owner,frame,'send',{connection,payload:{text:'MESSAGE-CONTENT'}});
  expect((await send()).data.error.code).toBe('forbidden');
  await s.destination(admin); expect((await send(f,'undeclared')).data.error.code).toBe('not_declared');
  await s.call('/api/connections/quotas','PUT',{appId:s.app.id,perHour:1},admin);
  expect((await send()).data.result.status).toBe('sent'); expect((await send(f2)).data.error.code).toBe('rate_limited');
  s.db.prepare("UPDATE outbound_usage SET at = '2000-01-01T00:00:00.000Z'").run();
  await s.call('/api/connections/controls','PUT',{sendsEnabled:false},admin); expect((await send()).data.error.code).toBe('forbidden');
  const messages=(await s.call('/api/connections','GET',undefined,owner)).data.messages;
  expect(messages).toHaveLength(1); expect(messages[0].destination).toBe('Slack · #ops-alerts'); expect(messages[0].payload.text).toBe('MESSAGE-CONTENT');
  expect(JSON.stringify(s.db.prepare('SELECT * FROM audit_log').all())).not.toContain('MESSAGE-CONTENT');
  const outsider=await s.login('usr_tom'); expect((await s.call('/api/connections','GET',undefined,outsider)).data.messages).toEqual([]);
});
it('patient sends are held until a same-session builder confirmation; rejects bridge confirmation, other frames and replays', async () => {
  const s=setup(true), owner=await s.login(), admin=await s.login('usr_nora'), f=await s.frame(owner); await s.destination(admin);
  const held=(await s.bridge(owner,f,'send',{connection:'ops_alerts',payload:{patient_name:'DEMO PATIENT',nested:{notes:'CHECK-CONTENT'}}})).data.result;
  expect(held.status).toBe('held'); expect(s.db.prepare('SELECT COUNT(*) FROM sent_messages').pluck().get()).toBe(0);
  const url=`/api/connections/confirmations/${held.confirmationId}`;
  const review=await s.call(`${url}?frameId=${f}`,'GET',undefined,owner); expect(review.data.destination).toBe('Slack · #ops-alerts'); expect(review.data.payload.patient_name).toBe('DEMO PATIENT');
  expect((await s.bridge(owner,f,'send',{connection:'ops_alerts',payload:{},confirm:true})).data.error.code).toBe('bad_request');
  const otherFrame=await s.frame(owner); expect((await s.call(url,'POST',{frameId:otherFrame,confirm:true},owner)).status).toBe(404);
  const otherSession=await s.login(); expect((await s.call(url,'POST',{frameId:f,confirm:true},otherSession)).status).toBe(403);
  expect((await s.call(url,'POST',{frameId:f,confirm:true},owner,'https://bad.example')).status).toBe(403);
  expect((await s.call(url,'POST',{frameId:f,confirm:true},owner)).data.status).toBe('sent');
  expect((await s.call(url,'POST',{frameId:f,confirm:true},owner)).status).toBe(404);
  expect(s.db.prepare('SELECT COUNT(*) FROM sent_messages').pluck().get()).toBe(1); expect(s.db.prepare('SELECT payload FROM held_sends').pluck().get()).toBe('{}');
  expect(JSON.stringify(s.db.prepare('SELECT * FROM audit_log').all())).not.toMatch(/DEMO PATIENT|CHECK-CONTENT/);
});
it.each(['kill','quota','revoke','destination','frame','expire','version'])('rechecks %s at confirmation and sends nothing', async reason => {
  const s=setup(true), owner=await s.login(), admin=await s.login('usr_nora'), f=await s.frame(owner); await s.destination(admin);
  const held=(await s.bridge(owner,f,'send',{connection:'ops_alerts',payload:{text:'Renamed patient content'}})).data.result;
  if(reason==='kill') await s.call('/api/connections/controls','PUT',{sendsEnabled:false},admin);
  if(reason==='quota') await s.call('/api/connections/quotas','PUT',{appId:s.app.id,perHour:0},admin);
  if(reason==='revoke') await s.destination(admin,false);
  if(reason==='destination') await s.destination(admin,true,'Slack · #changed');
  if(reason==='frame') await s.call(`/api/frames/${f}`,'DELETE',undefined,owner);
  if(reason==='expire') s.db.prepare("UPDATE held_sends SET expires_at = '2000-01-01'").run();
  if(reason==='version') addVersion(s.db,s.app.id,{...s.first,kind:'edit'});
  expect((await s.call(`/api/connections/confirmations/${held.confirmationId}`,'POST',{frameId:f,confirm:true},owner)).status).toBeGreaterThanOrEqual(400);
  expect(s.db.prepare('SELECT COUNT(*) FROM sent_messages').pluck().get()).toBe(0);
  if (['kill','quota','revoke','destination'].includes(reason)) expect((await s.call(`/api/connections/confirmations/${held.confirmationId}`,'POST',{frameId:f,confirm:false},owner)).data.status).toBe('cancelled');
});
it('cancel clears the payload, patient apps cannot bypass confirmation with fetch writes, and old versions cannot send', async () => {
  const s=setup(true), owner=await s.login(), admin=await s.login('usr_nora'), f=await s.frame(owner); await s.destination(admin); await s.site(admin,true,'read_send');
  const held=(await s.bridge(owner,f,'send',{connection:'ops_alerts',payload:{text:'held'}})).data.result;
  expect((await s.call(`/api/connections/confirmations/${held.confirmationId}`,'POST',{frameId:f,confirm:false},owner)).data.status).toBe('cancelled');
  expect(s.db.prepare('SELECT payload FROM held_sends').pluck().get()).toBe('{}');
  expect((await s.bridge(owner,f,'fetch',{site:'api.example.com',path:'/',params:{method:'POST',body:{text:'patient'}}})).data.error.code).toBe('forbidden');
  addVersion(s.db,s.app.id,{...s.first,kind:'edit'});
  expect((await s.bridge(owner,f,'send',{connection:'ops_alerts',payload:{text:'old'}})).data.error.code).toBe('forbidden');
});

it('the real transport supplies a pinned lookup, fixed Host and server credentials, then rejects an unexpected peer', async () => {
  const { default: https } = await import('node:https');
  const { EventEmitter } = await import('node:events');
  const { pinnedRequest } = await import('../server/connections/proxy.js');
  const socket = Object.assign(new EventEmitter(), { remoteAddress: '127.0.0.1' });
  const req = Object.assign(new EventEmitter(), { write: vi.fn(), end: vi.fn(), destroy: vi.fn((e: Error) => req.emit('error', e)) });
  let options: any;
  const spy = vi.spyOn(https, 'request').mockImplementation(((url: URL, opts: unknown) => { options = opts; expect(url.hostname).toBe('public.example'); return req; }) as any);
  try {
    const result = pinnedRequest({ url: new URL('https://public.example/items'), address: { address: '8.8.8.8', family: 4 }, method: 'GET', secret: 'TEST-CREDENTIAL', signal: new AbortController().signal });
    expect(options.family).toBe(4); expect(options.agent).toBe(false); expect(options.headers.authorization).toBe('Bearer TEST-CREDENTIAL');
    const lookupResult = vi.fn(); options.lookup('public.example', {}, lookupResult);
    expect(lookupResult).toHaveBeenCalledExactlyOnceWith(null, '8.8.8.8', 4);
    req.emit('socket', socket); socket.emit('secureConnect');
    await expect(result).rejects.toMatchObject({ code: 'forbidden' }); expect(req.destroy).toHaveBeenCalledOnce();
  } finally { spy.mockRestore(); }
});


it('redacts credentials reflected through escaped JSON values and keys', async () => {
  const response = await proxyFetch(new URL('https://public.example/'), 'GET', undefined, () => ({secret:'secret'}), () => {}, {
    resolve: async () => [{address:'8.8.8.8',family:4}],
    request: async () => ({status:200,contentType:'application/json',text:'{"\\u0073ecret":"\\u0073ecret"}'}),
  });
  expect(response.data).toEqual({'[secret removed]':'[secret removed]'});
});
it('reserves the default rolling quota atomically across simultaneous frame calls', async () => {
  const s=setup(),owner=await s.login(),admin=await s.login('usr_nora'),f=await s.frame(owner);await s.destination(admin);
  const results=await Promise.all(Array.from({length:31},()=>s.bridge(owner,f,'send',{connection:'ops_alerts',payload:{text:'A message'}})));
  expect(results.filter(r=>r.data.result?.status==='sent')).toHaveLength(30);
  expect(results.filter(r=>r.data.error?.code==='rate_limited')).toHaveLength(1);
  expect(s.db.prepare('SELECT COUNT(*) FROM sent_messages').pluck().get()).toBe(30);
});
it('uses historical patient labels and patient company queries even when the payload omits their field names', async () => {
  const s=setup(true),owner=await s.login(),admin=await s.login('usr_nora');await s.destination(admin);
  const noLabels=AppSpecSchema.parse({...s.spec,collections:[]});addVersion(s.db,s.app.id,{...s.first,spec:noLabels,kind:'edit'});
  const f=await s.frame(owner);
  expect((await s.bridge(owner,f,'send',{connection:'ops_alerts',payload:{message:'Renamed content'}})).data.result.status).toBe('held');
  const querySpec=AppSpecSchema.parse({...s.spec,collections:[],capabilities:{connections:['ops_alerts'],queries:['flagged_referrals_today']}});
  const other=createApp(s.db,{title:'Query example',ownerId:'usr_maya',first:{...s.first,spec:querySpec}});
  const qf=(await s.call(`/api/apps/${other.app.id}/frames`,'POST',{mode:'draft'},owner)).data.frameId;
  expect((await s.bridge(owner,qf,'send',{connection:'ops_alerts',payload:{message:'Query content'}})).data.result.status).toBe('held');
});
