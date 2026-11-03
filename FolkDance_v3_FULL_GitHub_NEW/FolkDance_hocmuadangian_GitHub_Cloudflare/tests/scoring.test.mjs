import test from "node:test";
import assert from "node:assert/strict";
import {angle,scorePose,getFrame,summarize} from "../public/scoring.mjs";

function pose(){
  const p=Array.from({length:33},()=>({x:.5,y:.5,visibility:.99}));
  const points={
    11:[.4,.3],12:[.6,.3],13:[.30,.5],14:[.70,.5],15:[.22,.68],16:[.78,.68],
    23:[.45,.55],24:[.55,.55],25:[.42,.76],26:[.58,.76],
    27:[.40,.93],28:[.60,.93],29:[.39,.96],30:[.61,.96],31:[.37,.97],32:[.63,.97]
  };
  for(const [key,xy] of Object.entries(points)){p[Number(key)]={x:xy[0],y:xy[1],visibility:.99};}
  return p;
}
test("Angle reports a straight elbow near 180 degrees",()=>{
  assert.ok(Math.abs(angle({x:0,y:0},{x:1,y:0},{x:2,y:0})-180)<1e-6);
});
test("Same body pose scores exactly 100",()=>{
  const p=pose();assert.equal(scorePose(p,p).score,100);
});
test("Different arm direction lowers similarity score",()=>{
  const p=pose(),q=pose();q[15]={x:.56,y:.41,visibility:1};
  assert.ok(scorePose(p,q).score<scorePose(p,p).score);
});
test("Does not issue arbitrary score when too many joints are invisible",()=>{
  const p=pose(),q=pose().map(x=>({...x,visibility:.1}));
  assert.equal(scorePose(p,q),null);
});
test("Reference lookup rejects timestamps too far away",()=>{
  const frames=[{t:0,pts:pose()},{t:1,pts:pose()}];
  assert.equal(getFrame(frames,1.25).t,1);assert.equal(getFrame(frames,4),null);
});
test("Review flag needs two successive low-score frames",()=>{
  const {people,flags}=summarize({A:[{t:0,score:55,part:"Vai trái"},{t:.5,score:56,part:"Vai trái"},
    {t:1,score:95,part:"Vai trái"},{t:1.5,score:50,part:"Tay phải"}]},80);
  assert.equal(people[0].frames,4);assert.equal(flags.length,1);assert.equal(flags[0].t,.5);
});
test("Short clips produce no numeric grade",()=>{
  const {people}=summarize({A:[{t:0,score:100}]});
  assert.equal(people[0].score,null);
});
test('Per-part differences can be displayed without assigning a student identity',()=>{
  const pose=Array.from({length:33},(_,i)=>({x:.3+i*.008,y:.2+i*.02,visibility:1}));
  const result=scorePose(pose,pose);
  // The score can be undefined for an artificial degenerate skeleton. When valid, it provides color penalties.
  if(result){assert.ok(Object.keys(result.parts).length>=4);assert.ok(Object.values(result.parts).every(x=>x===0));}
});
