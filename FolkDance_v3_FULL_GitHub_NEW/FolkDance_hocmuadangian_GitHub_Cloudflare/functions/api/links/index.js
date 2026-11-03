import {apiJson, sameOrigin, checkAdmin, requireBucket} from "../../../src/video-api.mjs";
import {LINK_PREFIX, LINK_ID_RE, internetVideoDetails} from "../../../src/link-api.mjs";

// Public list: only links supplied by a teacher, never private student videos.
export async function onRequestGet({env}) {
 const unavailable=requireBucket(env);if(unavailable)return unavailable;
 try {
  const links=[];let cursor;
  do {
   const result=await env.VIDEO_BUCKET.list({prefix:LINK_PREFIX,include:["customMetadata"],limit:200,...(cursor?{cursor}:{})});
   for(const obj of result.objects){
    const id=obj.key.slice(LINK_PREFIX.length),m=obj.customMetadata||{};
    const video=internetVideoDetails(m.url);
    if(!LINK_ID_RE.test(id)||!video)continue;
    links.push({id,title:m.title||"Video từ Internet",description:m.description||"",url:video.url,embed:video.embed,createdAt:obj.uploaded?.toISOString?.()||null});
   }
   cursor=result.truncated?result.cursor:undefined;
  }while(cursor&&links.length<1000);
  links.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
  return apiJson({links});
 }catch(e){console.error("R2 links list:",e);return apiJson({error:"Không đọc được danh sách liên kết Internet."},500);}
}

export async function onRequestPost({request,env}) {
 const unavailable=requireBucket(env);if(unavailable)return unavailable;
 if(!sameOrigin(request))return apiJson({error:"Không cho phép yêu cầu từ website khác."},403);
 const auth=await checkAdmin(env,request);if(!auth.ok)return apiJson({error:auth.error},auth.code);
 if(!(request.headers.get("content-type")||"").toLowerCase().startsWith("application/json"))
  return apiJson({error:"Yêu cầu cần dữ liệu JSON."},415);
 let data;try{const text=await request.text();if(text.length>4500)return apiJson({error:"Dữ liệu liên kết quá lớn."},413);data=JSON.parse(text);}
 catch{return apiJson({error:"Dữ liệu liên kết không hợp lệ."},400);}
 const title=typeof data?.title==="string"?data.title.trim():"";
 const description=typeof data?.description==="string"?data.description.trim():"";
 const video=internetVideoDetails(data?.url);
 if(!title||title.length>100)return apiJson({error:"Tên bài múa phải từ 1 đến 100 ký tự."},400);
 if(description.length>250)return apiJson({error:"Mô tả tối đa 250 ký tự."},400);
 if(!video)return apiJson({error:"Chỉ hỗ trợ liên kết HTTPS của YouTube hoặc Vimeo."},400);
 const id=crypto.randomUUID()+".json";
 try{
  await env.VIDEO_BUCKET.put(LINK_PREFIX+id,JSON.stringify({title,description,url:video.url}),
   {httpMetadata:{contentType:"application/json"},customMetadata:{title,description,url:video.url}});
  return apiJson({ok:true,link:{id,title,description,url:video.url,embed:video.embed}},201);
 }catch(e){console.error("R2 links upload:",e);return apiJson({error:"Không thể lưu liên kết Internet lên R2."},500);}
}
