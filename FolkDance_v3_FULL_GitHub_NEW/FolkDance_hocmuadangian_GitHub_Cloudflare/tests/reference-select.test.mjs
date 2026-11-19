import test from 'node:test';
import assert from 'node:assert/strict';
import {mirrorPose, pickByRule, selectLeaderFrames, prepareReference, describeComparison, poseMetrics} from '../public/reference-select.mjs';
import {analyseGroup} from '../public/group-analysis.mjs';

// Tư thế đứng; armUp=true: tay PHẢI của người (điểm 12-14-16, nằm bên trái màn hình) giơ cao, tay trái buông.
function pose({dx = 0, scale = 1, armUp = false} = {}) {
  const pts = {
    11: [.6, .3], 12: [.4, .3], 13: [.66, .5], 14: armUp ? [.34, .16] : [.34, .5], 15: [.7, .68], 16: armUp ? [.3, .02] : [.3, .68],
    23: [.56, .55], 24: [.44, .55], 25: [.57, .76], 26: [.43, .76], 27: [.58, .93], 28: [.42, .93]
  };
  const p = Array.from({length: 33}, () => ({x: .5 + dx, y: .5, visibility: 1}));
  for (const [k, [x, y]] of Object.entries(pts)) p[+k] = {x: .5 + (x - .5) * scale + dx, y: .5 + (y - .5) * scale, visibility: 1};
  return p;
}
const close = (a, b) => Math.abs(a - b) < 1e-9;

test('Đối xứng gương: lật ngang và đổi nhãn trái/phải; lật hai lần trở về như cũ', () => {
  const p = pose({armUp: true}), m = mirrorPose(p);
  assert.ok(close(m[11].x, 1 - p[12].x) && close(m[11].y, p[12].y));
  assert.ok(close(m[15].x, 1 - p[16].x) && close(m[15].y, p[16].y), 'cổ tay phải giơ cao thành cổ tay trái giơ cao');
  assert.ok(m[15].y < .1 && m[16].y > .6);
  const back = mirrorPose(m);
  assert.ok(back.every((q, i) => close(q.x, p[i].x) && close(q.y, p[i].y)));
  assert.equal(mirrorPose(null), null);
});

test('Chọn người theo vị trí: trái, giữa, phải, to nhất', () => {
  const poses = [pose({dx: .1}), pose({dx: -.3, scale: .6}), pose({dx: .35, scale: .8})];
  assert.equal(pickByRule(poses, 'left'), 1);
  assert.equal(pickByRule(poses, 'right'), 2);
  assert.equal(pickByRule(poses, 'center'), 0);
  assert.equal(pickByRule(poses, 'largest'), 0);
  assert.equal(pickByRule([pose()], 'right'), 0);
  assert.equal(pickByRule([], 'left'), -1);
  assert.equal(poseMetrics(null), null);
});

test('Bám người dẫn theo track ID kể cả khi hai người đổi chỗ; khung mất dấu ngắn bị bỏ chứ không thay người khác', () => {
  const lead = x => pose({dx: x, armUp: true}), other = x => pose({dx: x});
  const frames = [
    {t: 0, poses: [lead(-.2), other(.2)], trackIds: [1, 2]},
    {t: .5, poses: [lead(-.2), other(.2)], trackIds: [1, 2]},
    {t: 1, poses: [lead(-.1), other(.1)], trackIds: [1, 2]},
    {t: 1.5, poses: [other(.0)], trackIds: [2]},                 // người dẫn tạm mất dấu 0,5 giây
    {t: 2, poses: [other(-.1), lead(.1)], trackIds: [2, 1]},     // hai người đã đổi chỗ
    {t: 2.5, poses: [other(-.2), lead(.2)], trackIds: [2, 1]}
  ];
  const out = selectLeaderFrames(frames, 'left');
  assert.equal(out.usedTracks, true);
  assert.deepEqual(out.frames.map(f => f.t), [0, .5, 1, 2, 2.5]);
  assert.ok(out.frames.every(f => f.poses.length === 1 && f.pts[16].y < .1), 'luôn là người dẫn (giơ tay)');
  assert.equal(out.skipped, 1);
  assert.equal(out.reacquired, 0);
});

