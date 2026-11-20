import {apiJson, requireBucket} from '../../../src/video-api.mjs';
import {
  validPostId, validImageId, postKey, imageKey, videoKey, videoFileIds, posterIds, guardAdmin, readJson, validatePostInput, savePost, JSON_HEADERS
} from '../../../src/news-api.mjs';

// Công khai: đọc một bài đầy đủ.
export async function onRequestGet({env, params}) {
  const missing = requireBucket(env);
  if (missing) return missing;
  if (!validPostId(params?.id)) return apiJson({error: 'Mã bài viết không hợp lệ.'}, 400);
  try {
    const obj = await env.VIDEO_BUCKET.get(postKey(params.id));
    if (!obj) return apiJson({error: 'Không tìm thấy bài viết.'}, 404);
    return new Response(obj.body, {headers: JSON_HEADERS});
  } catch (e) {
    console.error('News get:', e);
    return apiJson({error: 'Không đọc được bài viết.'}, 500);
  }
}

// Chỉ giáo viên: sửa bài. Ảnh bị thay hoặc gỡ sẽ được xóa khỏi R2.
export async function onRequestPut({request, env, params}) {
  const denied = await guardAdmin(env, request);
  if (denied) return denied;
  if (!validPostId(params?.id)) return apiJson({error: 'Mã bài viết không hợp lệ.'}, 400);
  const parsed = await readJson(request);
  if (parsed.error) return parsed.error;
  try {
    const obj = await env.VIDEO_BUCKET.get(postKey(params.id));
    if (!obj) return apiJson({error: 'Không tìm thấy bài viết.'}, 404);
    const existing = await obj.json();
    const checked = validatePostInput(parsed.data, existing);
    if (checked.error) return apiJson({error: checked.error}, 400);
    const {imageId} = checked.value;
    if (imageId && imageId !== existing.imageId && !(await env.VIDEO_BUCKET.head(imageKey(imageId))))
      return apiJson({error: 'Không tìm thấy ảnh đã tải lên. Hãy chọn ảnh và thử lại.'}, 409);
    const before = videoFileIds(existing);
    const added = videoFileIds(checked.value).filter(id => !before.includes(id));
    for (const id of added)
      if (!(await env.VIDEO_BUCKET.head(videoKey(id))))
        return apiJson({error: 'Không tìm thấy video đã tải lên. Hãy tải lại video và thử lại.'}, 409);
    const postersBefore = posterIds(existing);
    for (const id of posterIds(checked.value).filter(id => !postersBefore.includes(id)))
      if (!(await env.VIDEO_BUCKET.head(imageKey(id))))
        return apiJson({error: 'Không tìm thấy ảnh bìa video đã tải lên. Hãy thử lại.'}, 409);
    const post = {
      ...existing, ...checked.value, id: params.id,
      createdAt: existing.createdAt, updatedAt: new Date().toISOString()
    };
    await savePost(env, post);
    if (validImageId(existing.imageId) && existing.imageId !== post.imageId) {
      try { await env.VIDEO_BUCKET.delete(imageKey(existing.imageId)); }
      catch (e) { console.error('News old image cleanup:', e); }
    }
    const removed = before.filter(id => !videoFileIds(post).includes(id));
    const removedPosters = postersBefore.filter(id => !posterIds(post).includes(id) && id !== post.imageId);
    if (removed.length || removedPosters.length) {
      try { await env.VIDEO_BUCKET.delete([...removed.map(videoKey), ...removedPosters.map(imageKey)]); }
      catch (e) { console.error('News old video cleanup:', e); }
    }
    return apiJson({ok: true, post});
  } catch (e) {
    console.error('News update:', e);
    return apiJson({error: 'Không cập nhật được bài viết.'}, 500);
  }
}

// Chỉ giáo viên: xóa bài cùng ảnh và video đã tải lên kèm theo.
export async function onRequestDelete({request, env, params}) {
  const denied = await guardAdmin(env, request);
  if (denied) return denied;
  if (!validPostId(params?.id)) return apiJson({error: 'Mã bài viết không hợp lệ.'}, 400);
  try {
    const obj = await env.VIDEO_BUCKET.get(postKey(params.id));
    if (!obj) return apiJson({error: 'Bài viết không tồn tại.'}, 404);
    const existing = await obj.json();
    const keys = [postKey(params.id)];
    if (validImageId(existing.imageId)) keys.push(imageKey(existing.imageId));
    keys.push(...videoFileIds(existing).map(videoKey), ...posterIds(existing).filter(id => id !== existing.imageId).map(imageKey));
    await env.VIDEO_BUCKET.delete(keys);
    return apiJson({ok: true});
  } catch (e) {
    console.error('News delete:', e);
    return apiJson({error: 'Không xóa được bài viết.'}, 500);
  }
}
