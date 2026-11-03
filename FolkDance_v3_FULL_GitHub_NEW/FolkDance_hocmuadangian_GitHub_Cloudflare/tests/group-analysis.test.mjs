import test from 'node:test';
import assert from 'node:assert/strict';
import {analyseGroup,inferCount,visibilityRatio,poseCenter} from '../public/group-analysis.mjs';
function makePose(dx=0,vis=1) {
  const p=Array.from({length:33},()=>({x:.5+dx,y:.5,visibility:vis}));
  for(const [k,xy] of Object.entries({
    11:[.4,.3],12:[.6,.3],13:[.30,.5],14:[.70,.5],15:[.22,.68],16:[.78,.68],
    23:[.45,.55],24:[.55,.55],25:[.42,.76],26:[.58,.76],27:[.4,.93],28:[.6,.93]}))
    p[+k]={x:xy[0]+dx,y:xy[1],visibility:vis};
  return p;
}
const refs=(n=10)=>Array.from({length:n},(_,t)=>({t,pts:makePose()}));
const frames=(counts)=>counts.map((n,t)=>({t,poses:Array.from({length:n},(_,i)=>makePose(i*.27))}));

test('Visibility and centers are based on observable joints only',()=>{
  assert.equal(visibilityRatio(makePose()),1);
  assert.equal(visibilityRatio(makePose(0,.1)),0);
  assert.equal(poseCenter(makePose(0,.1)),null);
});
test('Count inference uses upper quartile of detections, not unique identities',()=>{
  assert.equal(inferCount(frames([3,3,2,3,1,3,3,2])),3);
  assert.equal(inferCount(frames([0,0,0])),0);
});
test('Full good group yields a single group grade with no student ID',()=>{
  const out=analyseGroup(frames(Array(10).fill(2)),refs(),{expectedCount:2});
  assert.equal(out.group.score,100);
  assert.equal(out.group.coverage,100);
  assert.deepEqual(out.people.map(x=>x.id),['Cả nhóm']);
  assert.equal(out.group.countMismatchFrames,0);
});
test('Missing people are excluded from scoring, not counted as 0',()=>{
  const out=analyseGroup(frames([2,2,1,1,1,1,1,2,2,2]),refs(),{expectedCount:2});
  assert.equal(out.group.coverage,50);
  assert.equal(out.group.score,null);
  assert.equal(out.group.countMismatchFrames,5);
  assert.ok(out.events.some(e=>e.code==='count'));
});
test('Partial gaps may have a score but never silently penalize group',()=>{
  const out=analyseGroup(frames([2,2,2,1,2,2,1,2,2,2]),refs(),{expectedCount:2});
  assert.equal(out.group.coverage,80);
  assert.equal(out.group.score,100);
  assert.equal(out.group.reliability,'Cần giáo viên kiểm tra');
});
test('Poorly visible joints are marked uncertain and excluded',()=>{
  const f=frames(Array(10).fill(2));
  for(const p of f[1].poses)p.forEach(j=>j.visibility=.1);
  const out=analyseGroup(f,refs(),{expectedCount:2});
  assert.equal(out.group.unclearFrames,1);
  assert.equal(out.group.validFrames,9);
  assert.ok(out.events.some(e=>e.code==='unclear'));
});
test('Proximity is flagged as risk only; no claims of proven identity switch',()=>{
  const f=frames(Array(10).fill(2));
  for(let t=3;t<=5;t++)f[t].poses[1]=makePose(.05);
  const out=analyseGroup(f,refs(),{expectedCount:2});
  assert.equal(out.group.riskFrames,3);
  assert.ok(out.events.some(e=>e.code==='proximity'));
  assert.ok(out.notes.some(n=>n.includes('không chứng minh đã đổi ID')));
});
test('Groups of more than four are not silently accepted',()=>{
  const f=[{t:0,poses:Array.from({length:5},(_,i)=>makePose(i*.12))}];
  const out=analyseGroup(f,refs(),{expectedCount:4});
  assert.equal(out.group.maxDetected,5);
  assert.equal(out.group.overLimitFrames,1);
  assert.equal(out.group.score,null);
});
test('No frames: no grade, no divide-by-zero, no personal data',()=>{
  const out=analyseGroup([],refs(),{});
  assert.equal(out.group.score,null);
  assert.equal(out.group.coverage,0);
  assert.equal(out.people.length,1);
  assert.equal(out.people[0].id,'Cả nhóm');
});
test('No reference sample yields no grade and a review flag',()=>{
  const out=analyseGroup(frames([2,2,2,2,2]),[],{expectedCount:2});
  assert.equal(out.group.score,null);
  assert.equal(out.group.refMissingFrames,5);
  assert.ok(out.events.some(e=>e.code==='reference'));
});

test('Reordered detector outputs yield identical group scores',()=>{
  const base=frames(Array(6).fill(2));
  const reversed=base.map((f,i)=>({t:f.t,poses:i%2?[...f.poses].reverse():f.poses}));
  assert.equal(analyseGroup(base,refs(),{expectedCount:2}).group.score,
    analyseGroup(reversed,refs(),{expectedCount:2}).group.score);
});
test('FolkDance 3 uses an internal 70-point review threshold and exposes group-only components',()=>{
  const out=analyseGroup(frames(Array(8).fill(2)),refs(),{expectedCount:2});
  assert.equal(out.group.threshold,70);
  assert.equal(out.group.accuracy,100);
  assert.equal(out.group.stability,100);
  assert.equal(out.group.synchrony,100);
  assert.equal(out.group.score,100);
});
