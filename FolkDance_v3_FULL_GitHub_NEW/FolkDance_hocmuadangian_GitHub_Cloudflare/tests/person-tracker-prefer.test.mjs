import test from 'node:test';
import assert from 'node:assert/strict';
import {PersonTracks} from '../public/person-tracker.mjs';

const box = (x, h = .6, score = .9) => ({x, y: .95 - h, w: .14, h, score});

test('Luyện tập camera: ưu tiên giữ người đang theo dõi khi có người mới nổi bật hơn bước vào', () => {
  const plain = new PersonTracks({expected: 1}), kept = new PersonTracks({expected: 1});
  for (const tracks of [plain, kept]) {
    tracks.update([box(.2)], 0);
    tracks.update([box(.2)], .2);
  }
  const first = kept.update([box(.2)], .4).selected[0].id;
  plain.update([box(.2)], .4);
  // Người mới to hơn, gần camera hơn bước vào khung
  const intruder = [box(.2), box(.6, .8, .95)];
  const plainPicks = [], keptPicks = [];
  let locked = new Set([first]);
  for (let k = 1; k <= 8; k++) {
    plainPicks.push(plain.update(intruder, .4 + k * .2).selected[0].id);
    const id = kept.update(intruder, .4 + k * .2, 1, {preferIds: locked}).selected[0].id;
    keptPicks.push(id); locked = new Set([id]);
  }
  assert.ok(plainPicks.some(id => id !== first), 'không ưu tiên thì sau vài khung nhảy sang người mới');
  assert.ok(keptPicks.every(id => id === first), 'có ưu tiên thì luôn giữ người đang tập');
});

test('Nhiều người: giữ đúng nhóm đang tập khi có thêm người phía sau', () => {
  const t = new PersonTracks({expected: 2});
  let ids;
  for (let i = 0; i < 4; i++) ids = t.update([box(.15), box(.55)], i * .2).selected.map(s => s.id);
  const next = t.update([box(.15), box(.55), box(.8, .85, .97)], .8, 2, {preferIds: new Set(ids)}).selected.map(s => s.id);
  assert.deepEqual(next.sort(), ids.sort());
});
