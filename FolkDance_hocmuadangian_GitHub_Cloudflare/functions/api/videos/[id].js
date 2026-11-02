import {PREFIX, VIDEO_ID_RE, apiJson, checkAdmin, sameOrigin, requireBucket} from "../../../src/video-api.mjs";

function safeKey(params) {
  const id = params?.id;
  return typeof id === "string" && VIDEO_ID_RE.test(id) ? PREFIX + id : null;
}
function videoHeaders(obj) {
  const h = new Headers();
  obj.writeHttpMetadata?.(h);
  h.set("Content-Type",obj.httpMetadata?.contentType || "video/mp4");
  h.set("Accept-Ranges","bytes");
  h.set("X-Content-Type-Options","nosniff");
  h.set("Cache-Control","public, max-age=60");
  h.set("Content-Disposition","inline");
  return h;
}
export async function onRequestGet({request,env,params}) {
  const unavailable = requireBucket(env); if (unavailable) return unavailable;
  const key = safeKey(params); if (!key) return apiJson({error:"Mã video không hợp lệ."},400);
  try {
    const wantsRange = request.headers.get("range");
    const obj = await env.VIDEO_BUCKET.get(key, wantsRange ? {range:request.headers} : {});
    if (!obj) return apiJson({error:"Không tìm thấy video."},404);
    const headers = videoHeaders(obj);
    const isPartial = Boolean(wantsRange && obj.range && Number.isFinite(obj.range.offset));
    if (isPartial) {
      const from = obj.range.offset, length = obj.range.length;
      headers.set("Content-Range",`bytes ${from}-${from+length-1}/${obj.size}`);
      headers.set("Content-Length",String(length));
    } else headers.set("Content-Length",String(obj.size));
    return new Response(obj.body,{status:isPartial?206:200,headers});
  } catch (e) { console.error("R2 video:",e); return apiJson({error:"Không phát được video mẫu."},500); }
}
export async function onRequestHead({env,params}) {
  const unavailable = requireBucket(env); if (unavailable) return unavailable;
  const key = safeKey(params); if (!key) return new Response(null,{status:400});
  const obj = await env.VIDEO_BUCKET.head(key);
  if (!obj) return new Response(null,{status:404});
  const headers = videoHeaders(obj); headers.set("Content-Length",String(obj.size));
  return new Response(null,{status:200,headers});
}
export async function onRequestDelete({request,env,params}) {
  const unavailable = requireBucket(env); if (unavailable) return unavailable;
  if (!sameOrigin(request)) return apiJson({error:"Không cho phép yêu cầu từ website khác."},403);
  const key = safeKey(params); if (!key) return apiJson({error:"Mã video không hợp lệ."},400);
  const auth = await checkAdmin(env,request);
  if (!auth.ok) return apiJson({error:auth.error},auth.code);
  try {await env.VIDEO_BUCKET.delete(key);return apiJson({ok:true});}
  catch (e) {console.error("R2 delete:",e);return apiJson({error:"Không thể xóa video khỏi R2."},500);}
}
