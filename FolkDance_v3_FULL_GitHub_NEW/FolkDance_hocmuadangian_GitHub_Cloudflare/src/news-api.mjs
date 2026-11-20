// Tin tức & hoạt động của nhà trường.
// Ai cũng đọc được; chỉ giáo viên (mật khẩu quản trị) được đăng, sửa, xóa bài và tải ảnh.
// Nội dung là VĂN BẢN THUẦN (không HTML) để giao diện hiển thị bằng textContent, tránh XSS.
import {apiJson, requireBucket, checkAdmin, sameOrigin} from './video-api.mjs';
import {internetVideoDetails} from './link-api.mjs';

export const POST_PREFIX = 'news/posts/';
export const IMAGE_PREFIX = 'news/images/';
export const VIDEO_PREFIX = 'news/videos/';
export const MAX_VIDEOS = 4;
export const VIDEO_MAX_BYTES = 300 * 1024 * 1024;   // mỗi video đính kèm tối đa 300 MB
export const CATEGORIES = ['Hoạt động nhà trường', 'Tin tức', 'Hoạt động văn nghệ', 'Thành tích'];
export const DEFAULT_CATEGORY = CATEGORIES[0];
export const TITLE_MAX = 150;
export const CONTENT_MAX = 20000;
export const SUMMARY_MAX = 160;
export const MAX_LIST = 300;
// 20.000 ký tự tiếng Việt tối đa ~60 KB (3 byte/ký tự) cộng phần JSON.
export const POST_MAX_BYTES = 80 * 1024;
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
// R2 giới hạn customMetadata 2 KB tổng cộng; chừa dư an toàn.
const METADATA_BUDGET = 1800;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
export const POST_ID_RE = new RegExp('^' + UUID + '$', 'i');
export const IMAGE_ID_RE = new RegExp('^' + UUID + '\\.(?:jpg|png|webp)$', 'i');
export const IMAGE_TYPES = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'};
export const IMAGE_MIME = {jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp'};
export const VIDEO_ID_RE = new RegExp('^' + UUID + '\\.(?:mp4|webm)$', 'i');
export const VIDEO_MIME = {mp4: 'video/mp4', webm: 'video/webm'};

const encoder = new TextEncoder();

export const validPostId = id => typeof id === 'string' && POST_ID_RE.test(id);
export const validImageId = id => typeof id === 'string' && IMAGE_ID_RE.test(id);
export const postKey = id => POST_PREFIX + id + '.json';
export const imageKey = id => IMAGE_PREFIX + id;
export const validVideoId = id => typeof id === 'string' && VIDEO_ID_RE.test(id);
export const videoKey = id => VIDEO_PREFIX + id;
/** Mã các tệp video đã tải lên R2 của một bài (bỏ qua liên kết YouTube/Vimeo). */
export const videoFileIds = post => (Array.isArray(post?.videos) ? post.videos : [])
  .filter(v => v?.kind === 'file' && validVideoId(v.id)).map(v => v.id);
/** Ảnh bìa (khung hình chụp từ video tải lên) của các video trong bài. */
export const posterIds = post => (Array.isArray(post?.videos) ? post.videos : [])
  .filter(v => v?.kind === 'file' && validImageId(v.posterId)).map(v => v.posterId);
/** Mã video YouTube từ địa chỉ nhúng đã chuẩn hóa (để lấy ảnh thu nhỏ). */
export const youtubeIdOf = embed => /^https:\/\/www\.youtube-nocookie\.com\/embed\/([\w-]{11})$/.exec(String(embed || ''))?.[1] || null;
/**
 * Ảnh nền cho bài KHÔNG có ảnh minh họa, lấy từ video đầu tiên:
 * "poster:<ảnh bìa>" | "yt:<mã YouTube>" | "file:<mã video>" (trình duyệt tự hiện khung hình đầu).
 */
export function videoThumbFor(post) {
  for (const v of Array.isArray(post?.videos) ? post.videos : []) {
    if (v?.kind === 'file' && validImageId(v.posterId)) return 'poster:' + v.posterId;
    if (v?.kind === 'file' && validVideoId(v.id)) return 'file:' + v.id;
    if (v?.kind === 'link' && youtubeIdOf(v.embed)) return 'yt:' + youtubeIdOf(v.embed);
  }
  return '';
}
export function validVideoThumb(value) {
  const m = /^(poster|file|yt):(.+)$/.exec(String(value || ''));
  if (!m) return null;
  const ok = m[1] === 'poster' ? validImageId(m[2]) : m[1] === 'file' ? validVideoId(m[2]) : /^[\w-]{11}$/.test(m[2]);
  return ok ? m[1] + ':' + m[2] : null;
}

/** Chỉ cho ảnh JPEG/PNG/WebP thật, kiểm tra bằng "chữ ký" đầu tệp chứ không tin Content-Type. */
export function sniffImage(bytes) {
  if (!bytes || bytes.length < 12) return null;
  if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return 'jpg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47 &&
      bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A) return 'png';
  const tag = (from, text) => [...text].every((ch, i) => bytes[from + i] === ch.charCodeAt(0));
  if (tag(0, 'RIFF') && tag(8, 'WEBP')) return 'webp';
  return null;
}

