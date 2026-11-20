import {apiJson, requireBucket} from '../../../src/video-api.mjs';
import {
  POST_PREFIX, POST_ID_RE, CATEGORIES, MAX_LIST, imageKey, videoKey, videoFileIds, posterIds, videoThumbFor, postKey, guardAdmin, readJson,
  validatePostInput, listItem, compareNews, savePost
} from '../../../src/news-api.mjs';

// Công khai: danh sách bài (chỉ tiêu đề, tóm tắt, ảnh đại diện) — không trả nội dung đầy đủ.
export async function onRequestGet({env}) {
  const missing = requireBucket(env);
  if (missing) return missing;
  try {
    const posts = [];
    let cursor;
    do {
      const result = await env.VIDEO_BUCKET.list({
        prefix: POST_PREFIX, include: ['customMetadata'], limit: 200, ...(cursor ? {cursor} : {})
      });
      for (const obj of result.objects) {
        const file = obj.key.slice(POST_PREFIX.length);
        if (!file.endsWith('.json')) continue;
        const id = file.slice(0, -'.json'.length);
        if (!POST_ID_RE.test(id)) continue;
        const item = listItem(id, obj.customMetadata || {}, obj.uploaded);
        if (item.title) posts.push(item);
      }
      cursor = result.truncated ? result.cursor : undefined;
    } while (cursor && posts.length < MAX_LIST);
    // Bài đăng trước khi có ảnh nền video: siêu dữ liệu chưa có videoThumb → đọc bài để tính (chỉ các bài này).
    const missing = posts.filter(p => !p.imageId && p.videoCount > 0 && !p.videoThumb).slice(0, 30);
    await Promise.all(missing.map(async p => {
      try { const obj = await env.VIDEO_BUCKET.get(postKey(p.id)); if (obj) p.videoThumb = videoThumbFor(await obj.json()) || null; }
      catch (e) { console.error('News thumb backfill:', e); }
    }));
    posts.sort(compareNews);
    return apiJson({posts: posts.slice(0, MAX_LIST), categories: CATEGORIES});
  } catch (e) {
    console.error('News list:', e);
    return apiJson({error: 'Không đọc được danh sách tin tức.'}, 500);
  }
}

// Chỉ giáo viên: đăng bài mới.
export async function onRequestPost({request, env}) {
  const denied = await guardAdmin(env, request);
  if (denied) return denied;
  const parsed = await readJson(request);
  if (parsed.error) return parsed.error;
  const checked = validatePostInput(parsed.data);
  if (checked.error) return apiJson({error: checked.error}, 400);
  try {
    const {imageId} = checked.value;
    if (imageId && !(await env.VIDEO_BUCKET.head(imageKey(imageId))))
      return apiJson({error: 'Không tìm thấy ảnh đã tải lên. Hãy chọn ảnh và thử lại.'}, 409);
    for (const id of videoFileIds(checked.value))
      if (!(await env.VIDEO_BUCKET.head(videoKey(id))))
        return apiJson({error: 'Không tìm thấy video đã tải lên. Hãy tải lại video và thử lại.'}, 409);
    for (const id of posterIds(checked.value))
      if (!(await env.VIDEO_BUCKET.head(imageKey(id))))
        return apiJson({error: 'Không tìm thấy ảnh bìa video đã tải lên. Hãy thử lại.'}, 409);
    const now = new Date().toISOString();
    const post = {id: crypto.randomUUID(), ...checked.value, createdAt: now, updatedAt: now};
    await savePost(env, post);
    return apiJson({ok: true, post}, 201);
  } catch (e) {
    console.error('News create:', e);
    return apiJson({error: 'Không lưu được bài viết vào R2.'}, 500);
  }
}
