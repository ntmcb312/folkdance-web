/**
 * Browser-only detect -> select/track people -> crop each person -> Pose 33.
 * EfficientDet-Lite0 is used here (NOT YOLO / ByteTrack). No server needed.
 * All poses are RAW measurements. Tracker does not fabricate missing people.
 */
import {PersonTracks,personBoxes,expandedCrop,toSourceLandmarks,intersectionOverUnion} from './person-tracker.mjs';

export const DETECTOR_MODEL='https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float32/1/efficientdet_lite0.tflite';
const TASKS='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/+esm';
const WASM='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';

const CHECK_CORE=[11,12,13,14,15,16,23,24,25,26,27,28];
const CHECK_LEGS=[25,26,27,28,29,30,31,32];
export function poseEvidence(pose){
 if(!Array.isArray(pose)||pose.length!==33)return {coreReliable:0,legReliable:0,score:-1};
 const isGood=(idx,threshold)=>{
  const p=pose[idx];return !!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&
   !p.estimated&&Number.isFinite(p.visibility)&&p.visibility>=threshold;
 };
 const core=CHECK_CORE.filter(i=>isGood(i,.40)).length;
 const legs=CHECK_LEGS.filter(i=>isGood(i,.45)).length;
 const confidence=CHECK_CORE.concat(CHECK_LEGS).reduce((v,i)=>v+Math.max(0,Math.min(1,Number(pose[i]?.visibility)||0)),0)/20;
 return {coreReliable:core,legReliable:legs,score:core*1.7+legs*2.1+confidence*3};
}
function cropDiff(a,b){return Math.abs(a.x-b.x)+Math.abs(a.y-b.y)+Math.abs(a.w-b.w)+Math.abs(a.h-b.h);}
function bodyCenter(pose){
 if(!Array.isArray(pose))return null;
 const points=[11,12,23,24].map(i=>pose[i]).filter(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&(p.visibility??0)>=.25);
 return points.length<2?null:{x:points.reduce((n,p)=>n+p.x,0)/points.length,
  y:points.reduce((n,p)=>n+p.y,0)/points.length};
}
function plausibleRefinement(base,candidate){
 const a=bodyCenter(base),b=bodyCenter(candidate);
 return !a||!b||Math.hypot(a.x-b.x,a.y-b.y)<=.20;
}

