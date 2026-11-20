import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequestGet as listNews, onRequestPost as createNews} from '../functions/api/news/index.js';
import {onRequestGet as getNews, onRequestPut as updateNews, onRequestDelete as deleteNews} from '../functions/api/news/[id].js';
import {onRequestPost as uploadImage} from '../functions/api/news/image/index.js';
import {onRequestGet as getImage, onRequestDelete as deleteImage} from '../functions/api/news/image/[id].js';
import {onRequestGet as getVideo, onRequestHead as headVideo, onRequestDelete as deleteVideo} from '../functions/api/news/video/[id].js';
import {onRequestPost as uploadsApi} from '../functions/api/uploads/index.js';
import {sniffImage, summaryOf, metadataFor, validatePostInput, validateVideos, todayVN, CATEGORIES} from '../src/news-api.mjs';

const secret = 'strong-teacher-password-123456';
const base = 'https://hocmuadangian.pages.dev/api/news';

function bucket() {
  const store = new Map();
  return {
    store,
    async put(key, body, opts) {
      store.set(key, {bytes: new Uint8Array(await new Response(body).arrayBuffer()), ...opts});
      return {key};
    },
    async head(key) { const x = store.get(key); return x ? {size: x.bytes.length, httpMetadata: x.httpMetadata} : null; },
    async get(key) {
      const x = store.get(key);
      return x ? {
        body: new Blob([x.bytes]).stream(), json: async () => JSON.parse(new TextDecoder().decode(x.bytes)),
        size: x.bytes.length, httpMetadata: x.httpMetadata, customMetadata: x.customMetadata
      } : null;
    },
    async list({prefix}) {
      return {
        objects: [...store].filter(([key]) => key.startsWith(prefix)).map(([key, x]) => ({
          key, customMetadata: x.customMetadata || {}, size: x.bytes.length, uploaded: new Date('2026-11-13T09:00:00Z')
        })),
        truncated: false
      };
    },
    async delete(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) store.delete(key); }
  };
}
const env = () => ({VIDEO_BUCKET: bucket(), FOLKDANCE_ADMIN_PASSWORD: secret});

