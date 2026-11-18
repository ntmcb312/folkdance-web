import test from 'node:test';
import assert from 'node:assert/strict';
import {formatNewsDate, splitParagraphs, imageUrl, layoutNews, metaText} from '../public/news.mjs';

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
