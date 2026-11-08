import {apiJson,checkAdmin,requireBucket,sameOrigin} from "../../../src/video-api.mjs";

// MV giới thiệu được công khai. Tuyệt đối không trỏ vào sessions/ (video học sinh riêng tư).
const KEY="intro/mv-hoc-sinh.mp4";
const LIMIT=80*1024*1024; // Dưới giới hạn request của Pages Free; file lớn hơn có thể tải qua R2 Dashboard.
function videoHeaders(object){
  const headers=new Headers();
  object.writeHttpMetadata?.(headers);
  headers.set("Content-Type","video/mp4");
  headers.set("Content-Disposition","inline");
  headers.set("Accept-Ranges","bytes");
  headers.set("X-Content-Type-Options","nosniff");
  headers.set("Cache-Control","public, max-age=60");
  return headers;
}
export async function onRequestHead({env}){
  const missing=requireBucket(env);if(missing)return new Response(null,{status:503});
  try{
    const obj=await env.VIDEO_BUCKET.head(KEY);
    if(!obj)return new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
    const headers=videoHeaders(obj);headers.set("Content-Length",String(obj.size));
    return new Response(null,{status:200,headers});
  }catch(e){console.error("Intro video head",e);return new Response(null,{status:500});}
}
export async function onRequestGet({request,env}){
  const missing=requireBucket(env);if(missing)return missing;
  try{
    const requestedRange=request.headers.get("range");
    const obj=await env.VIDEO_BUCKET.get(KEY,requestedRange?{range:request.headers}:{});
    if(!obj)return apiJson({error:"Chưa có video giới thiệu."},404);
    const headers=videoHeaders(obj);
    const partial=Boolean(requestedRange&&obj.range&&Number.isFinite(obj.range.offset));
    if(partial){
      const from=obj.range.offset,length=obj.range.length;
      headers.set("Content-Range",`bytes ${from}-${from+length-1}/${obj.size}`);
      headers.set("Content-Length",String(length));
    }else headers.set("Content-Length",String(obj.size));
    return new Response(obj.body,{status:partial?206:200,headers});
  }catch(e){console.error("Intro video GET",e);return apiJson({error:"Không thể phát video giới thiệu."},500);}
}
export async function onRequestPost({request,env}){
  const missing=requireBucket(env);if(missing)return missing;
  if(!sameOrigin(request))return apiJson({error:"Không cho phép tải video từ nguồn khác."},403);
  const auth=await checkAdmin(env,request);if(!auth.ok)return apiJson({error:auth.error},auth.code);
  if((request.headers.get("content-type")||"").split(";")[0].toLowerCase()!=="video/mp4")
    return apiJson({error:"Video giới thiệu phải là MP4 (H.264)."},415);
  const size=Number(request.headers.get("content-length"));
  if(!Number.isSafeInteger(size)||size<1)return apiJson({error:"Không xác định được dung lượng tệp."},411);
  if(size>LIMIT)return apiJson({error:"Video vượt 80 MB. Hãy nén hoặc tải trực tiếp qua R2 Dashboard."},413);
  if(!request.body)return apiJson({error:"Video trống."},400);
  try{
    await env.VIDEO_BUCKET.put(KEY,request.body,{httpMetadata:{contentType:"video/mp4"}});
    return apiJson({ok:true,key:KEY,size},201);
  }catch(e){console.error("Intro video POST",e);return apiJson({error:"Không lưu được video giới thiệu vào R2."},500);}
}
