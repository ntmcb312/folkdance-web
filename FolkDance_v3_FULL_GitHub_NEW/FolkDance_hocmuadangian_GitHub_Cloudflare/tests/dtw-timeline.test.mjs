import test from 'node:test';
import assert from 'node:assert/strict';
import {alignSequences, timingScore} from '../public/dtw-align.mjs';
import {analyseGroup} from '../public/group-analysis.mjs';
import {timelineSegments, niceStep, lagText} from '../public/score-timeline.mjs';

// Tư thế có hai tay chuyển động theo thời gian (góc khuỷu và vai thay đổi liên tục), không lặp lại trong 30 giây.
function poseAt(t, dx = 0) {
  const a = 0.9 * Math.sin(t * 0.9) + 0.4 * Math.sin(t * 0.23), b = 0.8 * Math.cos(t * 0.7 + 1);
  const p = Array.from({length: 33}, () => ({x: .5 + dx, y: .5, visibility: 1}));
  const set = (i, x, y) => { p[i] = {x: x + dx, y, visibility: 1}; };
  set(11, .42, .30); set(12, .58, .30); set(23, .45, .55); set(24, .55, .55);
  set(25, .44, .76); set(26, .56, .76); set(27, .44, .95); set(28, .56, .95);
  set(13, .42 - .12 * Math.cos(a), .30 + .12 * Math.sin(a)); set(15, .42 - .12 * Math.cos(a) - .1 * Math.cos(a + b), .30 + .12 * Math.sin(a) + .1 * Math.sin(a + b));
  set(14, .58 + .12 * Math.cos(b), .30 + .12 * Math.sin(b)); set(16, .58 + .12 * Math.cos(b) + .1 * Math.cos(a), .30 + .12 * Math.sin(b) + .1 * Math.sin(a));
  return p;
}
const T = Array.from({length: 60}, (_, i) => i * .5);              // 30 giây, 2 khung/giây
const reference = T.map(t => ({t, pts: poseAt(t), poses: [poseAt(t)]}));
const group = (delay, n = 2) => T.map(t => ({t, poses: Array.from({length: n}, (_, k) => poseAt(t - delay, (k - .5) * .3))}));
const sync = {mode: 'auto', offsetSec: 0};

test('DTW tìm đúng độ trễ và không phạt động tác đúng khi chậm nhịp', () => {
  const ref = T, motion = t => Math.sin(t * 1.3) + .5 * Math.sin(t * .37);
  for (const delay of [0, .5, 1]) {
    const r = alignSequences(T, ref, (i, j) => 100 - Math.abs(motion(T[i] - delay) - motion(ref[j])) * 60);
    const mid = r.lag.slice(8, 52);
    assert.ok(mid.every(l => Math.abs(l - delay) < 1e-6), `trễ ${delay}: ${mid.slice(0, 5)}`);
    assert.ok(r.score.slice(8, 52).every(s => s > 99));
  }
});

test('DTW giữ thứ tự, bỏ qua khoảng không có mẫu và không khớp ngoài dải', () => {
  const ref = [0, .5, 1, 1.5, 6, 6.5, 7];
  const r = alignSequences([0, .5, 1, 1.5, 3.5, 6, 6.5, 7], ref, () => 80, {bandSec: 1});
  assert.equal(r.match[4], -1, 'khung 3,5 giây không có mẫu trong ±1 giây');
  const matched = r.match.filter(j => j >= 0);
  assert.ok(matched.every((j, i) => i === 0 || j >= matched[i - 1]), 'đường khớp không đi lùi');
  assert.deepEqual(alignSequences([], ref, () => 1).match, []);
  assert.deepEqual(alignSequences([0, 1], [], () => 1).match, [-1, -1]);
  // Khung không chấm được (null) không làm hỏng đường khớp
  const z = alignSequences(T.slice(0, 10), T.slice(0, 10), (i, j) => i === 4 ? null : (i === j ? 100 : 40));
  assert.ok(z.match.every((j, i) => i === 4 || j === i));
});