export class BrowserPersonPose{
 constructor({modelURL,expected=2,minScore=.27,detectorFactory=null,poseFactory=null}={}){
  this.modelURL=modelURL;this.expected=expected;this.minScore=minScore;
  this.detectorFactory=detectorFactory;this.poseFactory=poseFactory;
  this.personTracks=new PersonTracks({expected});
  this.canvas=typeof document!=='undefined'?document.createElement('canvas'):null;
  this.detector=null;this.pose=null;this.lastRefine=new Map();
 }
 async init(){
  if(this.detector&&this.pose)return this;
  let detector=this.detector,pose=this.pose;
  try{
   if(this.detectorFactory){detector=await this.detectorFactory();}
   if(this.poseFactory){pose=await this.poseFactory();}
   if(!detector||!pose){
    const {FilesetResolver,ObjectDetector,PoseLandmarker}=await import(TASKS);
    const wasm=await FilesetResolver.forVisionTasks(WASM);
    if(!detector)detector=await ObjectDetector.createFromOptions(wasm,{
     baseOptions:{modelAssetPath:DETECTOR_MODEL,delegate:'CPU'},runningMode:'IMAGE',
     categoryAllowlist:['person'],maxResults:12,scoreThreshold:this.minScore
    });
    if(!pose)pose=await PoseLandmarker.createFromOptions(wasm,{
     baseOptions:{modelAssetPath:this.modelURL,delegate:'CPU'},runningMode:'IMAGE',numPoses:1,
     minPoseDetectionConfidence:.40,minPosePresenceConfidence:.40
    });
   }
   this.detector=detector;this.pose=pose;
   return this;
  }catch(e){try{detector?.close?.();}catch{}try{pose?.close?.();}catch{}throw e;}
 }
 reset(){this.personTracks.reset();this.lastRefine.clear();}
 _readCrop(video,w,h,roi,maxSide){
   const canvas=this.canvas;if(!canvas)throw Error('Cần trình duyệt có Canvas 2D.');
   const cw=roi.w*w,ch=roi.h*h;
   const factor=Math.min(1,maxSide/Math.max(cw,ch));
   canvas.width=Math.max(128,Math.round(cw*factor));
   canvas.height=Math.max(128,Math.round(ch*factor));
   const ctx=canvas.getContext('2d',{willReadFrequently:true});
   if(!ctx)throw Error('Không khởi tạo được Canvas để cắt vùng người.');
   ctx.clearRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(video,roi.x*w,roi.y*h,roi.w*w,roi.h*h,0,0,canvas.width,canvas.height);
   return toSourceLandmarks(this.pose.detect(canvas)?.landmarks?.[0],roi);
 }
 /** @returns {{poses:Array,trackIds:number[], rawDetectedCount:number,...}} */
 frame(video,t,expectedCount=this.expected,{preferIds=null}={}){
  if(!this.detector||!this.pose)throw Error('Cần tải bộ phát hiện người trước.');
  const w=video.videoWidth||video.width,h=video.videoHeight||video.height;
  if(!w||!h)throw Error('Video chưa có kích thước hợp lệ.');
  const detections=this.detector.detect(video)?.detections||[];
  const boxes=personBoxes(detections,w,h,{minScore:this.minScore});
  const matched=this.personTracks.update(boxes,t,expectedCount,{preferIds});
  const poses=[],trackIds=[],trackBoxes=[],trackConfidence=[];
  let retriedCrops=0,improvedCrops=0;
  for(const track of matched.selected){
   const roi=expandedCrop(track.box);
   if(roi.w<.05||roi.h<.10)continue;
   let measured=this._readCrop(video,w,h,roi,576);
   let quality=poseEvidence(measured);
   // Retry only weak arms/legs, occasionally, with more of the surrounding body.
   // Higher visibility must come from a NEW model inference, never from editing the score.
   const needsRetry=quality.coreReliable<7||quality.legReliable<4;
   const last=this.lastRefine.get(track.id)??-Infinity;
   const nextRoi=expandedCrop(track.box,{marginX:.28,marginY:.31});
   if(needsRetry && t-last>=.75 && cropDiff(roi,nextRoi)>.025){
    this.lastRefine.set(track.id,t);retriedCrops++;
    const candidate=this._readCrop(video,w,h,nextRoi,704);
    const nextQuality=poseEvidence(candidate);
    // Require actual improvement in measured confidence without losing torso structure.
    if(nextQuality.coreReliable>=4 && nextQuality.score>quality.score+1.0 &&
       nextQuality.coreReliable>=Math.min(4,quality.coreReliable) && plausibleRefinement(measured,candidate)){
     measured=candidate;quality=nextQuality;improvedCrops++;
    }
   }
   if(!measured||quality.coreReliable<4)continue;
   poses.push(measured);trackIds.push(track.id);trackBoxes.push(track.box);
   trackConfidence.push({id:track.id,detection:track.score,coreReliable:quality.coreReliable,
     legReliable:quality.legReliable,uncertain:track.uncertain});
  }
  // Bộ phát hiện đôi khi bỏ sót người đứng xa/nhỏ. Nếu còn thiếu người, thử đo khung xương ở vị trí dự đoán
  // của người vừa mất dấu. Chỉ nhận khi mô hình đo được rõ (≥ 7/12 khớp chính) và tâm thân người nằm trong hộp:
  // đây là số đo thật, không bịa thêm người hay khớp.
  let recoveredPeople=0;
  if(poses.length<expectedCount){
   const used=trackBoxes.slice();
   const candidates=this.personTracks.missing(t).sort((a,b)=>b.hits-a.hits);
   for(const tr of candidates){
    if(poses.length>=expectedCount)break;
    const dt=Math.max(0,t-tr.lastT),w0=tr.box.w;
    const box={...tr.box,x:Math.min(1-w0,Math.max(0,tr.box.x+tr.vx*dt))};
    if(used.some(b=>intersectionOverUnion(b,box)>.3))continue;
    const roi=expandedCrop(box,{marginX:.24,marginY:.2});
    if(roi.w<.05||roi.h<.10)continue;
    const measured=this._readCrop(video,w,h,roi,640),q=poseEvidence(measured),c=bodyCenter(measured);
    if(!measured||q.coreReliable<7||!c||c.x<box.x||c.x>box.x+box.w)continue;
    this.personTracks.confirm(tr.id,box,t);
    poses.push(measured);trackIds.push(tr.id);trackBoxes.push(box);used.push(box);recoveredPeople++;
    trackConfidence.push({id:tr.id,detection:0,coreReliable:q.coreReliable,legReliable:q.legReliable,uncertain:false,recovered:true});
   }
  }
  return {poses,trackIds,trackBoxes,trackConfidence,recoveredPeople,
   rawDetectedCount:detections.filter(x=>(x.categories||[]).some(c=>c.categoryName==='person')).length,
   acceptedBoxes:boxes.length,selectedBoxes:matched.selected.length,
   discardedBoxes:matched.suppressedCount,ambiguousMatches:matched.ambiguous,
   missingTracked:matched.missingCount,retriedCrops,improvedCrops,
   trackingUncertain:matched.ambiguous>0||trackConfidence.some(x=>x.uncertain)};
 }
 close(){this.detector?.close?.();this.pose?.close?.();this.detector=null;this.pose=null;this.reset();}
}
