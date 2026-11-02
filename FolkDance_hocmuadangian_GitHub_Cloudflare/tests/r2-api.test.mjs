import test from "node:test";
import assert from "node:assert/strict";
import {onRequestGet as getList, onRequestPost as post} from "../functions/api/videos/index.js";
import {onRequestGet as getVideo, onRequestDelete as deleteVideo, onRequestHead as headVideo} from "../functions/api/videos/[id].js";

const endpoint="https://hocmuadangian.pages.dev/api/videos";
const secret="very-strong-demo-password-1234";
function fakeBucket(){
  const store=new Map();
  return {
    store,
    async put(key, body, opts){store.set(key,{body:new Uint8Array(await new Response(body).arrayBuffer()), ...opts});return {key};},
    async list(){return {objects:[...store].map(([key,obj])=>({key,size:obj.body.length,customMetadata:obj.customMetadata,uploaded:new Date('2026-11-02T10:00:00Z')})),truncated:false};},
    async get(key,opts){
      const obj=store.get(key);if(!obj)return null;
      const contentType=obj.httpMetadata?.contentType||"video/mp4";
      const range=opts?.range?.get?.('range');let bytes=obj.body;let resultRange;
      if (range){const m=range.match(/^bytes=(\d+)-(\d*)$/);if(m){const from=Number(m[1]);const end=m[2]?Number(m[2]):bytes.length-1;bytes=bytes.slice(from,end+1);resultRange={offset:from,length:bytes.length};}}
      return {body:new Blob([bytes]).stream(),size:obj.body.length, range:resultRange,httpMetadata:{contentType},writeHttpMetadata(h){h.set('content-type',contentType);}};
    },
    async head(key){const obj=store.get(key);if(!obj)return null;return {size:obj.body.length,httpMetadata:obj.httpMetadata,writeHttpMetadata(h){h.set('content-type',obj.httpMetadata.contentType);}};},
    async delete(key){store.delete(key);}
  };
}
function body(content='video'){return new Uint8Array([...content].map(x=>x.charCodeAt(0)));}
function uploadRequest(password=secret,origin="https://hocmuadangian.pages.dev",media="video/mp4"){
  const data=body();return new Request(endpoint,{method:"POST",duplex:"half",headers:{"origin":origin,"content-type":media,
    "content-length":String(data.byteLength),"x-folkdance-admin-key":password,"x-video-title":encodeURIComponent("Múa dân gian thử nghiệm")},body:data});
}
test('R2 requires binding and a configured teacher secret',async()=>{
  assert.equal((await getList({env:{}})).status,503);
  const env={VIDEO_BUCKET:fakeBucket()};assert.equal((await post({env,request:uploadRequest()})).status,503);
});
test('Rejects incorrect password, cross-origin upload, nonvideo content',async()=>{
  const env={VIDEO_BUCKET:fakeBucket(),FOLKDANCE_ADMIN_PASSWORD:secret};
  assert.equal((await post({env,request:uploadRequest("wrong")})).status,401);
  assert.equal((await post({env,request:uploadRequest(secret,"https://attacker.example")})).status,403);
  assert.equal((await post({env,request:uploadRequest(secret,undefined,"image/png")})).status,415);
  assert.equal(env.VIDEO_BUCKET.store.size,0);
});
test('Teacher can publish, everyone can list/stream/seek, teacher can delete',async()=>{
  const env={VIDEO_BUCKET:fakeBucket(),FOLKDANCE_ADMIN_PASSWORD:secret};
  const put=await post({env,request:uploadRequest()});assert.equal(put.status,201);
  const data=await put.json();assert.match(data.video.id,/\.mp4$/);
  const list=await (await getList({env})).json();assert.equal(list.videos.length,1);
  assert.equal(list.videos[0].title,'Múa dân gian thử nghiệm');
  const params={id:data.video.id};
  const get=await getVideo({env,params,request:new Request(endpoint+'/'+params.id)});
  assert.equal(get.status,200);assert.equal(await get.text(),'video');
  assert.equal((await headVideo({env,params})).headers.get('content-length'),'5');
  const ranged=await getVideo({env,params,request:new Request(endpoint+'/'+params.id,{headers:{range:'bytes=1-3'}})});
  assert.equal(ranged.status,206);assert.equal(ranged.headers.get('content-range'),'bytes 1-3/5');assert.equal(await ranged.text(),'ide');
  const noPass=new Request(endpoint+'/'+params.id,{method:'DELETE'});
  assert.equal((await deleteVideo({env,params,request:noPass})).status,401);
  const del=new Request(endpoint+'/'+params.id,{method:'DELETE',headers:{'x-folkdance-admin-key':secret}});
  assert.equal((await deleteVideo({env,params,request:del})).status,200);
  assert.equal((await getList({env}).then(r=>r.json())).videos.length,0);
});