test('Người dẫn mất dấu lâu thì chọn lại theo vị trí và ghi nhận số lần', () => {
  const frames = [
    {t: 0, poses: [pose({dx: -.2}), pose({dx: .2})], trackIds: [1, 2]},
    {t: .5, poses: [pose({dx: -.2}), pose({dx: .2})], trackIds: [1, 2]},
    {t: 3, poses: [pose({dx: -.2}), pose({dx: .2})], trackIds: [7, 2]}
  ];
  const out = selectLeaderFrames(frames, 'left');
  assert.equal(out.frames.length, 3);
  assert.equal(out.reacquired, 1);
  // Không có track ID (nhận diện toàn cảnh): chọn theo vị trí ở từng khung
  const noIds = selectLeaderFrames(frames.map(({t, poses}) => ({t, poses})), 'right');
  assert.equal(noIds.usedTracks, false);
  assert.ok(noIds.frames.every(f => f.pts[11].x > .7));
});

test('prepareReference không sửa dữ liệu gốc và ghi thông tin vào báo cáo', () => {
  const source = [{t: 0, pts: pose(), poses: [pose({dx: -.2}), pose({dx: .2})], trackIds: [1, 2]}];
  const before = JSON.stringify(source);
  const led = prepareReference(source, {mode: 'leader', leader: 'right', mirror: true});
  assert.equal(JSON.stringify(source), before);
  assert.equal(led.info.compareMode, 'leader');
  assert.equal(led.info.leaderRule, 'right');
  assert.equal(led.info.mirror, true);
  assert.equal(led.info.referencePeople, 1);
  assert.equal(prepareReference(source, {mode: 'leader', leader: 'weird'}).info.leaderRule, 'center');
  const formation = prepareReference(source, {mode: 'formation'});
  assert.equal(formation.info.referencePeople, 2);
  assert.equal(describeComparison({compareMode: 'leader', leaderRule: 'left', mirror: true}), 'Cả nhóm theo người mẫu bên trái màn hình · đối xứng gương');
  assert.equal(describeComparison({compareMode: 'formation', referencePeople: 1}), 'Theo một người mẫu');
});

// ---- Đầu-cuối với bộ chấm điểm nhóm ----
const T = Array.from({length: 10}, (_, t) => t);
// Video mẫu có 2 người: người bên trái giơ tay (người dẫn), người bên phải đứng yên.
const twoPersonReference = T.map(t => ({t, pts: pose({dx: -.25, armUp: true}), poses: [pose({dx: -.25, armUp: true}), pose({dx: .25})], trackIds: [1, 2]}));
const students = (n, make) => T.map(t => ({t, poses: Array.from({length: n}, (_, i) => make(i))}));

test('Mẫu 2 người, 4 học sinh cùng theo người dẫn: trước đây không chấm được, nay chấm đúng', () => {
  const group = students(4, i => pose({dx: (i - 1.5) * .22, armUp: true}));
  const old = analyseGroup(group, twoPersonReference, {expectedCount: 4});
  assert.equal(old.group.score, null, 'ghép theo đội hình thì mẫu ít người hơn học sinh → không có điểm');
  const led = prepareReference(twoPersonReference, {mode: 'leader', leader: 'left'});
  const now = analyseGroup(group, led.frames, {expectedCount: 4});
  assert.equal(now.group.coverage, 100);
  assert.ok(now.group.accuracy >= 99, String(now.group.accuracy));
  const wrongLeader = analyseGroup(group, prepareReference(twoPersonReference, {mode: 'leader', leader: 'right'}).frames, {expectedCount: 4});
  assert.ok(wrongLeader.group.accuracy < now.group.accuracy - 10, 'chọn sai người dẫn phải cho điểm thấp hơn rõ rệt');
});

test('Học sinh tập đối xứng gương: bật tùy chọn gương thì không bị chấm sai', () => {
  const mirrored = students(3, i => mirrorPose(pose({dx: (i - 1) * .25, armUp: true})));
  const led = {mode: 'leader', leader: 'left'};
  const plain = analyseGroup(mirrored, prepareReference(twoPersonReference, led).frames, {expectedCount: 3});
  const withMirror = analyseGroup(mirrored, prepareReference(twoPersonReference, {...led, mirror: true}).frames, {expectedCount: 3});
  assert.ok(withMirror.group.accuracy >= 99, String(withMirror.group.accuracy));
  assert.ok(plain.group.accuracy < withMirror.group.accuracy - 10, `không gương ${plain.group.accuracy} / có gương ${withMirror.group.accuracy}`);
});

test('Mô tả cho luyện tập một người không ghi "Cả nhóm"', () => {
  assert.equal(describeComparison({compareMode: 'leader', leaderRule: 'right', expectedCount: 1}), 'Theo người mẫu bên phải màn hình');
});
