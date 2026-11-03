import {apiJson,guard,validId,reportKey,videoKey} from '../../../src/session-api.mjs';
export async function onRequestGet({request,env,params}){
 const denied=await guard(env,request);if(denied)return denied;
 if(!validId(params?.id))return apiJson({error:'Mã buổi tập không hợp lệ.'},400);
 try{const obj=await env.VIDEO_BUCKET.get(reportKey(params.id));if(!obj)return apiJson({error:'Không thấy báo cáo.'},404);
  return new Response(obj.body,{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch(e){console.error('Session get:',e);return apiJson({error:'Không đọc được báo cáo.'},500);}
}
export async function onRequestDelete({request,env,params}){
 const denied=await guard(env,request,true);if(denied)return denied;
 if(!validId(params?.id))return apiJson({error:'Mã buổi tập không hợp lệ.'},400);
 try{const obj=await env.VIDEO_BUCKET.get(reportKey(params.id));if(!obj)return apiJson({error:'Báo cáo không tồn tại.'},404);
  const report=await obj.json();const keys=[reportKey(params.id)];
  if(['mp4','webm'].includes(report.videoExt))keys.push(videoKey(params.id,report.videoExt));
  await env.VIDEO_BUCKET.delete(keys);return apiJson({ok:true});
 }catch(e){console.error('Session delete:',e);return apiJson({error:'Không thể xóa báo cáo và video.'},500);}
}
