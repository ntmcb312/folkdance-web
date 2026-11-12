/** Secondary hint only. A movement-based offset is NOT auto-applied because
 * automatically warping/aligning poses can conceal genuine late dancing.
 */
import {getFrame,scorePose} from './scoring.mjs';
import {referenceTime} from './audio-sync.mjs';

export function suggestMotionOffset(frames,references,{expectedCount=0,maxShiftSec=15,stepSec=.5}={}){
 if(!Array.isArray(frames)||!Array.isArray(references)||frames.length<8||references.length<8)return null;
 const candidates=[];
 for(let offset=-maxShiftSec;offset<=maxShiftSec+1e-7;offset+=stepSec){
  let total=0,n=0;
  for(let i=0;i<frames.length;i+=2){
   const f=frames[i],poses=f.poses||[];
   if(!poses.length||(expectedCount>0&&poses.length!==expectedCount)||f.trackingUncertain)continue;
   const ref=getFrame(references,referenceTime(f.t,{offsetSec:offset}));if(!ref?.pts)continue;
   for(const pose of poses){const score=scorePose(ref.pts,pose);if(score){total+=score.score;n++;}}
  }
  if(n>=8)candidates.push({offsetSec:Math.round(offset*10)/10,score:total/n,count:n});
 }
 if(!candidates.length)return null;
 candidates.sort((a,b)=>b.score-a.score);
 const best=candidates[0],other=candidates.find(x=>Math.abs(x.offsetSec-best.offsetSec)>=1)||{score:-1};
 return {offsetSec:best.offsetSec,quality:Math.round(best.score),
  confident:best.score>=78&&best.score-other.score>=5&&best.count>=12,
  details:'Chỉ là gợi ý từ tư thế; cần người dùng xác nhận vì căn chỉnh động tác có thể che mất lỗi chậm nhịp.'};
}
