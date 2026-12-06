import { afterEach, expect, it } from 'vitest';
import { createBuilderApp } from '../server/app.js';
import { openBuilderDb, newId, now } from '../server/db/index.js';
import { seedPeople } from '../server/auth/people.js';
import { config, builderOrigin } from '../server/config.js';
import { createApp, addVersion, getApp, getVersion } from '../server/apps/store.js';
import { AppSpecSchema, type AppSpec } from '../shared/app-spec.js';
import { generateSource } from '../server/apps/generator.js';
import { dataFit } from '../server/apps/routes.js';
import { inject } from './helpers/http.js';
const dbs: ReturnType<typeof openBuilderDb>[]=[];
afterEach(()=>{for(const db of dbs.splice(0))db.close();});
function setup() {
  const db=openBuilderDb(':memory:');dbs.push(db);seedPeople(db);
  const serverApp=createBuilderApp(db,{});
  const headers={host:`${config.builder.host}:${config.builder.port}`,origin:builderOrigin()};
  const call=(path:string,method='GET',body?:unknown,cookie?:string,extra={})=>inject(serverApp,{path,method,body,headers:{...headers,...(cookie?{cookie}:{}),...extra}});
  const login=async(userId='usr_maya')=>String((await call('/api/login','POST',{userId})).headers['set-cookie']![0]).split(';')[0];
  const spec=AppSpecSchema.parse({schema:1,title:'Note',capabilities:{collections:['notes']},brief:{purpose:['Keep notes'],askedFor:[],saidNoTo:[]},pieces:[{id:'note',kind:'text',size:'full',markdown:'Hello'}],collections:[{id:'notes',label:'Notes',fields:[{id:'text',label:'Text',type:'text'}]}]});
  const first={kind:'generate' as const,summary:'First note',spec,source:generateSource(spec),bundle:'app.ready()',createdBy:'usr_maya',health:'ok' as const};
  const created=createApp(db,{title:'Note',ownerId:'usr_maya',first});
  return {db,call,login,spec,first,...created};
}
it('serves the builder and local assets, keeps the lab, and guards every lifecycle endpoint',async()=>{
  const {call,login,app}=setup();
  expect((await call('/')).body).toContain('/builder/app.js');
  expect((await call('/builder/app.js')).body).toContain('mountSealedFrame');
  expect((await call('/builder/base.css')).body).toContain('.bar');
  expect((await call('/builder/fonts/inter.woff2')).status).toBe(200);
  expect((await call('/builder/fonts/mono.woff2')).status).toBe(200);
  expect((await call('/lab/sealed')).status).toBe(200);
  for(const suffix of ['','/versions','/messages','/versions/unknown/source'])expect((await call(`/api/apps/${app.id}${suffix}`)).status).toBe(401);
  const peer=await login('usr_raj');
  expect(JSON.parse((await call('/api/apps','GET',undefined,peer)).body)).toEqual([]);
  for(const suffix of ['','/versions','/messages','/versions/unknown/source'])expect((await call(`/api/apps/${app.id}${suffix}`,'GET',undefined,peer)).status).toBe(403);
  for(const method of ['POST','PUT'])for(const action of method==='POST'?['restore','publish']:['brief','layout']){
    const path=`/api/apps/${app.id}/${action}`;
    expect((await call(path,method,{},peer)).status).toBe(403);
    expect((await call(path,method,{},await login(),{origin:'https://other.test'})).status).toBe(403);
  }
});
it('lists immutable newest-first versions with names and tags, and restores only Draft without copying',async()=>{
  const {db,call,login,app,version,first}=setup(),cookie=await login();
  const v2=addVersion(db,app.id,{...first,kind:'edit',summary:'Second note',prompt:'Change it'});
  await call(`/api/apps/${app.id}/publish`,'POST',{},cookie);
  const reply=await call(`/api/apps/${app.id}/restore`,'POST',{versionId:version.id},cookie);
  expect(reply.status).toBe(200);expect(JSON.parse(reply.body).line).toBe('Restored v1 to your draft. The team still sees v2.');
  expect(getApp(db,app.id)!.draft_version_id).toBe(version.id);expect(getApp(db,app.id)!.published_version_id).toBe(v2.id);
  const vs=JSON.parse((await call(`/api/apps/${app.id}/versions`,'GET',undefined,cookie)).body);
  expect(vs.map((v:any)=>[v.n,v.tags])).toEqual([[2,['Live']],[1,['Draft']]]);expect(vs[0].who).toBe('Maya Okafor');expect(vs[0].prompt).toBe('Change it');
  expect(JSON.parse((await call(`/api/apps/${app.id}/messages`,'GET',undefined,cookie)).body).at(-1).text).toContain('The team still sees v2.');
  expect((await call(`/api/apps/${app.id}/versions/${version.id}/source`,'GET',undefined,cookie)).body).toBe(version.source);
  const other=createApp(db,{title:'Other',ownerId:'usr_maya',first});
  for(const action of ['restore','publish'])expect((await call(`/api/apps/${app.id}/${action}`,'POST',{versionId:other.version.id},cookie)).status).toBe(404);
});
it('blocks crashed versions, requires explicit force, logs it, and keeps first publish private',async()=>{
  const {db,app,version,call,login}=setup(),cookie=await login();
  db.prepare("UPDATE versions SET health = 'crashed' WHERE id = ?").run(version.id);
  const blocked=await call(`/api/apps/${app.id}/publish`,'POST',{},cookie);
  expect(blocked.status).toBe(409);expect(JSON.parse(blocked.body).canForce).toBe(true);expect(getApp(db,app.id)!.published_version_id).toBeNull();
  expect((await call(`/api/apps/${app.id}/publish`,'POST',{force:true},cookie)).status).toBe(200);
  expect(db.prepare("SELECT action FROM audit_log WHERE app_id = ? ORDER BY rowid DESC LIMIT 1").pluck().get(app.id)).toBe('app.force_publish');
  expect(JSON.parse(getApp(db,app.id)!.access)).toEqual({use:[],edit:[]});
});
it('checks every live row against the selected version, never exposes values, and force cannot bypass data fit',async()=>{
  const {db,app,version,first,spec,call,login}=setup(),cookie=await login();
  const insert=(row:unknown)=>db.prepare('INSERT INTO app_data (id,app_id,collection,row,created_at,updated_at) VALUES (?,?,?,?,?,?)').run(newId('row'),app.id,'notes',JSON.stringify(row),now(),now());
  insert({text:'safe'});expect(dataFit(db,app.id,version)).toBeUndefined();
  insert({text:12345});
  const bad=await call(`/api/apps/${app.id}/publish`,'POST',{force:true},cookie);
  expect(bad.status).toBe(409);expect(JSON.parse(bad.body).code).toBe('data_fit');expect(bad.body).not.toContain('12345');
  db.prepare('DELETE FROM app_data WHERE app_id = ?').run(app.id);insert({});
  expect(dataFit(db,app.id,version)).toContain('missing');
  db.prepare('DELETE FROM app_data WHERE app_id = ?').run(app.id);
  const changed=structuredClone(spec);changed.collections[0].fields[0].type='number';
  addVersion(db,app.id,{...first,spec:changed,summary:'Migrated field type',kind:'data_migration'});
  expect(dataFit(db,app.id,version)).toContain('compatible');
});
it('old-version frames are read-only even if a caller omits readOnly, while restoring enables a fresh draft frame',async()=>{
  const {db,app,version,first,call,login}=setup(),cookie=await login();addVersion(db,app.id,{...first,kind:'edit'});
  const opened=JSON.parse((await call(`/api/apps/${app.id}/frames`,'POST',{versionId:version.id},cookie)).body);
  const save={frameId:opened.frameId,op:'save',args:{collection:'notes',row:{text:'old'}}};
  expect((await call('/api/bridge','POST',save,cookie)).status).toBe(403);
  await call(`/api/apps/${app.id}/restore`,'POST',{versionId:version.id},cookie);
  expect((await call('/api/bridge','POST',save,cookie)).status).toBe(403);
  const fresh=JSON.parse((await call(`/api/apps/${app.id}/frames`,'POST',{},cookie)).body);
  expect((await call('/api/bridge','POST',{...save,frameId:fresh.frameId},cookie)).status).toBe(200);
  expect((await call(`/api/frames/${fresh.frameId}/error`,'POST',{},cookie)).status).toBe(200);expect(getVersion(db,version.id)!.health).toBe('crashed');
});
it('About saves a brief-only version, preserves Live and code, rejects stale or identifying text, and restores the old brief',async()=>{
  const {db,app,version,call,login}=setup(),cookie=await login();await call(`/api/apps/${app.id}/publish`,'POST',{},cookie);
  const current=getApp(db,app.id)!;
  const brief={purpose:['Keep team notes'],askedFor:['Short sentences'],saidNoTo:['No cards'],revision:current.revision};
  expect((await call(`/api/apps/${app.id}/brief`,'PUT',brief,cookie)).status).toBe(200);
  const next=getVersion(db,getApp(db,app.id)!.draft_version_id!)!;
  expect(next.n).toBe(2);expect(next.summary).toBe('Updated the app brief');expect(JSON.parse(next.spec).pieces).toEqual(JSON.parse(version.spec).pieces);expect(next.source).toContain('Keep team notes');
  expect(getApp(db,app.id)!.published_version_id).toBe(version.id);
  expect((await call(`/api/apps/${app.id}/brief`,'PUT',brief,cookie)).status).toBe(409);
  expect((await call(`/api/apps/${app.id}/brief`,'PUT',{...brief,purpose:['Maya Okafor wants this'],revision:getApp(db,app.id)!.revision},cookie)).status).toBe(400);
  await call(`/api/apps/${app.id}/restore`,'POST',{versionId:version.id},cookie);
  expect(JSON.parse((await call(`/api/apps/${app.id}`,'GET',undefined,cookie)).body).brief.purpose).toEqual(['Keep notes']);
});
it('Use access reveals published information but never the draft thread, source or versions',async()=>{
  const {db,app,call,login}=setup(),owner=await login();
  await call(`/api/apps/${app.id}/publish`,'POST',{},owner);
  db.prepare('UPDATE apps SET access = ? WHERE id = ?').run(JSON.stringify({use:['sales'],edit:[]}),app.id);
  const user=await login('usr_raj');const info=JSON.parse((await call(`/api/apps/${app.id}`,'GET',undefined,user)).body);
  expect(info.canEdit).toBe(false);expect(info.draftVersionId).toBeNull();
  for(const suffix of ['/versions','/messages'])expect((await call(`/api/apps/${app.id}${suffix}`,'GET',undefined,user)).status).toBe(403);
});

