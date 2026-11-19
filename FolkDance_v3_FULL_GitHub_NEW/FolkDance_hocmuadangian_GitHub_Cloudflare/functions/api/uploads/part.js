import {apiJson,checkAdmin,requireBucket,sameOrigin} from '../../../src/video-api.mjs';
const PART_BYTES=8*1024*1024;
const KEY_RE=/^(?:samples\/[0-9a-f-]{36}\.(?:mp4|webm)|sessions\/videos\/[0-9a-f-]{36}\.(?:mp4|webm)|news\/videos\/[0-9a-f-]{36}\.(?:mp4|webm))$/i;
export async function onRequestPut({request,env}){
 const missing=requireBucket(env);if(missing)return missing;
 if(!sameOrigin(request))return apiJson({error:'Nguồn tải video không được phép.'},403);
 const admin=await checkAdmin(env,request);if(!admin.ok)return apiJson({error:admin.error},admin.code);
 const url=new URL(request.url),key=url.searchParams.get('key'),uploadId=url.searchParams.get('uploadId'),partNumber=Number(url.searchParams.get('partNumber'));
 if(!key||key.length>140||!KEY_RE.test(key)||!uploadId||uploadId.length>600||/[\r\n\x00]/.test(uploadId)||!Number.isInteger(partNumber)||partNumber<1||partNumber>63)return apiJson({error:'Thông tin phần video không hợp lệ.'},400);
 const size=Number(request.headers.get('content-length'));
 if(request.headers.has('content-length')&&(!Number.isSafeInteger(size)||size<1||size>PART_BYTES))return apiJson({error:'Mỗi phần video tối đa 8 MB.'},413);
 if(!request.body)return apiJson({error:'Không có dữ liệu video.'},400);
 try{
  const body=await request.arrayBuffer();
  if(body.byteLength<1||body.byteLength>PART_BYTES)return apiJson({error:'Dung lượng phần video không hợp lệ.'},413);
  const handle=env.VIDEO_BUCKET.resumeMultipartUpload(key,uploadId);
  const result=await handle.uploadPart(partNumber,body);
  return apiJson({partNumber:result.partNumber,etag:result.etag});
 }catch(error){console.error('R2 part:',error);return apiJson({error:'Không thể tải phần video lên R2.'},500);}
}
