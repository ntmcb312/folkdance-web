import {apiJson,guard,SESSION_PREFIX,reportKey,metadataFor,validateReport,REPORT_MAX_BYTES,videoKey} from '../../../src/session-api.mjs';
// Teacher-only listing. Metadata is read from R2, not exposed through public video endpoints.
export async function onRequestGet({request,env}){
 const denied=await guard(env,request);if(denied)return denied;
 try{
   let cursor;const sessions=[];
   do{
     const listing=await env.VIDEO_BUCKET.list({prefix:SESSION_PREFIX,include:['customMetadata'],limit:200,...(cursor?{cursor}:{})});
     for(const obj of listing.objects){
       const id=obj.key.slice(SESSION_PREFIX.length).replace(/\.json$/,'');
       if(!/^[0-9a-f-]{36}$/i.test(id)||!obj.key.endsWith('.json'))continue;
       const m=obj.customMetadata||{};
       sessions.push({reportId:id,title:m.title||'Buổi tập',date:m.date||obj.uploaded?.toISOString()||'',
        sampleTitle:m.sample||'',score:m.score===''||m.score===undefined?null:Number(m.score),
        coverage:m.coverage===''||m.coverage===undefined?null:Number(m.coverage),hasVideo:!!m.videoExt,kind:m.kind||'Nhóm'});
     }
     cursor=listing.truncated?listing.cursor:undefined;
   }while(cursor&&sessions.length<500);
   sessions.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
   return apiJson({sessions:sessions.slice(0,100)});
 }catch(e){console.error('Session list:',e);return apiJson({error:'Không lấy được lịch sử từ R2.'},500);}
}
export async function onRequestPost({request,env}){
 const denied=await guard(env,request,true);if(denied)return denied;
 const length=Number(request.headers.get('content-length'));
 if(request.headers.get('content-length')&&(!Number.isFinite(length)||length>REPORT_MAX_BYTES))return apiJson({error:'Báo cáo vượt giới hạn 8 MB.'},413);
 try{
  const body=await request.text();if(new TextEncoder().encode(body).length>REPORT_MAX_BYTES)return apiJson({error:'Báo cáo vượt giới hạn 8 MB.'},413);
  const data=JSON.parse(body);const invalid=validateReport(data);if(invalid)return apiJson({error:invalid},400);
  const existing=await env.VIDEO_BUCKET.head(reportKey(data.reportId));if(existing)return apiJson({error:'Báo cáo đã tồn tại. Không ghi đè.'},409);
  if(data.videoExt){const media=await env.VIDEO_BUCKET.head(videoKey(data.reportId,data.videoExt));if(!media)return apiJson({error:'Chưa tìm thấy video buổi tập đã tải lên.'},409);}
  // Save only teacher-provided group summary / anonymized landmarks. Never publish this prefix.
  await env.VIDEO_BUCKET.put(reportKey(data.reportId),JSON.stringify(data),{
   httpMetadata:{contentType:'application/json; charset=utf-8'},customMetadata:metadataFor(data)
  });
  return apiJson({ok:true,reportId:data.reportId},201);
 }catch(e){if(e instanceof SyntaxError)return apiJson({error:'JSON báo cáo không hợp lệ.'},400);
   console.error('Session save:',e);return apiJson({error:'Không lưu được báo cáo vào R2.'},500);}
}