function jsonReq(url, method, data, {key = secret, origin} = {}) {
  const headers = {'content-type': 'application/json'};
  if (key) headers['x-folkdance-admin-key'] = key;
  if (origin) headers.origin = origin;
  return new Request(url, {method, headers, body: data === undefined ? undefined : JSON.stringify(data)});
}
function plainReq(url, method, {key = secret, origin} = {}) {
  const headers = {};
  if (key) headers['x-folkdance-admin-key'] = key;
  if (origin) headers.origin = origin;
  return new Request(url, {method, headers});
}
const jpeg = () => new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, ...new Array(40).fill(1)]);
const png = () => new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, ...new Array(40).fill(2)]);
const ascii = text => [...text].map(c => c.charCodeAt(0));
const webp = () => new Uint8Array([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP'), ...new Array(30).fill(3)]);
function imageReq(bytes, type = 'image/jpeg', {key = secret, origin, length} = {}) {
  const headers = {'content-type': type};
  if (length !== null) headers['content-length'] = String(length ?? bytes.length);
  if (key) headers['x-folkdance-admin-key'] = key;
  if (origin) headers.origin = origin;
  return new Request(base + '/image', {method: 'POST', headers, body: bytes, duplex: 'half'});
}
const sample = (extra = {}) => ({
  title: 'Lễ khai giảng năm học 2026–2027', category: 'Hoạt động nhà trường', date: '2026-11-13',
  content: 'Trong không khí phấn khởi của những ngày đầu năm học mới.\n\nThầy và trò cùng dự lễ khai giảng.', ...extra
});
async function publish(e, data = sample()) {
  const res = await createNews({env: e, request: jsonReq(base, 'POST', data)});
  assert.equal(res.status, 201, await res.clone().text());
  return (await res.json()).post;
}
async function uploadOk(e, bytes = jpeg(), type = 'image/jpeg') {
  const res = await uploadImage({env: e, request: imageReq(bytes, type)});
  assert.equal(res.status, 201, await res.clone().text());
  return (await res.json()).imageId;
}

test('Ai cũng đọc được danh sách; thiếu binding báo 503', async () => {
  assert.equal((await listNews({env: {}})).status, 503);
  const e = env();
  const res = await listNews({env: e});
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data.posts, []);
  assert.deepEqual(data.categories, CATEGORIES);
});

test('Chỉ giáo viên mới đăng, sửa, xóa bài và tải ảnh', async () => {
  const e = env();
  const post = await publish(e);
  const before = e.VIDEO_BUCKET.store.size;
  const id = post.id;
  // Không có mật khẩu / sai mật khẩu
  for (const key of [null, 'wrong-password-123456']) { // null = không gửi mật khẩu
    assert.equal((await createNews({env: e, request: jsonReq(base, 'POST', sample(), {key})})).status, 401);
    assert.equal((await updateNews({env: e, params: {id}, request: jsonReq(base + '/' + id, 'PUT', sample({title: 'Bị sửa'}), {key})})).status, 401);
    assert.equal((await deleteNews({env: e, params: {id}, request: plainReq(base + '/' + id, 'DELETE', {key})})).status, 401);
    assert.equal((await uploadImage({env: e, request: imageReq(jpeg(), 'image/jpeg', {key})})).status, 401);
    assert.equal((await deleteImage({env: e, params: {id: crypto.randomUUID() + '.jpg'}, request: plainReq(base + '/image/x', 'DELETE', {key})})).status, 401);
  }
  // Yêu cầu từ website khác
  const evil = 'https://attacker.example';
  assert.equal((await createNews({env: e, request: jsonReq(base, 'POST', sample(), {origin: evil})})).status, 403);
  assert.equal((await deleteNews({env: e, params: {id}, request: plainReq(base + '/' + id, 'DELETE', {origin: evil})})).status, 403);
  assert.equal((await uploadImage({env: e, request: imageReq(jpeg(), 'image/jpeg', {origin: evil})})).status, 403);
  assert.equal(e.VIDEO_BUCKET.store.size, before, 'Không có gì bị thay đổi');
  const stored = await (await getNews({env: e, params: {id}})).json();
  assert.equal(stored.title, sample().title);
});

test('Kiểm tra dữ liệu bài viết', async () => {
  const e = env();
  const bad = [
    sample({title: '   '}), sample({title: 'a'.repeat(151)}), sample({content: ''}),
    sample({content: 'x'.repeat(20001)}), sample({category: 'Quảng cáo'}), sample({date: '2026-13-45'}),
    sample({date: '13/11/2026'}), sample({imageId: '../../sessions/videos/x.mp4'}), sample({imageId: 'abc.jpg'})
  ];
  for (const data of bad) {
    const res = await createNews({env: e, request: jsonReq(base, 'POST', data)});
    assert.equal(res.status, 400, JSON.stringify(data).slice(0, 80));
  }
  assert.equal((await createNews({env: e, request: new Request(base, {method: 'POST', headers: {'x-folkdance-admin-key': secret, 'content-type': 'text/plain'}, body: '{}'})})).status, 415);
  assert.equal((await createNews({env: e, request: new Request(base, {method: 'POST', headers: {'x-folkdance-admin-key': secret, 'content-type': 'application/json'}, body: '{khong-phai-json'})})).status, 400);
  // Ảnh chưa tải lên
  const missing = await createNews({env: e, request: jsonReq(base, 'POST', sample({imageId: crypto.randomUUID() + '.jpg'}))});
  assert.equal(missing.status, 409);
  assert.equal(e.VIDEO_BUCKET.store.size, 0);
  // Ký tự điều khiển bị loại, ngày mặc định là hôm nay
  const post = await publish(e, {title: 'Tin\u0000\u0007 mới', content: 'Dòng 1\r\nDòng 2'});
  assert.equal(post.title, 'Tin mới');
  assert.equal(post.content, 'Dòng 1\nDòng 2');
  assert.equal(post.date, todayVN());
  assert.equal(post.category, CATEGORIES[0]);
});

test('Chỉ nhận ảnh JPG/PNG/WebP thật, tối đa 5 MB', async () => {
  const e = env();
  assert.equal((await uploadImage({env: e, request: imageReq(jpeg(), 'image/svg+xml')})).status, 415);
  assert.equal((await uploadImage({env: e, request: imageReq(jpeg(), 'image/gif')})).status, 415);
  assert.equal((await uploadImage({env: e, request: imageReq(jpeg(), 'application/json')})).status, 415);
  // Khai báo PNG nhưng nội dung là JPEG, hoặc tệp chứa script
  assert.equal((await uploadImage({env: e, request: imageReq(jpeg(), 'image/png')})).status, 415);
  const script = new TextEncoder().encode('<script>alert(1)</script>'.padEnd(40, ' '));
  assert.equal((await uploadImage({env: e, request: imageReq(script, 'image/jpeg')})).status, 415);
  assert.equal((await uploadImage({env: e, request: imageReq(jpeg(), 'image/jpeg', {length: null})})).status, 411);
  assert.equal((await uploadImage({env: e, request: imageReq(jpeg(), 'image/jpeg', {length: 5 * 1024 * 1024 + 1})})).status, 413);
  assert.equal(e.VIDEO_BUCKET.store.size, 0);
  assert.match(await uploadOk(e, jpeg(), 'image/jpeg'), /\.jpg$/);
  assert.match(await uploadOk(e, png(), 'image/png'), /\.png$/);
  assert.match(await uploadOk(e, webp(), 'image/webp'), /\.webp$/);
  assert.equal(sniffImage(new Uint8Array(4)), null);
});

test('Giáo viên đăng bài có ảnh; mọi người xem danh sách, bài đầy đủ và ảnh', async () => {
  const e = env();
  const imageId = await uploadOk(e);
  const post = await publish(e, sample({imageId}));
  assert.equal(post.imageId, imageId);
  const list = await (await listNews({env: e})).json();
  assert.equal(list.posts.length, 1);
  const item = list.posts[0];
  assert.equal(item.id, post.id);
  assert.equal(item.title, 'Lễ khai giảng năm học 2026–2027');
  assert.equal(item.imageId, imageId);
  assert.ok(item.summary.startsWith('Trong không khí'));
  assert.equal('content' in item, false, 'Danh sách không trả nội dung đầy đủ');
  const full = await (await getNews({env: e, params: {id: post.id}})).json();
  assert.match(full.content, /lễ khai giảng\./);
  const img = await getImage({env: e, params: {id: imageId}});
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/jpeg');
  assert.equal(img.headers.get('x-content-type-options'), 'nosniff');
  assert.match(img.headers.get('cache-control'), /immutable/);
  assert.equal((await getImage({env: e, params: {id: crypto.randomUUID() + '.jpg'}})).status, 404);
});

test('Bài mới nhất (theo ngày đăng) đứng đầu', async () => {
  const e = env();
  await publish(e, sample({title: 'Bài cũ', date: '2026-09-05'}));
  await publish(e, sample({title: 'Bài mới', date: '2026-11-13'}));
  await publish(e, sample({title: 'Bài giữa', date: '2026-10-01'}));
  const {posts} = await (await listNews({env: e})).json();
  assert.deepEqual(posts.map(p => p.title), ['Bài mới', 'Bài giữa', 'Bài cũ']);
});

test('Sửa bài giữ ngày tạo; đổi hoặc gỡ ảnh sẽ xóa ảnh cũ', async () => {
  const e = env();
  const first = await uploadOk(e);
  const post = await publish(e, sample({imageId: first}));
  // Sửa tiêu đề, không nhắc tới imageId → giữ ảnh
  let res = await updateNews({env: e, params: {id: post.id}, request: jsonReq(base + '/' + post.id, 'PUT', {title: 'Tiêu đề mới', content: post.content})});
  assert.equal(res.status, 200);
  let updated = (await res.json()).post;
  assert.equal(updated.title, 'Tiêu đề mới');
  assert.equal(updated.imageId, first);
  assert.equal(updated.createdAt, post.createdAt);
  assert.ok(e.VIDEO_BUCKET.store.has('news/images/' + first));
  // Thay ảnh mới
  const second = await uploadOk(e, png(), 'image/png');
  res = await updateNews({env: e, params: {id: post.id}, request: jsonReq(base + '/' + post.id, 'PUT', {...sample(), imageId: second})});
  assert.equal(res.status, 200);
  assert.equal(e.VIDEO_BUCKET.store.has('news/images/' + first), false, 'Ảnh cũ đã bị xóa');
  assert.ok(e.VIDEO_BUCKET.store.has('news/images/' + second));
  // Gỡ ảnh
  res = await updateNews({env: e, params: {id: post.id}, request: jsonReq(base + '/' + post.id, 'PUT', {...sample(), imageId: null})});
  assert.equal(res.status, 200);
  assert.equal((await res.json()).post.imageId, null);
  assert.equal(e.VIDEO_BUCKET.store.has('news/images/' + second), false);
  // Sửa bài không tồn tại / dữ liệu sai
  assert.equal((await updateNews({env: e, params: {id: crypto.randomUUID()}, request: jsonReq(base + '/x', 'PUT', sample())})).status, 404);
  assert.equal((await updateNews({env: e, params: {id: post.id}, request: jsonReq(base + '/x', 'PUT', sample({title: ''}))})).status, 400);
  assert.equal((await updateNews({env: e, params: {id: post.id}, request: jsonReq(base + '/x', 'PUT', sample({imageId: crypto.randomUUID() + '.jpg'}))})).status, 409);
});

test('Xóa bài đồng thời xóa ảnh kèm theo; dọn ảnh mồ côi', async () => {
  const e = env();
  const imageId = await uploadOk(e);
  const post = await publish(e, sample({imageId}));
  const del = await deleteNews({env: e, params: {id: post.id}, request: plainReq(base + '/' + post.id, 'DELETE')});
  assert.equal(del.status, 200);
  assert.equal(e.VIDEO_BUCKET.store.size, 0);
  assert.equal((await deleteNews({env: e, params: {id: post.id}, request: plainReq(base + '/' + post.id, 'DELETE')})).status, 404);
  const orphan = await uploadOk(e, webp(), 'image/webp');
  assert.equal((await deleteImage({env: e, params: {id: orphan}, request: plainReq(base + '/image/' + orphan, 'DELETE')})).status, 200);
  assert.equal(e.VIDEO_BUCKET.store.size, 0);
});

test('Từ chối mã bài viết và mã ảnh không hợp lệ (không đi ra ngoài tiền tố news/)', async () => {
  const e = env();
  for (const id of ['../sessions/reports/x', 'abc', 'null', '%2e%2e', crypto.randomUUID() + '.json']) {
    assert.equal((await getNews({env: e, params: {id}})).status, 400);
    assert.equal((await deleteNews({env: e, params: {id}, request: plainReq(base + '/x', 'DELETE')})).status, 400);
  }
  for (const id of ['evil.svg', '../../samples/a.mp4', crypto.randomUUID(), crypto.randomUUID() + '.gif']) {
    assert.equal((await getImage({env: e, params: {id}})).status, 400);
  }
});

test('Siêu dữ liệu R2 luôn dưới giới hạn 2 KB dù tiêu đề tiếng Việt dài', async () => {
  const e = env();
  const long = 'Ướ'.repeat(75); // 150 ký tự, mỗi ký tự 3 byte
  const post = await publish(e, sample({title: long, content: 'Ứng dụng đặc biệt ' .repeat(400)}));
  const meta = e.VIDEO_BUCKET.store.get('news/posts/' + post.id + '.json').customMetadata;
  const bytes = Object.entries(meta).reduce((n, [k, v]) => n + new TextEncoder().encode(k + v).length, 0);
  assert.ok(bytes <= 2048, 'siêu dữ liệu ' + bytes + ' byte');
  assert.equal(meta.title, long);
  const full = metadataFor({title: long, category: CATEGORIES[0], date: '2026-11-13', content: 'ư'.repeat(5000), createdAt: new Date().toISOString(), imageId: crypto.randomUUID() + '.jpg'});
  assert.ok(new TextEncoder().encode(JSON.stringify(full)).length < 2048);
});

test('Hàm phụ: tóm tắt và kiểm tra dữ liệu', () => {
  assert.equal(summaryOf('Ngắn gọn.'), 'Ngắn gọn.');
  const s = summaryOf('từ '.repeat(200));
  assert.ok(s.length <= 161 && s.endsWith('…'));
  assert.equal(validatePostInput(null).error.length > 0, true);
  const kept = validatePostInput({title: 'A', content: 'B'}, {category: 'Tin tức', date: '2026-01-02', imageId: null});
  assert.equal(kept.value.category, 'Tin tức');
  assert.equal(kept.value.date, '2026-01-02');
});

// ---------- Video đính kèm ----------
const vid = n => `0000000${n}-aaaa-4bbb-8ccc-dddddddddddd`;
const putVideo = (e, id, type = 'video/mp4') => e.VIDEO_BUCKET.put('news/videos/' + id, new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 1, 2, 3]), {httpMetadata: {contentType: type}});
const YT = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

