// Heuristic posture similarity. Not a validated grading system.
export const ANGLES = [
  {name: "Khuỷu tay trái", joint: [11, 13, 15]},
  {name: "Khuỷu tay phải", joint: [12, 14, 16]},
  {name: "Vai trái", joint: [23, 11, 13]},
  {name: "Vai phải", joint: [24, 12, 14]},
  {name: "Gối trái", joint: [23, 25, 27]},
  {name: "Gối phải", joint: [24, 26, 28]},
  {name: "Hông trái", joint: [11, 23, 25]},
  {name: "Hông phải", joint: [12, 24, 26]},
];

const LIMBS = [
  {name:"Bàn tay trái", idx:15},{name:"Bàn tay phải",idx:16},
  {name:"Bàn chân trái",idx:27},{name:"Bàn chân phải",idx:28}
];

const visible = (point) => point && Number.isFinite(point.x) && Number.isFinite(point.y)
  && (point.visibility === undefined || point.visibility >= 0.45);

export function angle(a, b, c) {
  if (![a,b,c].every(visible)) return null;
  const u=[a.x-b.x,a.y-b.y], v=[c.x-b.x,c.y-b.y];
  const d=Math.hypot(...u)*Math.hypot(...v);
  if (d<1e-6) return null;
  return Math.acos(Math.max(-1,Math.min(1,(u[0]*v[0]+u[1]*v[1])/d)))*180/Math.PI;
}

export function scorePose(sample, student) {
  if (!Array.isArray(sample) || !Array.isArray(student) || sample.length<33 || student.length<33) return null;
  const errors=[];
  for(const feature of ANGLES){
    const first=angle(...feature.joint.map(i=>sample[i]));
    const second=angle(...feature.joint.map(i=>student[i]));
    if(first===null || second===null) continue;
    errors.push({part:feature.name, penalty:Math.min(100,Math.abs(first-second)*0.9), weight:1});
  }
  // Compare relative wrist / ankle positions so mirrored arm directions are not mistaken for identical poses.
  function normXY(pose, index) {
    if (![pose[index],pose[11],pose[12],pose[23],pose[24]].every(visible)) return null;
    const hip={x:(pose[23].x+pose[24].x)/2,y:(pose[23].y+pose[24].y)/2};
    const sh={x:(pose[11].x+pose[12].x)/2,y:(pose[11].y+pose[12].y)/2};
    const scale=Math.hypot(hip.x-sh.x,hip.y-sh.y);
    if(scale<0.05) return null;
    return {x:(pose[index].x-hip.x)/scale,y:(pose[index].y-hip.y)/scale};
  }
  for(const item of LIMBS){
    const a=normXY(sample,item.idx), b=normXY(student,item.idx);
    if(!a||!b)continue;
    errors.push({part:item.name, penalty:Math.min(100,Math.hypot(a.x-b.x,a.y-b.y)*50),weight:0.5});
  }
  if(errors.length<4) return null;
  const penalty=errors.reduce((sum,e)=>sum+e.penalty*e.weight,0)/errors.reduce((sum,e)=>sum+e.weight,0);
  const worst=[...errors].sort((a,b)=>b.penalty-a.penalty)[0];
  return {score:Math.max(0,Math.min(100,Math.round(100-penalty))),part:worst.part,checked:errors.length, parts:Object.fromEntries(errors.map(e=>[e.part,Math.round(e.penalty)]))};
}

export function getFrame(referenceFrames,timeSec) {
  if(!referenceFrames.length)return null;
  let best=null,delta=Infinity;
  for(const frame of referenceFrames){
    const d=Math.abs(frame.t-timeSec);
    if(d<delta){delta=d;best=frame;}
  }
  return delta<=0.85?best:null;
}

export function summarize(trackRecords,threshold=70){
  const people=[];
  const flags=[];
  for(const [key,records] of Object.entries(trackRecords)){
    const valid=records.filter(r=>Number.isFinite(r.score));
    const score=valid.length>=4?Math.round(valid.reduce((n,r)=>n+r.score,0)/valid.length):null;
    people.push({id:key,score,frames:valid.length,comment:!valid.length?"Không nhận diện đủ tư thế":valid.length<4?"Chưa đủ khung hình để kết luận":score>=threshold?"Tương đồng ở mức tham khảo":"Nên xem lại các động tác"});
    let streak=0;
    for(const r of valid){
      if(r.score<threshold)streak++; else streak=0;
      if(streak===2){flags.push({id:key,t:Number(r.t.toFixed(1)),part:r.part,score:r.score});}
    }
  }
  return {people,flags:flags.sort((a,b)=>a.t-b.t)};
}