it('layout saves pin hand placements, preserve Live, reject overlaps and stale revisions, and record restore ancestry',async()=>{
  const {db,app,version,spec,first,call,login}=setup(),cookie=await login();
  const {layoutForPieces}=await import('../shared/layout/for-spec.js');
  const layout=layoutForPieces(spec.pieces);layout.placed.note.y=4;layout.placed.note.pinned=true;
  await call(`/api/apps/${app.id}/publish`,'POST',{},cookie);
  const a=getApp(db,app.id)!;
  expect((await call(`/api/apps/${app.id}/layout`,'PUT',{layout,revision:a.revision},cookie)).status).toBe(200);
  const saved=getVersion(db,getApp(db,app.id)!.draft_version_id!)!;
  expect(saved.kind).toBe('layout');expect(saved.summary).toBe('Rearranged by hand');expect(JSON.parse(saved.spec).layout.placed.note.pinned).toBe(true);expect(getApp(db,app.id)!.published_version_id).toBe(version.id);
  expect((await call(`/api/apps/${app.id}/layout`,'PUT',{layout,revision:a.revision},cookie)).status).toBe(409);
  const bad=structuredClone(layout);bad.placed.note.x=48;
  expect((await call(`/api/apps/${app.id}/layout`,'PUT',{layout:bad,revision:getApp(db,app.id)!.revision},cookie)).status).toBe(400);
  await call(`/api/apps/${app.id}/restore`,'POST',{versionId:version.id},cookie);
  expect((await call(`/api/apps/${app.id}/layout`,'PUT',{layout,revision:getApp(db,app.id)!.revision},cookie)).status).toBe(200);
  expect(getVersion(db,getApp(db,app.id)!.draft_version_id!)!.based_on_id).toBe(version.id);
  expect((await call(`/api/apps/${app.id}/versions/${saved.id}/source`,'PUT',{source:'changed'},cookie)).status).toBe(404);
  expect(getVersion(db,saved.id)!.source).toBe(saved.source);
});
it('crash recovery chooses a healthy version that fits current data and emergency publish leaves the draft alone',async()=>{
  const {db,app,version,first,call,login}=setup(),cookie=await login();
  const crashed=addVersion(db,app.id,{...first,kind:'edit',summary:'Broken'});
  db.prepare("UPDATE versions SET health = 'crashed' WHERE id = ?").run(crashed.id);
  await call(`/api/apps/${app.id}/publish`,'POST',{force:true},cookie);
  const info=JSON.parse((await call(`/api/apps/${app.id}`,'GET',undefined,cookie)).body);
  expect(info.recovery).toEqual({id:version.id,n:1});
  expect((await call(`/api/apps/${app.id}/publish`,'POST',{versionId:info.recovery.id},cookie)).status).toBe(200);
  expect(getApp(db,app.id)!.draft_version_id).toBe(crashed.id);expect(getApp(db,app.id)!.published_version_id).toBe(version.id);
});
it('brief-only saves preserve crashed health so a preference edit cannot bypass the force-publish gate',async()=>{
  const {db,app,version,call,login}=setup(),cookie=await login();
  db.prepare("UPDATE versions SET health = 'crashed' WHERE id = ?").run(version.id);
  expect((await call(`/api/apps/${app.id}/brief`,'PUT',{purpose:['A small note'],askedFor:[],saidNoTo:[]},cookie)).status).toBe(200);
  expect(getVersion(db,getApp(db,app.id)!.draft_version_id!)!.health).toBe('crashed');
  expect((await call(`/api/apps/${app.id}/publish`,'POST',{},cookie)).status).toBe(409);
});
