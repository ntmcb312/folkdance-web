import {apiJson, sameOrigin, checkAdmin, requireBucket} from "../../../src/video-api.mjs";
import {LINK_PREFIX, LINK_ID_RE} from "../../../src/link-api.mjs";

export async function onRequestDelete({request,env,params}) {
 const unavailable=requireBucket(env);if(unavailable)return unavailable;
 if(!sameOrigin(request))return apiJson({error:"Không cho phép yêu cầu từ website khác."},403);
 const id=params?.id;
 if(typeof id!=="string"||!LINK_ID_RE.test(id))return apiJson({error:"Mã liên kết không hợp lệ."},400);
 const auth=await checkAdmin(env,request);if(!auth.ok)return apiJson({error:auth.error},auth.code);
 try{await env.VIDEO_BUCKET.delete(LINK_PREFIX+id);return apiJson({ok:true});}
 catch(e){console.error("R2 link delete:",e);return apiJson({error:"Không thể xóa liên kết."},500);}
}