test('Chỉ nhận liên kết YouTube/Vimeo và tệp video hợp lệ, tối đa 4, bỏ trùng', () => {
  const ok = validateVideos([{kind: 'link', url: YT}, {kind: 'link', url: 'https://youtu.be/dQw4w9WgXcQ'}, {kind: 'file', id: vid(1) + '.mp4'}]);
  assert.equal(ok.value.length, 2);
  assert.equal(ok.value[0].embed, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  // Địa chỉ nhúng do client gửi không được tin
  assert.equal(validateVideos([{kind: 'link', url: YT, embed: 'https://evil.example/x'}]).value[0].embed, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  for (const bad of [
    [{kind: 'link', url: 'http://www.youtube.com/watch?v=dQw4w9WgXcQ'}], [{kind: 'link', url: 'https://evil.example/v.mp4'}],
    [{kind: 'link', url: 'javascript:alert(1)'}], [{kind: 'file', id: '../x.mp4'}], [{kind: 'file', id: vid(1) + '.exe'}], ['x'], 'x'
  ]) assert.ok(validateVideos(bad).error, JSON.stringify(bad));
  assert.ok(validateVideos(Array.from({length: 5}, (_, i) => ({kind: 'file', id: vid(i) + '.mp4'}))).error);
  assert.deepEqual(validateVideos([]).value, []);
});

test('Đăng bài kèm video: kiểm tra tệp tồn tại; danh sách có số video; mọi người xem được video', async () => {
  const e = env();
  const missing = await createNews({env: e, request: jsonReq(base, 'POST', sample({videos: [{kind: 'file', id: vid(1) + '.mp4'}]}))});
  assert.equal(missing.status, 409);
  await putVideo(e, vid(1) + '.mp4');
  const post = await publish(e, sample({videos: [{kind: 'file', id: vid(1) + '.mp4'}, {kind: 'link', url: YT}]}));
  assert.equal(post.videos.length, 2);
  const list = await (await listNews({env: e, request: new Request(base)})).json();
  assert.equal(list.posts[0].videoCount, 2);
  const full = await (await getNews({env: e, params: {id: post.id}})).json();
  assert.equal(full.videos[1].kind, 'link');
  const res = await getVideo({env: e, request: new Request(base + '/video/x'), params: {id: vid(1) + '.mp4'}});
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'video/mp4');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await headVideo({env: e, params: {id: vid(1) + '.mp4'}})).status, 200);
  assert.equal((await getVideo({env: e, request: new Request(base), params: {id: vid(9) + '.mp4'}})).status, 404);
  assert.equal((await getVideo({env: e, request: new Request(base), params: {id: '../sessions/videos/a.mp4'}})).status, 400);
});