test('Điểm nhịp: đúng nhịp ≈ 100, càng lệch càng thấp; thiếu dữ liệu thì null', () => {
  assert.equal(timingScore([0, .1, -.1, 0]), 100);
  assert.ok(timingScore(Array(10).fill(.5)) < 80 && timingScore(Array(10).fill(.5)) > 65);
  assert.ok(timingScore(Array(10).fill(1)) < timingScore(Array(10).fill(.5)));
  assert.equal(timingScore([1, 1]), null);
});

test('Chấm nhóm có DTW: chậm nửa nhịp vẫn đúng động tác, nhịp bị tách riêng và có cảnh báo', () => {
  const opts = {expectedCount: 2, sync};
  const onBeat = analyseGroup(group(0), reference, {...opts, alignment: 'dtw'});
  assert.equal(onBeat.group.alignment, 'dtw');
  assert.ok(onBeat.group.accuracy >= 99 && onBeat.group.timing >= 99, JSON.stringify([onBeat.group.accuracy, onBeat.group.timing]));

  const late = analyseGroup(group(1), reference, {...opts, alignment: 'dtw'});
  const oldWay = analyseGroup(group(1), reference, opts);
  assert.equal(oldWay.group.alignment, 'time');
  assert.ok(late.group.accuracy >= 97, 'động tác đúng nên độ chính xác vẫn cao: ' + late.group.accuracy);
  assert.ok(oldWay.group.accuracy < late.group.accuracy - 5, `cách cũ trừ oan: ${oldWay.group.accuracy} vs ${late.group.accuracy}`);
  assert.ok(late.group.timing < 60, 'độ khớp nhịp phải phản ánh trễ 1 giây: ' + late.group.timing);
  assert.ok(Math.abs(late.group.meanLagSec - 1) < .15, 'lệch trung bình ≈ +1 giây: ' + late.group.meanLagSec);
  assert.ok(late.group.strictAccuracy < late.group.accuracy);
  assert.ok(late.events.some(e => e.code === 'timing' && e.label === 'Chậm nhịp so với mẫu'));
  assert.ok(late.group.score < onBeat.group.score, 'điểm chung vẫn thấp hơn khi chậm nhịp');
  const early = analyseGroup(group(-1), reference, {...opts, alignment: 'dtw'});
  assert.ok(early.events.some(e => e.label === 'Nhanh nhịp so với mẫu'));
  assert.ok(early.group.meanLagSec < -.8);
});

test('Dữ liệu biểu đồ: mỗi khung một điểm, khung không chấm được là null', () => {
  const frames = group(0).map((f, i) => i >= 20 && i < 26 ? {...f, poses: f.poses.slice(0, 1)} : f);
  const out = analyseGroup(frames, reference, {expectedCount: 2, sync, alignment: 'dtw'});
  assert.equal(out.timeline.length, frames.length);
  assert.ok(out.timeline.slice(20, 26).every(p => p.score === null && p.lag === null));
  assert.ok(out.timeline.slice(0, 20).every(p => Number.isFinite(p.score) && Number.isFinite(p.refT)));
  const segments = timelineSegments(out.timeline, .8);
  assert.equal(segments.length, 2, 'đứt đoạn ở chỗ thiếu người');
});

test('Hàm phụ của biểu đồ', () => {
  const s = timelineSegments([{t: 0, score: 80}, {t: .5, score: 70}, {t: 3, score: 60}, {t: 3.5, score: null}, {t: 4, score: 90}], .8);
  assert.deepEqual(s.map(x => x.map(p => p.t)), [[0, .5], [3], [4]]);
  assert.deepEqual(timelineSegments(null, 1), []);
  assert.equal(niceStep(8), 1);
  assert.equal(niceStep(30), 5);
  assert.equal(niceStep(300), 30);
  assert.equal(lagText(.05), 'đúng nhịp');
  assert.equal(lagText(.42), 'chậm 0,4 giây');
  assert.equal(lagText(-1.26), 'nhanh 1,3 giây');
  assert.equal(lagText(null), 'đúng nhịp');
});
