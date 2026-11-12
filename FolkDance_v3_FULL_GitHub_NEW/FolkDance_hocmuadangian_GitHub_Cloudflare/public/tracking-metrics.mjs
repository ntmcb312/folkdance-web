/**
 * Tracking = sampled time with measured body landmarks for the requested group.
 * This is NOT posture-scoring coverage, not a correctness probability, and not
 * proof of the correctness of track IDs. Gray low-confidence landmarks may count.
 * Missing people and display-only estimated skeletons must not count.
 */
const SKELETON_JOINTS=[11,12,13,14,15,16,23,24,25,26,27,28];
const ANCHORS=[11,12,23,24];
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
function measuredPoint(p){
 return p && Number.isFinite(p.x) && Number.isFinite(p.y) && !p.estimated &&
  (p.visibility===undefined || (Number.isFinite(p.visibility) && p.visibility>=.20));
}
export function hasTrackedSkeleton(pose){
 if(!Array.isArray(pose)||pose.length<33)return false;
 const count=SKELETON_JOINTS.reduce((n,i)=>n+(measuredPoint(pose[i])?1:0),0);
 const anchors=ANCHORS.reduce((n,i)=>n+(measuredPoint(pose[i])?1:0),0);
 // Require identifiable body structure, not simply a bounding box or old gray overlay.
 return count>=4 && anchors>=2;
}
export function isFrameTracked(frame,expectedCount=1){
 const expected=clamp(Math.trunc(Number(expectedCount)||1),1,4);
 const poses=Array.isArray(frame?.poses)?frame.poses:[];
 return poses.filter(hasTrackedSkeleton).length>=expected;
}
function median(values){
 const x=[...values].filter(v=>Number.isFinite(v)&&v>0).sort((a,b)=>a-b);
 if(!x.length)return 0;
 const mid=Math.floor(x.length/2);
 return x.length%2?x[mid]:(x[mid-1]+x[mid])/2;
}
/**
 * Integrate each frame over the following sample interval, bounded by the
 * normal sample step. Never extrapolate a pose through an unobserved long gap.
 * Percent denominator is the ACTUALLY ANALYSED interval, not an unanalysed
 * remainder of a source video.
 */
export function measureTrackingTime(frames,{expectedCount=1,analyzedDurationSec=null,sourceVideoDurationSec=null}={}){
 const ordered=(Array.isArray(frames)?frames:[])
  .filter(f=>Number.isFinite(f?.t)&&f.t>=0).sort((a,b)=>a.t-b.t);
 const gaps=[];
 for(let i=1;i<ordered.length;i++)if(ordered[i].t>ordered[i-1].t)gaps.push(ordered[i].t-ordered[i-1].t);
 const step=median(gaps)||.5;
 const inferredEnd=ordered.length?ordered.at(-1).t+step:0;
 const duration=Number.isFinite(analyzedDurationSec)&&analyzedDurationSec>0
  ? analyzedDurationSec : inferredEnd;
 const sourceDuration=Number.isFinite(sourceVideoDurationSec)&&sourceVideoDurationSec>0
  ?sourceVideoDurationSec:duration;
 let tracked=0,observed=0,trackedSamples=0;
 for(let i=0;i<ordered.length;i++){
  const t=ordered[i].t,next=i+1<ordered.length?ordered[i+1].t:null;
  const right=Math.min(duration,t+step,next===null?duration:next);
  const seconds=Math.max(0,right-Math.max(0,t));
  observed+=seconds;
  if(isFrameTracked(ordered[i],expectedCount)){tracked+=seconds;trackedSamples++;}
 }
 tracked=clamp(tracked,0,duration);
 return {
  trackingCoveragePct:duration>0?Math.round(tracked/duration*1000)/10:0,
  trackingDurationSec:Math.round(tracked*10)/10,
  analyzedDurationSec:Math.round(duration*10)/10,
  sourceVideoDurationSec:Math.round(sourceDuration*10)/10,
  trackingFrameCount:trackedSamples,
  observedDurationSec:Math.round(observed*10)/10,
  fullVideoAnalyzed:duration>0 && sourceDuration<=duration+Math.max(.1,step/2)
 };
}
