import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeVideoUrl} from '../src/link-api.mjs';
import {onRequestGet as listLinks,onRequestPost as addLink} from '../functions/api/links/index.js';
import {onRequestDelete as deleteLink} from '../functions/api/links/[id].js';

const origin='https://folkdance-web.pages.dev';
const password='strong-teacher-password-1234';
function fakeBucket(){
 const store=new Map();
 return {
  store,
  async put(key,body,opts){store.set(key,{body:typeof body==='string'?body:String(body),...opts,uploaded:new Date('2026-11-03T10:00:00Z')});},
  async list({prefix}){return {objects:[...store].filter(([key])=>key.startsWith(prefix)).map(([key,obj])=>({key,customMetadata:obj.customMetadata,uploaded:obj.uploaded})),truncated:false};},
  async delete(key){store.delete(key);}
 };
}
function makeReq({body={title:'Múa xòe',url:'https://youtu.be/abcdefghijk',description:'Học liệu'},pwd=password,orig=origin}={}){
 return new Request(origin+'/api/links',{method:'POST',headers:{origin:orig,'x-folkdance-admin-key':pwd,'Content-Type':'application/json'},body:JSON.stringify(body)});
}
test('Accepts YouTube/Vimeo HTTPS and rejects spoofed, non-HTTPS and unsafe URLs',()=>{
 for(const url of ['https://youtu.be/abcdefghijk','https://www.youtube.com/watch?v=abcdefghijk','https://vimeo.com/1234567'])
  assert.ok(normalizeVideoUrl(url));
 for(const url of ['http://youtu.be/abcdefghijk','https://youtube.com.evil.example/watch?v=x','javascript:alert(1)','https://127.0.0.1/','https://user:pass@youtube.com/watch?v=x','https://youtube.com/'])
  assert.equal(normalizeVideoUrl(url),null);
});
test('Requires bound R2, teacher password, same origin, valid JSON and supported URL',async()=>{
 const b=fakeBucket(),env={VIDEO_BUCKET:b,FOLKDANCE_ADMIN_PASSWORD:password};
 assert.equal((await listLinks({env:{}})).status,503);
 assert.equal((await addLink({env,request:makeReq({pwd:'incorrect'})})).status,401);
 assert.equal((await addLink({env,request:makeReq({orig:'https://evil.example'})})).status,403);
 assert.equal((await addLink({env,request:makeReq({body:{title:'Try',url:'https://evil.example/a'}})})).status,400);
 assert.equal((await addLink({env,request:makeReq({body:{title:'',url:'https://vimeo.com/1234567'}})})).status,400);
 assert.equal((await addLink({env,request:new Request(origin+'/api/links',{method:'POST',headers:{'x-folkdance-admin-key':password,'Content-Type':'application/json'},body:'broken'})})).status,400);
 assert.equal(b.store.size,0);
});
test('Teacher adds shared link; everyone sees it; only teacher can delete',async()=>{
 const b=fakeBucket(),env={VIDEO_BUCKET:b,FOLKDANCE_ADMIN_PASSWORD:password};
 const res=await addLink({env,request:makeReq()});assert.equal(res.status,201);
 const item=(await res.json()).link;
 assert.ok(item.id.endsWith('.json'));
 assert.equal(b.store.size,1);
 assert.ok([...b.store.keys()][0].startsWith('internet-links/'));
 const listing=await listLinks({env});assert.equal(listing.status,200);
 const links=(await listing.json()).links;assert.equal(links.length,1);
 assert.equal(links[0].title,'Múa xòe');
 assert.equal(links[0].url,'https://youtu.be/abcdefghijk');
 assert.equal(links[0].embed,'https://www.youtube-nocookie.com/embed/abcdefghijk');
 assert.equal((await deleteLink({env,params:{id:item.id},request:new Request(origin+'/api/links/'+item.id,{method:'DELETE'})})).status,401);
 assert.equal((await deleteLink({env,params:{id:'../../sessions/foo'},request:new Request(origin+'/api/links/a',{method:'DELETE',headers:{'x-folkdance-admin-key':password}})})).status,400);
 assert.equal((await deleteLink({env,params:{id:item.id},request:new Request(origin+'/api/links/'+item.id,{method:'DELETE',headers:{'x-folkdance-admin-key':password}})})).status,200);
 assert.equal((await (await listLinks({env})).json()).links.length,0);
});
test('HTML UI preserves R2 upload and includes Internet links without adding links to pose reference select',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 for(const id of ['cloud-upload-form','cloud-upload-btn','internet-link-form','internet-url','internet-add-btn'])
  assert.ok(html.includes(`id="${id}"`));
 assert.ok(html.includes('Tải video lên thư viện'));
 assert.ok(js.includes("api('/api/links'"));
 assert.ok(js.includes('for(const item of internetLinks)'));
 assert.ok(js.includes('for(const item of library)el.add(new Option(item.title,item.id))'));
 assert.ok(js.includes('reference-embed'));
 assert.ok(html.includes('id="reference-embed"'));
});
