import test from 'node:test';
import assert from 'node:assert/strict';
import {PersonTracks} from '../public/person-tracker.mjs';
import {BrowserPersonPose} from '../public/browser-person-pose.mjs';
import {analyseGroup} from '../public/group-analysis.mjs';

const box = (x, h = .45) => ({x, y: .9 - h, w: .12, h, score: .9});

test('Lấy mẫu 1 khung/giây: người mất dấu 1 khung vẫn giữ mã cũ (không bị coi là người mới)', () => {
  const t = new PersonTracks({expected: 3});
  const three = [box(.3), box(.5), box(.7)];
  for (let s = 0; s < 5; s++) t.update(three, s);
  const ids = t.update(three, 5).selected.map(s => s.id).sort();
  t.update([box(.3), box(.5)], 6);                       // người bên phải bị bộ phát hiện bỏ sót 1 khung
  const back = t.update(three, 7);
  assert.deepEqual(back.selected.map(s => s.id).sort(), ids);
  assert.ok(back.selected.every(s => !s.uncertain));
});

test('Người mất dấu lâu hơn rồi quay lại đúng chỗ cũ: nhận lại mã cũ; người ở chỗ khác: mã mới', () => {
  const t = new PersonTracks({expected: 2});
  for (let s = 0; s < 6; s++) t.update([box(.3), box(.6)], s * .5);
  const before = t.update([box(.3), box(.6)], 3).selected.map(s => s.id).sort();
  for (let s = 1; s <= 4; s++) t.update([box(.3)], 3 + s * .5);   // mất 2 giây (quá thời gian giữ 1,2 giây)
  const again = t.update([box(.3), box(.61)], 5.5).selected;
  assert.deepEqual(again.map(s => s.id).sort(), before);
  assert.ok(again.every(s => !s.uncertain));
  const t2 = new PersonTracks({expected: 2});
  for (let s = 0; s < 6; s++) t2.update([box(.3), box(.6)], s * .5);
  for (let s = 1; s <= 4; s++) t2.update([box(.3)], 2.5 + s * .5);
  const other = t2.update([box(.3), box(.9 - .12)], 5).selected;
  assert.ok(other.some(s => s.uncertain), 'xuất hiện ở chỗ khác hẳn thì là người mới, còn chưa chắc');
});

// Bộ phát hiện & mô hình giả để thử "tìm lại người bị bỏ sót" mà không cần trình duyệt.
function fakePose(cx, good = true) {
  return Array.from({length: 33}, (_, i) => ({x: cx + (i % 3 - 1) * .05, y: .2 + (i / 33) * .7, visibility: good ? .95 : .1}));
}
function engine(detectionsAt, {goodPose = true} = {}) {
  let call = 0;
  const e = new BrowserPersonPose({
    modelURL: 'x', expected: 3,
    detectorFactory: async () => ({detect: () => ({detections: detectionsAt(call++)})}),
    poseFactory: async () => ({detect: () => ({landmarks: [fakePose(.5, goodPose)]})})
  });
  e.canvas = {width: 0, height: 0, getContext: () => ({clearRect() {}, drawImage() {}})};
  return e;
}
const det = (x) => ({categories: [{categoryName: 'person', score: .9}], boundingBox: {originX: x * 1000, originY: 450, width: 120, height: 450}});
const video = {videoWidth: 1000, videoHeight: 1000};

test('Bộ phát hiện bỏ sót 1 người: AI đo lại đúng chỗ người đó và giữ đủ 3 người (số đo thật, rõ)', async () => {
  const e = engine(i => i < 4 ? [det(.2), det(.45), det(.7)] : [det(.2), det(.45)]);
  await e.init();
  let out;
  for (let i = 0; i < 5; i++) out = e.frame(video, i * .5, 3);
  assert.equal(out.poses.length, 3);
  assert.equal(out.recoveredPeople, 1);
  assert.equal(new Set(out.trackIds).size, 3);
});

test('Không "bịa" người: khung xương đo lại không rõ thì vẫn báo thiếu người', async () => {
  const e = engine(i => i < 4 ? [det(.2), det(.45), det(.7)] : [det(.2), det(.45)], {goodPose: true});
  await e.init();
  for (let i = 0; i < 4; i++) e.frame(video, i * .5, 3);
  e.pose = {detect: () => ({landmarks: [fakePose(.5, false)]})};   // lần đo lại cho kết quả mờ
  const out = e.frame(video, 2, 3);
  assert.equal(out.recoveredPeople, 0);
  assert.equal(out.poses.length, 0, 'mọi khung xương mờ đều bị loại, không thêm người');
});

test('Báo cáo phân loại lý do khung không được chấm, tổng khớp số khung', () => {
  const p = (dx = 0) => {
    const q = Array.from({length: 33}, () => ({x: .5 + dx, y: .5, visibility: 1}));
    Object.entries({11: [.4, .3], 12: [.6, .3], 13: [.3, .5], 14: [.7, .5], 15: [.22, .68], 16: [.78, .68], 23: [.45, .55], 24: [.55, .55], 25: [.42, .76], 26: [.58, .76], 27: [.4, .93], 28: [.6, .93]})
      .forEach(([k, [x, y]]) => { q[+k] = {x: x + dx, y, visibility: 1}; });
    return q;
  };
  const hidden = p(); for (const i of [13, 14, 15, 16, 25, 26, 27, 28]) hidden[i] = {...hidden[i], visibility: .1};
  const refs = Array.from({length: 9}, (_, t) => ({t, pts: p(), poses: [p()]}));
  const frames = [
    {t: 0, poses: [p(), p(.3)]}, {t: 1, poses: [p(), p(.3)]}, {t: 2, poses: [p()]},
    {t: 3, poses: [p(), p(.3)], trackingUncertain: true}, {t: 4, poses: [p(), hidden]}, {t: 20, poses: [p(), p(.3)]}
  ];
  const g = analyseGroup(frames, refs, {expectedCount: 2, sync: {mode: 'auto', offsetSec: 0}}).group;
  assert.deepEqual(g.excluded, {count: 1, uncertain: 1, joints: 1, reference: 1});
  assert.equal(g.validFrames + Object.values(g.excluded).reduce((a, b) => a + b, 0), frames.length);
});
