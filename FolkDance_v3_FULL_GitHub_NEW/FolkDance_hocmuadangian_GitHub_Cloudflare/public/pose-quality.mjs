import {smoothDisplayPose} from './person-tracker.mjs';
/**
 * Rendering-only temporal aid for partially occluded joints.
 * The output must NEVER be fed back to scoring or stored as measured landmarks.
 * No stable identity tracking is performed.
 */
export const CORE_JOINTS=[11,12,13,14,15,16,23,24,25,26,27,28];
export const LEG_JOINTS=[25,26,27,28];
export function reliableJoint(p,threshold=.45){
 return !!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&!p.estimated&&(p.visibility===undefined||p.visibility>=threshold);
}
export function countReliable(pose,joints=CORE_JOINTS){
 if(!Array.isArray(pose))return 0;
 return joints.reduce((n,i)=>n+(reliableJoint(pose[i])?1:0),0);
}
export function centroid(pose){
 if(!Array.isArray(pose))return null;
 const arr=[11,12,23,24].map(i=>pose[i]).filter(p=>reliableJoint(p,.25));
 if(arr.length<2)return null;
 return {x:arr.reduce((s,p)=>s+p.x,0)/arr.length,y:arr.reduce((s,p)=>s+p.y,0)/arr.length};
}
export function fillShortOcclusion(current,previous,delta,maxGap=1.15){
 if(!Array.isArray(current))return current;
 if(!Array.isArray(previous)||delta<=0||delta>maxGap)return current;
 return current.map((p,i)=>{
  if(reliableJoint(p))return p;
  const old=previous[i];
  if(!reliableJoint(old))return p;
  // Chỉ dùng dấu vết cũ trong thời gian ngắn, nét XÁM đứt, không dùng để chấm điểm.
  return {...old,visibility:.25,estimated:true};
 });
}
export function displayPoseForFrame(frames,frame,index,maxGap=1.15){
 const current=frame?.poses?.[index];if(!Array.isArray(current))return current;
 const pos=frames.indexOf(frame);if(pos<1)return current;
 const center=centroid(current);if(!center)return current;
 const identity=frame.trackIds?.[index]??null;
 let best=null,bestDist=.22,delta=Infinity;
 for(let j=pos-1;j>=0;j--){
  const prior=frames[j],dt=frame.t-prior.t;
  if(dt>maxGap)break;
  if(dt<=0)continue;
  for(let k=0;k<(prior.poses||[]).length;k++){
   if(identity!==null && prior.trackIds?.[k]!==identity)continue;
   const candidate=prior.poses[k];const c=centroid(candidate);if(!c)continue;
   const dist=Math.hypot(center.x-c.x,center.y-c.y);
   if(dist<bestDist){bestDist=dist;best=candidate;delta=dt;}
  }
 }
 return best?fillShortOcclusion(smoothDisplayPose(current,best),best,delta,maxGap):current;
}
