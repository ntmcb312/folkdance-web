import {apiJson, requireBucket} from '../../../../src/video-api.mjs';
import {validImageId, imageKey, guardAdmin, IMAGE_MIME} from '../../../../src/news-api.mjs';

// Công khai: ảnh minh họa của bài viết. Mã ảnh là UUID duy nhất và không bao giờ đổi nội dung,
// nên có thể cache lâu. Chỉ phục vụ tiền tố news/images/, không đụng tới video học sinh.
export async function onRequestGet({env, params}) {
  const missing = requireBucket(env);
  if (missing) return missing;
  if (!validImageId(params?.id)) return apiJson({error: 'Mã ảnh không hợp lệ.'}, 400);
  try {
    const obj = await env.VIDEO_BUCKET.get(imageKey(params.id));
    if (!obj) return apiJson({error: 'Không tìm thấy ảnh.'}, 404);
    const ext = params.id.split('.').pop().toLowerCase();
    return new Response(obj.body, {headers: {
      'Content-Type': IMAGE_MIME[ext],
      'Content-Length': String(obj.size),
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
      'Content-Security-Policy': "default-src 'none'; sandbox"
    }});
  } catch (e) {
    console.error('News image get:', e);
    return apiJson({error: 'Không đọc được ảnh.'}, 500);
  }
}

// Chỉ giáo viên: dọn ảnh đã tải lên nhưng bài viết lưu thất bại.
export async function onRequestDelete({request, env, params}) {
  const denied = await guardAdmin(env, request);
  if (denied) return denied;
  if (!validImageId(params?.id)) return apiJson({error: 'Mã ảnh không hợp lệ.'}, 400);
  try {
    await env.VIDEO_BUCKET.delete(imageKey(params.id));
    return apiJson({ok: true});
  } catch (e) {
    console.error('News image delete:', e);
    return apiJson({error: 'Không xóa được ảnh.'}, 500);
  }
}
