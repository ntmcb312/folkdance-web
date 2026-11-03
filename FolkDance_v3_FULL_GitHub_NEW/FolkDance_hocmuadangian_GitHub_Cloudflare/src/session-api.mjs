import {apiJson,requireBucket,checkAdmin,sameOrigin} from './video-api.mjs';
export {apiJson};
export const SESSION_PREFIX='sessions/reports/';
export const VIDEO_PREFIX='sessions/videos/';
export const SESSION_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const REPORT_MAX_BYTES=8*1024*1024;
export const STUDENT_VIDEO_MAX_BYTES=50*1024*1024;
export function reportKey(id){return SESSION_PREFIX+id+'.json';}
export function videoKey(id,ext){return VIDEO_PREFIX+id+'.'+ext;}
export function validId(id){return typeof id==='string'&&SESSION_ID.test(id);}
export function videoExt(type){return type==='video/mp4'?'mp4':type==='video/webm'?'webm':null;}
export function checkBinding(env){return requireBucket(env);}
export async function guard(env,request,requireOrigin=false){
  const missing=checkBinding(env);if(missing)return missing;
  if(requireOrigin&&!sameOrigin(request))return apiJson({error:'Yêu cầu khác nguồn bị từ chối.'},403);
  const permission=await checkAdmin(env,request);
  if(!permission.ok)return apiJson({error:permission.error},permission.code);
  return null;
}
export function metadataFor(report){
 return {title:String(report.title||'Buổi tập').slice(0,100),date:String(report.date||'').slice(0,40),
  sample:String(report.sampleTitle||'').slice(0,100),score:String(report.group?.score??''),
  coverage:String(report.group?.coverage??''),videoExt:String(report.videoExt||''),kind:String(report.kind||'Nhóm').slice(0,40)};
}
export function validateReport(data){
  if(!data||typeof data!=='object'||Array.isArray(data)||!validId(data.reportId))return 'Mã báo cáo không hợp lệ.';
  if(typeof data.title!=='string'||!data.title.trim()||data.title.length>100)return 'Tên buổi tập không hợp lệ.';
  if(typeof data.sampleTitle!=='string'||data.sampleTitle.length>100)return 'Tên video mẫu quá dài.';
  if(!Number.isFinite(Date.parse(data.date)))return 'Thời gian báo cáo không hợp lệ.';
  if(!data.group||typeof data.group!=='object'||!(data.group.score===null||(Number.isFinite(data.group.score)&&data.group.score>=0&&data.group.score<=100)))return 'Điểm báo cáo không hợp lệ.';
  if(!Array.isArray(data.frames)||data.frames.length>1000||!Array.isArray(data.referenceFrames)||data.referenceFrames.length>1000)return 'Dữ liệu khung xương không hợp lệ.';
  if(data.videoExt!==null&&data.videoExt!==''&&data.videoExt!=='mp4'&&data.videoExt!=='webm')return 'Định dạng video không hợp lệ.';
  return null;
}
