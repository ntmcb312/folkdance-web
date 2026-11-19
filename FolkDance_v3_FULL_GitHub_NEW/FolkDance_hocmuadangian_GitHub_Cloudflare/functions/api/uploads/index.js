import {apiJson, checkAdmin, requireBucket, sameOrigin, MEDIA_TYPES, PREFIX} from '../../../src/video-api.mjs';
import {validId, videoKey} from '../../../src/session-api.mjs';
import {VIDEO_PREFIX, VIDEO_MAX_BYTES} from '../../../src/news-api.mjs';

const MAX_BYTES=500*1024*1024;
const PART_BYTES=8*1024*1024;
const KEY_RE=/^(?:samples\/[0-9a-f-]{36}\.(?:mp4|webm)|sessions\/videos\/[0-9a-f-]{36}\.(?:mp4|webm)|news\/videos\/[0-9a-f-]{36}\.(?:mp4|webm))$/i;
const UPLOAD_ID_MAX_LENGTH=600;
function validKey(key){return typeof key==='string'&&key.length<140&&KEY_RE.test(key);}
function validUploadId(value){return typeof value==='string'&&value.length>=1&&value.length<=UPLOAD_ID_MAX_LENGTH&&!/[\r\n\x00]/.test(value);}
function validSize(size){return Number.isSafeInteger(size)&&size>0&&size<=MAX_BYTES;}
function validParts(parts){return Array.isArray(parts)&&parts.length>0&&parts.length<=63&&parts.every((p,i)=>p&&Number.isSafeInteger(p.partNumber)&&p.partNumber===i+1&&typeof p.etag==='string'&&p.etag.length>0&&p.etag.length<=200);}
export async function onRequestPost({request,env}){
 const missing=requireBucket(env);if(missing)return missing;
 if(!sameOrigin(request))return apiJson({error:'Yêu cầu từ nguồn khác bị từ chối.'},403);
 const admin=await checkAdmin(env,request);if(!admin.ok)return apiJson({error:admin.error},admin.code);
 let data;
 try{data=await request.json();}catch{return apiJson({error:'Dữ liệu JSON không hợp lệ.'},400);}
 if(!data||typeof data!=='object')return apiJson({error:'Yêu cầu không hợp lệ.'},400);
 try{
  if(data.action==='create'){
   const type=(data.type||'').toLowerCase(),ext=MEDIA_TYPES[type],size=data.size;
   if(!ext)return apiJson({error:'Chỉ nhận video MP4 hoặc WebM.'},415);
   if(!validSize(size))return apiJson({error:'Mỗi video không được vượt 500 MB.'},413);
   let key,opts={httpMetadata:{contentType:type}};
   if(data.kind==='sample'){
    const title=String(data.title||'').trim().slice(0,100);
    if(!title)return apiJson({error:'Cần đặt tên bài múa.'},400);
    const description=String(data.description||'').trim().slice(0,300);
    key=PREFIX+crypto.randomUUID()+'.'+ext;
    opts.customMetadata={title,description};
   }else if(data.kind==='news'){
    if(size>VIDEO_MAX_BYTES)return apiJson({error:'Mỗi video đính kèm bài tin tức không được vượt 300 MB.'},413);
    key=VIDEO_PREFIX+crypto.randomUUID()+'.'+ext;
   }else if(data.kind==='session'){
    if(!validId(data.reportId))return apiJson({error:'Mã buổi tập không hợp lệ.'},400);
    key=videoKey(data.reportId,ext);
    if(await env.VIDEO_BUCKET.head(key))return apiJson({error:'Video buổi tập đã tồn tại.'},409);
   }else return apiJson({error:'Loại video không được hỗ trợ.'},400);
   const upload=await env.VIDEO_BUCKET.createMultipartUpload(key,opts);
   return apiJson({ok:true,key,uploadId:upload.uploadId,partBytes:PART_BYTES},201);
  }
  if(data.action==='complete'){
   const {key,uploadId,size,parts}=data;
   if(!validKey(key)||!validUploadId(uploadId)||!validSize(size)||!validParts(parts))return apiJson({error:'Thông tin hoàn tất tải lên không hợp lệ.'},400);
   if(key.startsWith(VIDEO_PREFIX)&&size>VIDEO_MAX_BYTES)return apiJson({error:'Mỗi video đính kèm bài tin tức không được vượt 300 MB.'},413);
   // Validate expected part count before finalizing the object.
   if(parts.length!==Math.ceil(size/PART_BYTES))return apiJson({error:'Thiếu phần video hoặc dung lượng chưa khớp.'},400);
   const handle=env.VIDEO_BUCKET.resumeMultipartUpload(key,uploadId);
   const done=await handle.complete(parts);
   const obj=await env.VIDEO_BUCKET.head(key);
   if(!obj||obj.size!==size){
    await env.VIDEO_BUCKET.delete(key);
    return apiJson({error:'Dung lượng video sau khi ghép không đúng. Video đã bị loại khỏi R2.'},409);
   }
   const id=key.split('/').pop();
   return apiJson({ok:true,key,id,size,etag:done.httpEtag||null});
  }
  if(data.action==='abort'){
   if(!validKey(data.key)||!validUploadId(data.uploadId))return apiJson({error:'Mã tải lên không hợp lệ.'},400);
   await env.VIDEO_BUCKET.resumeMultipartUpload(data.key,data.uploadId).abort();
   return apiJson({ok:true});
  }
  return apiJson({error:'Thao tác không hợp lệ.'},400);
 }catch(error){console.error('R2 multipart:',error);return apiJson({error:'Tải lên R2 thất bại. Kiểm tra kết nối và thử lại.'},500);}
}
