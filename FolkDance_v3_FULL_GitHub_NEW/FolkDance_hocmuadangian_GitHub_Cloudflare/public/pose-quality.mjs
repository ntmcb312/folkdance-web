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
/** Display-only two-sided interpolation across short unreliable joint spans.
 * Measured values / visibility and scoring source frames are never mutated.
 */
export function interpolateOccludedJoint(current,previous,next,ratio,maxDisplacement=.22){
 if(reliableJoint(current))return current;
 if(!reliableJoint(previous)||!reliableJoint(next))return current;
 const travel=Math.hypot(next.x-previous.x,next.y-previous.y);
 if(travel>maxDisplacement)return current;
 const k=Math.min(1,Math.max(0,ratio));
 return {...current,x:previous.x+(next.x-previous.x)*k,
  y:previous.y+(next.y-previous.y)*k,visibility:.25,estimated:true};
}
export function displayPoseForFrame(frames,frame,index,maxGap=1.15){
 const current=frame?.poses?.[index];if(!Array.isArray(current))return current;
 const pos=frames.indexOf(frame);if(pos<0)return current;
 const identity=frame.trackIds?.[index]??null;
 const center=centroid(current);
 function matchPastOrFuture(direction){
  for(let j=pos+direction;j>=0&&j<frames.length;j+=direction){
   const other=frames[j],dt=Math.abs(frame.t-other.t);
   if(dt>maxGap)break;
   if(dt<=0)continue;
   for(let k=0;k<(other.poses||[]).length;k++){
    if(identity!==null&&other.trackIds?.[k]!==identity)continue;
    const candidate=other.poses[k],c=centroid(candidate);
    if(!c)continue;
    if(identity===null && (!center||Math.hypot(center.x-c.x,center.y-c.y)>.20))continue;
    return {pose:candidate,dt,t:other.t};
   }
  }
  return null;
 }
 const prev=matchPastOrFuture(-1),next=matchPastOrFuture(1);
 const shown=prev?smoothDisplayPose(current,prev.pose):current;
 return shown.map((point,j)=>{
  if(reliableJoint(point))return point;
  if(prev&&next&&next.t>prev.t && next.t-prev.t<=1.8){
   const interpolated=interpolateOccludedJoint(point,prev.pose[j],next.pose[j],
    (frame.t-prev.t)/(next.t-prev.t));
   if(interpolated?.estimated)return interpolated;
  }
  // Very short last-known position fallback for display; never a scoring input.
  if(prev&&prev.dt<=.55&&reliableJoint(prev.pose[j]))
   return {...prev.pose[j],visibility:.25,estimated:true};
  return point;
 });
}
