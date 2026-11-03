import {apiJson,guard,validId,videoKey,videoExt,STUDENT_VIDEO_MAX_BYTES} from '../../../../src/session-api.mjs';
function keyFrom(id,type){const ext=videoExt(type);return ext?videoKey(id,ext):null;}
export async function onRequestPut({request,env,params}){
 const denied=await guard(env,request,true);if(denied)return denied;
 if(!validId(params?.id))return apiJson({error:'Mã buổi tập không hợp lệ.'},400);
 const type=(request.headers.get('content-type')||'').split(';')[0].toLowerCase(),key=keyFrom(params.id,type);
 if(!key)return apiJson({error:'Chỉ hỗ trợ MP4 / WebM.'},415);
 const size=Number(request.headers.get('content-length'));
 if(!Number.isSafeInteger(size)||size<1)return apiJson({error:'Không xác định được dung lượng video.'},411);
 if(size>STUDENT_VIDEO_MAX_BYTES)return apiJson({error:'Video vượt 50 MB.'},413);
 if(!request.body)return apiJson({error:'Video rỗng.'},400);
 try{
  if(await env.VIDEO_BUCKET.head(key))return apiJson({error:'Video đã tồn tại.'},409);
  await env.VIDEO_BUCKET.put(key,request.body,{httpMetadata:{contentType:type}});
  return apiJson({ok:true,videoExt:videoExt(type)},201);
 }catch(e){console.error('Session video upload:',e);return apiJson({error:'Không thể tải video buổi tập lên R2.'},500);}
}
// Video is private: do NOT expose an unauthenticated <video src> endpoint.
export async function onRequestGet({request,env,params}){
 const denied=await guard(env,request);if(denied)return denied;
 if(!validId(params?.id))return apiJson({error:'Mã buổi tập không hợp lệ.'},400);
 try{
  let obj=null;
  for(const ext of ['mp4','webm']){obj=await env.VIDEO_BUCKET.get(videoKey(params.id,ext));if(obj)break;}
  if(!obj)return apiJson({error:'Không thấy video buổi tập.'},404);
  return new Response(obj.body,{headers:{'Content-Type':obj.httpMetadata?.contentType||'video/mp4',
   'Content-Length':String(obj.size),'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Content-Disposition':'inline'}});
 }catch(e){console.error('Session video get:',e);return apiJson({error:'Không đọc được video buổi tập.'},500);}
}
export async function onRequestDelete({request,env,params}){
 const denied=await guard(env,request,true);if(denied)return denied;
 if(!validId(params?.id))return apiJson({error:'Mã buổi tập không hợp lệ.'},400);
 try{await env.VIDEO_BUCKET.delete([videoKey(params.id,'mp4'),videoKey(params.id,'webm')]);return apiJson({ok:true});}
 catch(e){console.error('Session video remove:',e);return apiJson({error:'Không xóa được video.'},500);}
}