/** Guard cho mọi thao tác ghi: có bucket, cùng nguồn gốc, đúng mật khẩu giáo viên. */
export async function guardAdmin(env, request) {
  const missing = requireBucket(env);
  if (missing) return missing;
  if (!sameOrigin(request)) return apiJson({error: 'Yêu cầu khác nguồn bị từ chối.'}, 403);
  const auth = await checkAdmin(env, request);
  return auth.ok ? null : apiJson({error: auth.error}, auth.code);
}

export async function readJson(request, limit = POST_MAX_BYTES) {
  const type = (request.headers.get('content-type') || '').toLowerCase();
  if (!type.startsWith('application/json')) return {error: apiJson({error: 'Yêu cầu cần dữ liệu JSON.'}, 415)};
  const declared = request.headers.get('content-length');
  if (declared !== null && (!Number.isFinite(Number(declared)) || Number(declared) > limit))
    return {error: apiJson({error: 'Bài viết quá lớn.'}, 413)};
  const text = await request.text();
  if (encoder.encode(text).length > limit) return {error: apiJson({error: 'Bài viết quá lớn.'}, 413)};
  try { return {data: JSON.parse(text)}; }
  catch { return {error: apiJson({error: 'Dữ liệu JSON không hợp lệ.'}, 400)}; }
}

