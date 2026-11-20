/**
 * Vũ điệu di sản — browser person association (NOT face recognition / ByteTrack).
 * Deterministic, testable math only. Tracks are ephemeral technical identifiers.
 * No missing person or joint is invented for scoring.
 */
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const center=b=>({x:b.x+b.w/2,y:b.y+b.h/2});
export function intersectionOverUnion(a,b){
 const l=Math.max(a.x,b.x),r=Math.min(a.x+a.w,b.x+b.w);
 const t=Math.max(a.y,b.y),bt=Math.min(a.y+a.h,b.y+b.h);
 const area=Math.max(0,r-l)*Math.max(0,bt-t);
 return area/Math.max(1e-9,a.w*a.h+b.w*b.h-area);
}
/** Normalize bounding boxes to 0..1 of the original source image. */
export function personBoxes(detections,width,height,{minScore=.27,minHeight=.15,minBottom=.46}={}){
 if(!Number.isFinite(width)||width<=0||!Number.isFinite(height)||height<=0)return [];
 const results=[];
 for(const item of detections||[]){
  const cat=(item.categories||[]).find(c=>c.categoryName==='person'||c.categoryName==='Person');
  if(!cat||!Number.isFinite(cat.score)||cat.score<minScore)continue;
  const r=item.boundingBox||item.bbox;
  if(!r)continue;
  const raw={x:r.originX??r.x,y:r.originY??r.y,w:r.width??r.w,h:r.height??r.h};
  if(Object.values(raw).some(v=>!Number.isFinite(v)))continue;
  const x=clamp(raw.x/width,0,1),y=clamp(raw.y/height,0,1);
  const w=clamp((raw.x+raw.w)/width,0,1)-x;
  const h=clamp((raw.y+raw.h)/height,0,1)-y;
  if(w<=0||h<minHeight||y+h<minBottom)continue;
  results.push({x,y,w,h,score:cat.score});
 }
 // Non-maximum suppression: suppress multiple boxes describing the same person.
 results.sort((a,b)=>b.score-a.score);
 const kept=[];
 for(const b of results){if(kept.every(k=>intersectionOverUnion(k,b)<.62))kept.push(b);}
 return kept.slice(0,12);
}
/**
 * Match detections by spatial continuity.  No biometric identity or faces.
 * A track ID is provisional and never a student's identity.
 */
