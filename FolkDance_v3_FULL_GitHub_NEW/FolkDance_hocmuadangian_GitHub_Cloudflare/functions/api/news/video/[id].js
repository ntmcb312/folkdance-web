import {apiJson, requireBucket} from '../../../../src/video-api.mjs';
import {validVideoId, videoKey, guardAdmin, VIDEO_MIME} from '../../../../src/news-api.mjs';

function headersFor(obj, id) {
  const h = new Headers();
  h.set('Content-Type', VIDEO_MIME[id.split('.').pop().toLowerCase()]);
  h.set('Accept-Ranges', 'bytes');
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Cache-Control', 'public, max-age=3600');
  h.set('Content-Disposition', 'inline');
  h.set('Content-Security-Policy', "default-src 'none'; sandbox");
  return h;
}

// Công khai: phát video đính kèm bài tin tức (hỗ trợ tua nhờ Range). Chỉ phục vụ tiền tố news/videos/.
export async function onRequestGet({request, env, params}) {
  const missing = requireBucket(env);
  if (missing) return missing;
  if (!validVideoId(params?.id)) return apiJson({error: 'Mã video không hợp lệ.'}, 400);
  try {
    const range = request.headers.get('range');
    const obj = await env.VIDEO_BUCKET.get(videoKey(params.id), range ? {range: request.headers} : {});
    if (!obj) return apiJson({error: 'Không tìm thấy video.'}, 404);
    const headers = headersFor(obj, params.id);
    const partial = Boolean(range && obj.range && Number.isFinite(obj.range.offset));
    if (partial) {
      const from = obj.range.offset, length = obj.range.length;
      headers.set('Content-Range', `bytes ${from}-${from + length - 1}/${obj.size}`);
      headers.set('Content-Length', String(length));
    } else headers.set('Content-Length', String(obj.size));
    return new Response(obj.body, {status: partial ? 206 : 200, headers});
  } catch (e) {
    console.error('News video get:', e);
    return apiJson({error: 'Không phát được video.'}, 500);
  }
}

export async function onRequestHead({env, params}) {
  const missing = requireBucket(env);
  if (missing) return missing;
  if (!validVideoId(params?.id)) return new Response(null, {status: 400});
  const obj = await env.VIDEO_BUCKET.head(videoKey(params.id));
  if (!obj) return new Response(null, {status: 404});
  const headers = headersFor(obj, params.id);
  headers.set('Content-Length', String(obj.size));
  return new Response(null, {status: 200, headers});
}

// Chỉ giáo viên: dọn video đã tải lên nhưng bài viết lưu thất bại.
export async function onRequestDelete({request, env, params}) {
  const denied = await guardAdmin(env, request);
  if (denied) return denied;
  if (!validVideoId(params?.id)) return apiJson({error: 'Mã video không hợp lệ.'}, 400);
  try {
    await env.VIDEO_BUCKET.delete(videoKey(params.id));
    return apiJson({ok: true});
  } catch (e) {
    console.error('News video delete:', e);
    return apiJson({error: 'Không xóa được video.'}, 500);
  }
}