/** Làm sạch văn bản: bỏ ký tự điều khiển; một dòng thì gộp khoảng trắng. Trả null nếu rỗng/quá dài. */
export function cleanText(value, max, {multiline = false} = {}) {
  if (typeof value !== 'string') return null;
  let text = value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  if (!multiline) text = text.replace(/\s+/g, ' ');
  text = text.trim();
  return text.length >= 1 && text.length <= max ? text : null;
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value &&
    value >= '2000-01-01' && value <= '2100-12-31';
}
/** Ngày hôm nay theo giờ Việt Nam (UTC+7), dạng YYYY-MM-DD. */
export function todayVN(now = Date.now()) {
  return new Date(now + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * Danh sách video đính kèm: tối đa 4, mỗi mục là tệp đã tải lên {kind:'file', id} hoặc liên kết
 * YouTube/Vimeo {kind:'link', url}. Liên kết được chuẩn hóa và máy chủ tự tạo địa chỉ nhúng; không tin địa chỉ do client gửi.
 */
export function validateVideos(input) {
  if (!Array.isArray(input)) return {error: 'Danh sách video không hợp lệ.'};
  if (input.length > MAX_VIDEOS) return {error: `Mỗi bài chỉ đính kèm tối đa ${MAX_VIDEOS} video.`};
  const out = [], seen = new Set();
  for (const item of input) {
    let entry = null;
    if (item && item.kind === 'file' && validVideoId(item.id)) {
      entry = {kind: 'file', id: item.id.toLowerCase()};
      if (item.posterId !== undefined && item.posterId !== null && item.posterId !== '') {
        if (!validImageId(item.posterId)) return {error: 'Mã ảnh bìa video không hợp lệ.'};
        entry.posterId = item.posterId.toLowerCase();
      }
    }
    else if (item && item.kind === 'link') {
      const details = internetVideoDetails(item.url);
      if (!details) return {error: 'Chỉ nhận liên kết video YouTube hoặc Vimeo (https).'};
      entry = {kind: 'link', url: details.url, embed: details.embed};
    } else return {error: 'Video đính kèm không hợp lệ.'};
    const key = entry.kind + ':' + (entry.id || entry.embed);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  return {value: out};
}

/**
 * Kiểm tra dữ liệu bài viết do giáo viên gửi.
 * `existing` (khi sửa) cho phép bỏ trống trường để giữ giá trị cũ; riêng imageId: vắng mặt = giữ ảnh,
 * null = gỡ ảnh, chuỗi hợp lệ = đổi ảnh.
 */
export function validatePostInput(data, existing = null) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {error: 'Dữ liệu bài viết không hợp lệ.'};
  const title = cleanText(data.title, TITLE_MAX);
  if (!title) return {error: `Tiêu đề phải từ 1 đến ${TITLE_MAX} ký tự.`};
  const content = cleanText(data.content, CONTENT_MAX, {multiline: true});
  if (!content) return {error: `Nội dung phải từ 1 đến ${CONTENT_MAX} ký tự.`};
  const category = data.category === undefined || data.category === '' ? (existing?.category || DEFAULT_CATEGORY) : data.category;
  if (!CATEGORIES.includes(category)) return {error: 'Chuyên mục không hợp lệ.'};
  const date = data.date === undefined || data.date === '' ? (existing?.date || todayVN()) : data.date;
  if (!validDate(date)) return {error: 'Ngày đăng không hợp lệ (cần dạng năm-tháng-ngày).'};
  let imageId;
  if (!('imageId' in data)) imageId = validImageId(existing?.imageId) ? existing.imageId : null;
  else if (data.imageId === null || data.imageId === '') imageId = null;
  else if (validImageId(data.imageId)) imageId = data.imageId.toLowerCase();
  else return {error: 'Mã ảnh không hợp lệ.'};
  let videos;
  if (!('videos' in data)) {
    const kept = validateVideos(Array.isArray(existing?.videos) ? existing.videos : []);
    videos = kept.value || [];
  } else {
    const checked = validateVideos(data.videos ?? []);
    if (checked.error) return {error: checked.error};
    videos = checked.value;
  }
  return {value: {title, content, category, date, imageId, videos}};
}

export function summaryOf(content, max = SUMMARY_MAX) {
  const flat = String(content).replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  let cut = flat.slice(0, max);
  if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, '') + '…';
}

/** Siêu dữ liệu R2 để liệt kê nhanh mà không phải đọc cả bài. Luôn dưới giới hạn 2 KB. */
export function metadataFor(post) {
  const meta = {
    title: post.title, category: post.category, date: post.date,
    summary: summaryOf(post.content), imageId: post.imageId || '', createdAt: post.createdAt,
    videoCount: String(Array.isArray(post.videos) ? post.videos.length : 0),
    videoThumb: videoThumbFor(post)
  };
  const size = m => Object.entries(m).reduce((n, [k, v]) => n + encoder.encode(k).length + encoder.encode(String(v)).length, 0);
  while (size(meta) > METADATA_BUDGET && meta.summary.length > 20)
    meta.summary = meta.summary.slice(0, Math.floor(meta.summary.length * 0.8)).trimEnd() + '…';
  if (size(meta) > METADATA_BUDGET) meta.summary = '';
  return meta;
}

export function listItem(id, meta = {}, uploaded = null) {
  return {
    id,
    title: meta.title || '',
    category: CATEGORIES.includes(meta.category) ? meta.category : DEFAULT_CATEGORY,
    date: meta.date || (uploaded?.toISOString?.() || '').slice(0, 10),
    summary: meta.summary || '',
    imageId: validImageId(meta.imageId) ? meta.imageId : null,
    createdAt: meta.createdAt || uploaded?.toISOString?.() || null,
    videoCount: Math.min(MAX_VIDEOS, Math.max(0, parseInt(meta.videoCount, 10) || 0)),
    videoThumb: validVideoThumb(meta.videoThumb)
  };
}
/** Mới nhất trước: theo ngày đăng, rồi theo thời điểm tạo. */
export function compareNews(a, b) {
  return String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt));
}

export const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff'
};
export async function savePost(env, post) {
  await env.VIDEO_BUCKET.put(postKey(post.id), JSON.stringify(post), {
    httpMetadata: {contentType: 'application/json; charset=utf-8'},
    customMetadata: metadataFor(post)
  });
}