export class PersonTracks{
 constructor({expected=2,ttl=1.2,maxTracks=12,reidSec=4}={}){
  this.expected=clamp(expected,1,4);this.ttl=ttl;this.maxTracks=maxTracks;this.reidSec=reidSec;
  this.tracks=[];this.lost=[];this.nextId=1;this.lastTime=null;this.step=0;this.revived=0;
 }
 reset(){this.tracks=[];this.lost=[];this.nextId=1;this.lastTime=null;this.step=0;this.revived=0;}
 /** Thời gian giữ một người đã mất dấu: dài hơn khi lấy mẫu thưa (vd. 1 khung/giây với video dài). */
 currentTtl(){return Math.max(this.ttl,this.step*2.5);}
 /** Người vừa mất dấu (chưa quá hạn) — để thử đo lại khi bộ phát hiện bỏ sót. */
 missing(t){return this.tracks.filter(tr=>tr.lastT<t&&t-tr.lastT<=this.currentTtl()&&tr.hits>=2);}
 /** Xác nhận lại một người đã được ĐO trực tiếp (khung xương rõ) ở vị trí dự đoán. */
 confirm(id,box,t){const tr=this.tracks.find(x=>x.id===id);if(!tr)return false;tr.box=box;tr.lastT=t;tr.hits++;tr.active=true;return true;}
 /** Người mới xuất hiện đúng chỗ một người vừa mất dấu (≤ 4 giây): coi là cùng người, giữ mã cũ. */
 _revive(box,t){
  let best=null,bestDist=Infinity;const c=center(box);
  for(const l of this.lost){
   const dt=t-l.lastT;if(dt>this.reidSec)continue;
   const o=center(l.box),dist=Math.hypot(o.x-c.x,o.y-c.y);
   const scaleErr=Math.abs(Math.log(Math.max(.0001,box.h)/Math.max(.0001,l.box.h)));
   if(dist<Math.min(.16,.10+.02*dt)&&scaleErr<.45&&dist<bestDist){best=l;bestDist=dist;}
  }
  if(!best)return null;
  this.lost=this.lost.filter(l=>l!==best);this.revived++;
  return {...best,box,score:box.score,lastT:t,hits:Math.max(2,best.hits)+1,vx:0,vy:0,active:true};
 }
 update(boxes,t,expected=this.expected,{preferIds=null}={}){
  if(!Number.isFinite(t))throw Error('Tracking cần mốc thời gian hợp lệ.');
  if(this.lastTime!==null && t<this.lastTime-.01)this.reset();
  if(this.lastTime!==null&&t>this.lastTime)this.step=this.step?this.step*.7+(t-this.lastTime)*.3:t-this.lastTime;
  this.lastTime=t;
  const ttl=this.currentTtl();
  this.expected=clamp(expected,1,4);
  const detections=[...boxes].sort((a,b)=>b.score-a.score).slice(0,this.maxTracks);
  const pairs=[];
  for(let i=0;i<this.tracks.length;i++){
   const track=this.tracks[i],dt=Math.max(0,t-track.lastT);
   if(dt>ttl)continue;
   const old=center(track.box);
   for(let j=0;j<detections.length;j++){
    const d=detections[j],p=center(d),iou=intersectionOverUnion(track.box,d);
    const predicted={x:old.x+track.vx*dt,y:old.y+track.vy*dt};
    const dist=Math.hypot(predicted.x-p.x,predicted.y-p.y);
    const scaleErr=Math.abs(Math.log(Math.max(.0001,d.h)/Math.max(.0001,track.box.h)));
    if(dist>.28+dt*.12 || scaleErr>1.05)continue;
    const cost=dist*1.9 + (1-iou)*.16 + scaleErr*.13;
    pairs.push({i,j,cost});
   }
  }
  pairs.sort((a,b)=>a.cost-b.cost);
  const busyTracks=new Set(),busyDet=new Set();
  let ambiguous=0;
  for(const pair of pairs){
   if(pair.cost>.71||busyTracks.has(pair.i)||busyDet.has(pair.j))continue;
   const tr=this.tracks[pair.i],box=detections[pair.j];
   const previous=center(tr.box),next=center(box),dt=Math.max(.03,t-tr.lastT);
   const dx=next.x-previous.x,dy=next.y-previous.y;
   tr.vx=clamp(tr.vx*.5+dx/dt*.5,-1,1);tr.vy=clamp(tr.vy*.5+dy/dt*.5,-1,1);
   tr.motion=Math.max(0,tr.motion*.7+Math.hypot(dx,dy)*.3);
   tr.box=box;tr.lastT=t;tr.hits++;tr.active=true;tr.score=box.score;
   busyTracks.add(pair.i);busyDet.add(pair.j);
   if(pairs.some(other=>other.i===pair.i&&other.j!==pair.j&&Math.abs(other.cost-pair.cost)<.065))ambiguous++;
  }
  for(let j=0;j<detections.length;j++)if(!busyDet.has(j)){
   const box=detections[j];
   const revived=this._revive(box,t);
   this.tracks.push(revived||{id:this.nextId++,box,score:box.score,hits:1,lastT:t,
    vx:0,vy:0,motion:0,active:true});
  }
  // Keep recently lost tracks only for matching; do NOT output missing poses as evidence.
  for(const tr of this.tracks)if(t-tr.lastT>ttl&&tr.hits>=2)this.lost.push(tr);
  this.lost=this.lost.filter(l=>t-l.lastT<=this.reidSec).slice(-this.maxTracks);
  this.tracks=this.tracks.filter(tr=>t-tr.lastT<=ttl).slice(-this.maxTracks);
  const active=this.tracks.filter(tr=>tr.lastT===t);
  const priority=tr=>{
   const b=tr.box,feet=b.y+b.h;
   const floor=clamp((feet-.54)/.40,0,1);
   const visibleSize=clamp(b.h/.72,0,1);
   const sustained=clamp(tr.hits/4,0,1);
   const activeMotion=clamp(tr.motion/.055,0,1);
   // Stage foreground/continuity signals, not face detection.
   // Ưu tiên giữ những người đang được theo dõi (luyện tập camera) để không nhảy sang người mới bước vào khung.
   const keep=preferIds&&preferIds.has?.(tr.id)?.6:0;
   return floor*.35+visibleSize*.24+sustained*.17+activeMotion*.12+tr.score*.12+keep;
  };
  const ordered=active.sort((a,b)=>priority(b)-priority(a));
  const picked=ordered.slice(0,this.expected).sort((a,b)=>a.id-b.id);
  return {
   selected:picked.map(tr=>({id:tr.id,box:tr.box,score:tr.score,hits:tr.hits,
     quality:priority(tr),uncertain:tr.hits<2})),
   rawCount:boxes.length,filteredCount:ordered.length,
   suppressedCount:Math.max(0,ordered.length-picked.length),
   ambiguous,missingCount:Math.max(0,this.expected-picked.length)
  };
 }
}
/** Leave margins to include hands and feet in a person ROI. */
export function expandedCrop(box,{marginX=.18,marginY=.16}={}){
 const x=clamp(box.x-box.w*marginX,0,1),y=clamp(box.y-box.h*marginY,0,1);
 const right=clamp(box.x+box.w*(1+marginX),0,1),bottom=clamp(box.y+box.h*(1+marginY),0,1);
 return {x,y,w:right-x,h:bottom-y};
}
/** Transform cropped-image landmarks back to video coordinates; keep raw visibility. */
export function toSourceLandmarks(cropPose,crop){
 if(!Array.isArray(cropPose)||cropPose.length!==33)return null;
 return cropPose.map(p=>({x:crop.x+p.x*crop.w,y:crop.y+p.y*crop.h,
   z:Number.isFinite(p.z)?p.z:0,visibility:Number.isFinite(p.visibility)?p.visibility:0,
   ...(p.estimated?{estimated:true}:{})}));
}
/** Render-only blend; do not feed smoothed landmarks back into scoring. */
export function smoothDisplayPose(raw,previous,alpha=.58){
 if(!Array.isArray(raw)||raw.length!==33)return raw;
 if(!Array.isArray(previous)||previous.length!==33)return raw;
 return raw.map((p,i)=>{
  const q=previous[i];if(!p||!q||p.visibility<.40||q.visibility<.40)return p;
  const d=Math.hypot(p.x-q.x,p.y-q.y);
  const k=d>.10?1:Math.min(1,alpha+d*1.6);
  return {...p,x:p.x*k+q.x*(1-k),y:p.y*k+q.y*(1-k),displayOnly:true};
 });
}