test('Sửa bài: giữ video nếu không gửi trường videos; gỡ/đổi video sẽ xóa tệp cũ; xóa bài xóa mọi video', async () => {
  const e = env();
  await putVideo(e, vid(1) + '.mp4'); await putVideo(e, vid(2) + '.webm', 'video/webm');
  const post = await publish(e, sample({videos: [{kind: 'file', id: vid(1) + '.mp4'}]}));
  const keep = await (await updateNews({env: e, params: {id: post.id}, request: jsonReq(base + '/' + post.id, 'PUT', sample({title: 'Tiêu đề mới'}))})).json();
  assert.equal(keep.post.videos.length, 1);
  assert.ok(e.VIDEO_BUCKET.store.has('news/videos/' + vid(1) + '.mp4'));
  const swap = await updateNews({env: e, params: {id: post.id}, request: jsonReq(base + '/' + post.id, 'PUT', sample({videos: [{kind: 'file', id: vid(2) + '.webm'}, {kind: 'link', url: YT}]}))});
  assert.equal(swap.status, 200);
  assert.ok(!e.VIDEO_BUCKET.store.has('news/videos/' + vid(1) + '.mp4'), 'video cũ phải bị xóa');
  const bad = await updateNews({env: e, params: {id: post.id}, request: jsonReq(base + '/' + post.id, 'PUT', sample({videos: [{kind: 'file', id: vid(7) + '.mp4'}]}))});
  assert.equal(bad.status, 409);
  const clear = await updateNews({env: e, params: {id: post.id}, request: jsonReq(base + '/' + post.id, 'PUT', sample({videos: []}))});
  assert.equal((await clear.json()).post.videos.length, 0);
  assert.ok(!e.VIDEO_BUCKET.store.has('news/videos/' + vid(2) + '.webm'));
  await putVideo(e, vid(3) + '.mp4');
  const again = await publish(e, sample({videos: [{kind: 'file', id: vid(3) + '.mp4'}]}));
  assert.equal((await deleteNews({env: e, request: plainReq(base + '/' + again.id, 'DELETE'), params: {id: again.id}})).status, 200);
  assert.ok(!e.VIDEO_BUCKET.store.has('news/videos/' + vid(3) + '.mp4'));
});

