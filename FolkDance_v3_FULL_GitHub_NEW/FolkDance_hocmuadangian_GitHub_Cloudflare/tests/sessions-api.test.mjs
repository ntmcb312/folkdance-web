import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequestGet as list,onRequestPost as save} from '../functions/api/sessions/index.js';
import {onRequestGet as get,onRequestDelete as remove} from '../functions/api/sessions/[id].js';
import {onRequestPut as uploadVideo,onRequestGet as openVideo,onRequestDelete as discardVideo} from '../functions/api/sessions/video/[id].js';
const secret='strong-teacher-password-123456';
const base='https://hocmuadangian.pages.dev/api/sessions';
const id='8675eeca-4cc7-4970-b5bd-3d16f02b52ab';
function bucket(){
 const store=new Map();return {store,
  async put(key,body,opts){const bytes=new Uint8Array(await new Response(body).arrayBuffer());store.set(key,{bytes,...opts});return {key};},
  async head(key){const x=store.get(key);return x?{size:x.bytes.length,httpMetadata:x.httpMetadata}:null;},
  async get(key){const x=store.get(key);return x?{
    body:new Blob([x.bytes]).stream(),json:async()=>JSON.parse(new TextDecoder().decode(x.bytes)),
    size:x.bytes.length,httpMetadata:x.httpMetadata,customMetadata:x.customMetadata}:null;},
  async list({prefix}){return {objects:[...store].filter(([key])=>key.startsWith(prefix)).map(([key,x])=>({key,customMetadata:x.customMetadata||{},size:x.bytes.length,uploaded:new Date('2026-11-03T09:00:00Z')})),truncated:false};},
  async delete(keys){for(const key of Array.isArray(keys)?keys:[keys])store.delete(key);}
 };
}
function env(){return {VIDEO_BUCKET:bucket(),FOLKDANCE_ADMIN_PASSWORD:secret};}
function authRequest(url,method='GET',extra={}){return new Request(url,{method,headers:{'x-folkdance-admin-key':secret,...extra}});}
function videoReq(id,method='PUT',headers={}){return new Request(base+'/video/'+id,{method,headers:{'content-type':'video/mp4','content-length':'5','x-folkdance-admin-key':secret,...headers},body:method==='PUT'?new Blob(['video'],{type:'video/mp4'}):undefined});}
const report={reportId:id,title:'Nhóm múa 7A',sampleTitle:'Múa xòe',sampleId:'sample',kind:'Phân tích nhóm',date:'2026-11-03T09:00:00.000Z',group:{score:84,coverage:90},
 frames:[],referenceFrames:[],videoExt:'mp4',events:[],advice:[]};

test('Only the teacher can list private reports or view student video',async()=>{
 const e=env();
 assert.equal((await list({env:e,request:new Request(base)})).status,401);
 assert.equal((await openVideo({env:e,params:{id},request:new Request(base+'/video/'+id)})).status,401);
 assert.equal((await uploadVideo({env:e,params:{id},request:videoReq(id,'PUT',{'x-folkdance-admin-key':'wrong'})})).status,401);
 assert.equal((await uploadVideo({env:e,params:{id},request:videoReq(id,'PUT',{'origin':'https://evil.example'})})).status,403);
 assert.equal(e.VIDEO_BUCKET.store.size,0);
});
test('Teacher can upload student video and persist, list, read, delete linked report',async()=>{
 const e=env(),params={id};
 const put=await uploadVideo({env:e,params,request:videoReq(id)});assert.equal(put.status,201);
 const post=await save({env:e,request:new Request(base,{method:'POST',headers:{'x-folkdance-admin-key':secret,'content-type':'application/json'},body:JSON.stringify(report)})});
 assert.equal(post.status,201);
 assert.equal(e.VIDEO_BUCKET.store.size,2);
 const all=await (await list({env:e,request:authRequest(base)})).json();assert.equal(all.sessions.length,1);
 assert.equal(all.sessions[0].title,'Nhóm múa 7A');assert.equal(all.sessions[0].score,84);
 const saved=await (await get({env:e,params,request:authRequest(base+'/'+id)})).json();assert.equal(saved.reportId,id);
 const video=await openVideo({env:e,params,request:authRequest(base+'/video/'+id)});
 assert.equal(video.status,200);assert.equal(await video.text(),'video');
 assert.equal((await remove({env:e,params,request:new Request(base+'/'+id,{method:'DELETE'})})).status,401);
 const deleted=await remove({env:e,params,request:authRequest(base+'/'+id,'DELETE')});assert.equal(deleted.status,200);
 assert.equal(e.VIDEO_BUCKET.store.size,0);
});
test('Cannot save a report claiming a video not yet present',async()=>{
 const e=env();
 const res=await save({env:e,request:new Request(base,{method:'POST',headers:{'x-folkdance-admin-key':secret},body:JSON.stringify(report)})});
 assert.equal(res.status,409);
 assert.equal(e.VIDEO_BUCKET.store.size,0);
});
test('Can save a group-only report without any video',async()=>{
 const e=env();const r={...report,videoExt:null};
 const res=await save({env:e,request:new Request(base,{method:'POST',headers:{'x-folkdance-admin-key':secret},body:JSON.stringify(r)})});
 assert.equal(res.status,201);
 const all=await (await list({env:e,request:authRequest(base)})).json();assert.equal(all.sessions[0].hasVideo,false);
});
test('Private video rollback deletes orphaned uploads',async()=>{
 const e=env(),params={id};await uploadVideo({env:e,params,request:videoReq(id)});
 assert.equal((await discardVideo({env:e,params,request:authRequest(base+'/video/'+id,'DELETE')})).status,200);
 assert.equal(e.VIDEO_BUCKET.store.size,0);
});
