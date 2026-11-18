import {apiJson} from '../../../../src/video-api.mjs';
import {IMAGE_TYPES, IMAGE_MAX_BYTES, imageKey, sniffImage, guardAdmin} from '../../../../src/news-api.mjs';

// Chỉ giáo viên: tải một ảnh JPG/PNG/WebP (tối đa 5 MB) cho bài viết.
// Trình duyệt thường nén ảnh trước khi gửi; máy chủ vẫn kiểm tra lại loại tệp bằng chữ ký đầu tệp.
export async function onRequestPost({request, env}) {
  const denied = await guardAdmin(env, request);
  if (denied) return denied;
  const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const ext = IMAGE_TYPES[type];
  if (!ext) return apiJson({error: 'Chỉ nhận ảnh JPG, PNG hoặc WebP.'}, 415);
  const declared = Number(request.headers.get('content-length'));
  if (!Number.isSafeInteger(declared) || declared < 1) return apiJson({error: 'Không xác định được dung lượng ảnh.'}, 411);
  if (declared > IMAGE_MAX_BYTES) return apiJson({error: 'Ảnh vượt quá 5 MB.'}, 413);
  try {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length < 1 || bytes.length > IMAGE_MAX_BYTES) return apiJson({error: 'Ảnh vượt quá 5 MB.'}, 413);
    if (sniffImage(bytes) !== ext) return apiJson({error: 'Nội dung tệp không đúng định dạng ảnh đã khai báo.'}, 415);
    const imageId = crypto.randomUUID() + '.' + ext;
    await env.VIDEO_BUCKET.put(imageKey(imageId), bytes, {httpMetadata: {contentType: type}});
    return apiJson({ok: true, imageId}, 201);
  } catch (e) {
    console.error('News image upload:', e);
    return apiJson({error: 'Không tải được ảnh lên R2.'}, 500);
  }
}