test('Chỉ giáo viên được dọn video mồ côi; tải video lên R2 dùng đường dẫn news/videos/', async () => {
  const e = env();
  await putVideo(e, vid(4) + '.mp4');
  assert.equal((await deleteVideo({env: e, request: plainReq(base, 'DELETE', {key: null}), params: {id: vid(4) + '.mp4'}})).status, 401);
  assert.equal((await deleteVideo({env: e, request: plainReq(base, 'DELETE', {origin: 'https://evil.example'}), params: {id: vid(4) + '.mp4'}})).status, 403);
  assert.ok(e.VIDEO_BUCKET.store.has('news/videos/' + vid(4) + '.mp4'));
  assert.equal((await deleteVideo({env: e, request: plainReq(base, 'DELETE'), params: {id: vid(4) + '.mp4'}})).status, 200);
  assert.ok(!e.VIDEO_BUCKET.store.has('news/videos/' + vid(4) + '.mp4'));

  let createdKey = null;
  e.VIDEO_BUCKET.createMultipartUpload = async key => { createdKey = key; return {uploadId: 'u1'}; };
  const up = body => new Request('https://hocmuadangian.pages.dev/api/uploads', {method: 'POST', headers: {'content-type': 'application/json', 'x-folkdance-admin-key': secret}, body: JSON.stringify(body)});
  const made = await uploadsApi({env: e, request: up({action: 'create', kind: 'news', type: 'video/mp4', size: 1000})});
  assert.equal(made.status, 201);
  assert.match(createdKey, /^news\/videos\/[0-9a-f-]{36}\.mp4$/);
  assert.equal((await uploadsApi({env: e, request: up({action: 'create', kind: 'news', type: 'video/x-msvideo', size: 1000})})).status, 415);
  const MB = 1024 * 1024;
  assert.equal((await uploadsApi({env: e, request: up({action: 'create', kind: 'news', type: 'video/mp4', size: 300 * MB})})).status, 201);
  assert.equal((await uploadsApi({env: e, request: up({action: 'create', kind: 'news', type: 'video/mp4', size: 300 * MB + 1})})).status, 413);
  // Video mẫu của thư viện vẫn giữ giới hạn 500 MB
  assert.equal((await uploadsApi({env: e, request: up({action: 'create', kind: 'sample', title: 'Mẫu', type: 'video/mp4', size: 400 * MB})})).status, 201);
});

