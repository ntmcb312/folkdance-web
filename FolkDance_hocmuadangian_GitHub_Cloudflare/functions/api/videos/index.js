import {MAX_BYTES, PREFIX, MEDIA_TYPES, apiJson, sameOrigin, cleanHeader, checkAdmin, requireBucket} from "../../../src/video-api.mjs";

// Public catalogue: only teacher-published sample videos, not student recordings.
export async function onRequestGet({env}) {
  const unavailable = requireBucket(env); if (unavailable) return unavailable;
  try {
    const videos = []; let cursor;
    do {
      const result = await env.VIDEO_BUCKET.list({prefix:PREFIX, include:["customMetadata"], limit:200, ...(cursor ? {cursor}: {})});
      for (const obj of result.objects) {
        const id = obj.key.slice(PREFIX.length);
        if (!/^[0-9a-f-]{36}\.(mp4|webm)$/i.test(id)) continue;
        videos.push({id, title:obj.customMetadata?.title || "Video mẫu", description:obj.customMetadata?.description || "",
          size:obj.size, createdAt: obj.uploaded?.toISOString?.() || null});
      }
      cursor = result.truncated ? result.cursor : undefined;
    } while (cursor && videos.length < 1000);
    videos.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
    return apiJson({videos});
  } catch (e) { console.error("R2 list:", e); return apiJson({error:"Không đọc được thư viện R2. Kiểm tra binding."},500); }
}

// Teacher-only raw video upload, streaming to R2. No R2 secret or key in public JS.
export async function onRequestPost({request, env}) {
  const unavailable = requireBucket(env); if (unavailable) return unavailable;
  if (!sameOrigin(request)) return apiJson({error:"Không cho phép tải lên từ website khác."},403);
  const auth = await checkAdmin(env, request);
  if (!auth.ok) return apiJson({error:auth.error},auth.code);
  const type = (request.headers.get("content-type") || "").split(";")[0].toLowerCase();
  if (!MEDIA_TYPES[type]) return apiJson({error:"Chỉ chấp nhận video MP4 hoặc WebM."},415);
  const size = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size < 1) return apiJson({error:"Không đọc được dung lượng tệp. Hãy chọn video từ máy."},411);
  if (size > MAX_BYTES) return apiJson({error:"Bản demo giới hạn video mẫu 50 MB/tệp."},413);
  if (!request.body) return apiJson({error:"Tệp video trống."},400);
  const title = cleanHeader(request.headers.get("x-video-title"), 100);
  const description = cleanHeader(request.headers.get("x-video-description"), 300);
  if (!title) return apiJson({error:"Cần nhập tên bài múa."},400);
  const id = `${crypto.randomUUID()}.${MEDIA_TYPES[type]}`;
  try {
    await env.VIDEO_BUCKET.put(PREFIX+id, request.body, {
      httpMetadata:{contentType:type}, customMetadata:{title,description}
    });
    return apiJson({ok:true, video:{id,title,description,size}},201);
  } catch (e) { console.error("R2 upload:",e); return apiJson({error:"Tải lên thất bại. Kiểm tra R2 và kích thước tệp."},500); }
}
