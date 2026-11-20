import test from 'node:test';
import assert from 'node:assert/strict';
import {formatNewsDate, splitParagraphs, imageUrl, layoutNews, metaText, videoUrl, embedUrl, videoItems, looksLikeVideoLink, thumbSource} from '../public/news.mjs';

test('Định dạng ngày dd.mm.yyyy; giá trị lạ trả về rỗng', () => {
  assert.equal(formatNewsDate('2026-11-13'), '13.11.2026');
  assert.equal(formatNewsDate('2026-11-13T09:00:00.000Z'), '13.11.2026');
  assert.equal(formatNewsDate(''), '');
  assert.equal(formatNewsDate(null), '');
  assert.equal(formatNewsDate('13/11/2026'), '');
});

test('Tách đoạn văn, bỏ dòng trống, không biến văn bản thành HTML', () => {
  assert.deepEqual(splitParagraphs('Đoạn 1\n\n  Đoạn 2  \n\n\nĐoạn 3'), ['Đoạn 1', 'Đoạn 2', 'Đoạn 3']);
  assert.deepEqual(splitParagraphs('<script>x</script>'), ['<script>x</script>']);
  assert.deepEqual(splitParagraphs(''), []);
  assert.deepEqual(splitParagraphs(undefined), []);
});

test('Chỉ tạo đường dẫn ảnh từ mã ảnh hợp lệ', () => {
  const id = '8675eeca-4cc7-4970-b5bd-3d16f02b52ab';
  assert.equal(imageUrl(id + '.jpg'), '/api/news/image/' + id + '.jpg');
  assert.equal(imageUrl(id + '.webp'), '/api/news/image/' + id + '.webp');
  for (const bad of [null, undefined, '', 'x.jpg', id, id + '.svg', '../' + id + '.jpg', 'javascript:alert(1)', id + '.jpg?x=1'])
    assert.equal(imageUrl(bad), null, String(bad));
});

test('Bố cục: 1 bài nổi bật, 4 tin nổi bật, phần còn lại', () => {
  const posts = Array.from({length: 9}, (_, i) => ({id: 'p' + i}));
  const {featured, highlights, rest} = layoutNews(posts);
  assert.equal(featured.id, 'p0');
  assert.deepEqual(highlights.map(p => p.id), ['p1', 'p2', 'p3', 'p4']);
  assert.deepEqual(rest.map(p => p.id), ['p5', 'p6', 'p7', 'p8']);
  assert.deepEqual(layoutNews([]), {featured: null, highlights: [], rest: []});
  assert.deepEqual(layoutNews(undefined), {featured: null, highlights: [], rest: []});
  assert.equal(layoutNews([{id: 'a'}, {id: 'b'}]).highlights.length, 1);
});

test('Dòng thông tin gồm ngày và chuyên mục', () => {
  assert.equal(metaText({date: '2026-11-13', category: 'Tin tức'}), '13.11.2026 · Tin tức');
  assert.equal(metaText({category: 'Tin tức'}), 'Tin tức');
  assert.equal(metaText(null), '');
});

test('Video: chỉ phát tệp hợp lệ và chỉ nhúng đúng khuôn YouTube/Vimeo', () => {
  const id = '8675eeca-4cc7-4970-b5bd-3d16f02b52ab';
  assert.equal(videoUrl(id + '.mp4'), '/api/news/video/' + id + '.mp4');
  assert.equal(videoUrl(id + '.webm'), '/api/news/video/' + id + '.webm');
  for (const bad of [null, '', id, id + '.avi', '../' + id + '.mp4', id + '.mp4?x=1']) assert.equal(videoUrl(bad), null, String(bad));
  assert.equal(embedUrl('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  assert.equal(embedUrl('https://player.vimeo.com/video/123456'), 'https://player.vimeo.com/video/123456');
  for (const bad of ['https://evil.example/embed/dQw4w9WgXcQ', 'http://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', 'javascript:alert(1)',
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"onload="x', 'https://player.vimeo.com/video/abc', null])
    assert.equal(embedUrl(bad), null, String(bad));
});

test('Danh sách video của bài bỏ mục không hợp lệ; nhãn Video chỉ hiện khi có video', () => {
  const id = '8675eeca-4cc7-4970-b5bd-3d16f02b52ab';
  const items = videoItems({videos: [
    {kind: 'file', id: id + '.mp4'}, {kind: 'file', id: 'bad.mp4'},
    {kind: 'link', url: 'https://youtu.be/dQw4w9WgXcQ', embed: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'},
    {kind: 'link', url: 'https://x.example', embed: 'https://evil.example/x'}, null
  ]});
  assert.deepEqual(items.map(i => i.kind), ['file', 'link']);
  assert.deepEqual(videoItems({}), []);
  assert.deepEqual(videoItems(null), []);
  assert.equal(metaText({date: '2026-11-13', category: 'Tin tức', videoCount: 2}), '13.11.2026 · Tin tức · ▶ Video');
  assert.equal(metaText({date: '2026-11-13', category: 'Tin tức', videoCount: 0}), '13.11.2026 · Tin tức');
});

test('Kiểm tra nhanh liên kết video ở trình duyệt', () => {
  for (const ok of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ', 'https://vimeo.com/123456'])
    assert.equal(looksLikeVideoLink(ok), true, ok);
  for (const bad of ['', 'youtube.com/watch?v=x', 'http://youtu.be/dQw4w9WgXcQ', 'https://evil.example/a.mp4', 'javascript:alert(1)'])
    assert.equal(looksLikeVideoLink(bad), false, bad);
});

test('Ảnh nền danh sách: ưu tiên ảnh minh họa, rồi tới ảnh từ video', () => {
  const id = '8675eeca-4cc7-4970-b5bd-3d16f02b52ab';
  assert.deepEqual(thumbSource({imageId: id + '.jpg', videoThumb: 'yt:dQw4w9WgXcQ'}), {type: 'img', src: '/api/news/image/' + id + '.jpg', fromVideo: false});
  assert.equal(thumbSource({videoThumb: 'poster:' + id + '.jpg'}).src, '/api/news/image/' + id + '.jpg');
  assert.equal(thumbSource({videoThumb: 'yt:dQw4w9WgXcQ'}).src, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
  assert.deepEqual(thumbSource({videoThumb: 'file:' + id + '.mp4'}), {type: 'video', src: '/api/news/video/' + id + '.mp4#t=0.5', fromVideo: true});
  for (const bad of ['', 'yt:x', 'file:../a.mp4', 'poster:a.svg', 'evil:x', null]) assert.equal(thumbSource({videoThumb: bad}), null, String(bad));
  assert.equal(thumbSource(null), null);
});