test('Ảnh nền cho bài chỉ có video: ảnh bìa, YouTube, hoặc khung hình đầu; bài cũ vẫn có', async () => {
  const e = env();
  await putVideo(e, vid(5) + '.mp4');
  const poster = await uploadOk(e);
  const withPoster = await publish(e, sample({title: 'Có ảnh bìa', date: '2026-11-03', videos: [{kind: 'file', id: vid(5) + '.mp4', posterId: poster}]}));
  assert.equal(withPoster.videos[0].posterId, poster);
  await publish(e, sample({title: 'YouTube', date: '2026-11-02', videos: [{kind: 'link', url: YT}]}));
  // Bài cũ: lưu thẳng vào R2 không có videoThumb trong siêu dữ liệu (như bài đăng trước khi có tính năng)
  await putVideo(e, vid(6) + '.mp4');
  const oldId = '99999999-9999-4999-8999-999999999999';
  await e.VIDEO_BUCKET.put('news/posts/' + oldId + '.json', JSON.stringify({id: oldId, ...sample({title: 'Bài cũ', date: '2026-11-01'}), videos: [{kind: 'file', id: vid(6) + '.mp4'}]}),
    {customMetadata: {title: 'Bài cũ', category: 'Tin tức', date: '2026-11-01', summary: 'x', imageId: '', videoCount: '1'}});
  const list = (await (await listNews({env: e, request: new Request(base)})).json()).posts;
  const by = t => list.find(p => p.title === t).videoThumb;
  assert.equal(by('Có ảnh bìa'), 'poster:' + poster);
  assert.equal(by('YouTube'), 'yt:dQw4w9WgXcQ');
  assert.equal(by('Bài cũ'), 'file:' + vid(6) + '.mp4');
  // Ảnh bìa không tồn tại → 409; mã sai → 400
  await putVideo(e, vid(7) + '.mp4');
  assert.equal((await createNews({env: e, request: jsonReq(base, 'POST', sample({videos: [{kind: 'file', id: vid(7) + '.mp4', posterId: vid(8) + '.jpg'}]}))})).status, 409);
  assert.equal((await createNews({env: e, request: jsonReq(base, 'POST', sample({videos: [{kind: 'file', id: vid(7) + '.mp4', posterId: '../x.jpg'}]}))})).status, 400);
});

test('Gỡ video hoặc xóa bài thì xóa luôn ảnh bìa; sửa bài thêm ảnh bìa cho video cũ', async () => {
  const e = env();
  await putVideo(e, vid(1) + '.mp4');
  const post = await publish(e, sample({videos: [{kind: 'file', id: vid(1) + '.mp4'}]}));
  const poster = await uploadOk(e);
  const upd = await (await updateNews({env: e, params: {id: post.id}, request: jsonReq(base + '/' + post.id, 'PUT', sample({videos: [{kind: 'file', id: vid(1) + '.mp4', posterId: poster}]}))})).json();
  assert.equal(upd.post.videos[0].posterId, poster);
  assert.ok(e.VIDEO_BUCKET.store.has('news/videos/' + vid(1) + '.mp4'), 'thêm ảnh bìa không được xóa video');
  await updateNews({env: e, params: {id: post.id}, request: jsonReq(base + '/' + post.id, 'PUT', sample({videos: []}))});
  assert.ok(!e.VIDEO_BUCKET.store.has('news/images/' + poster), 'gỡ video thì xóa ảnh bìa');
  await putVideo(e, vid(2) + '.mp4');
  const p2 = await uploadOk(e);
  const again = await publish(e, sample({videos: [{kind: 'file', id: vid(2) + '.mp4', posterId: p2}]}));
  await deleteNews({env: e, request: plainReq(base + '/' + again.id, 'DELETE'), params: {id: again.id}});
  assert.ok(!e.VIDEO_BUCKET.store.has('news/images/' + p2));
});
