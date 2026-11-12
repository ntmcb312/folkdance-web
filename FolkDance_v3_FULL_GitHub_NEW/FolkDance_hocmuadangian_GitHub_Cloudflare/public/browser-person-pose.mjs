/**
 * Browser-only detect -> select/track people -> crop each person -> Pose 33.
 * EfficientDet-Lite0 is used here (NOT YOLO / ByteTrack). No server needed.
 * All poses are RAW measurements. Tracker does not fabricate missing people.
 */
import {PersonTracks,personBoxes,expandedCrop,toSourceLandmarks} from './person-tracker.mjs';

export const DETECTOR_MODEL='https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float32/1/efficientdet_lite0.tflite';
const TASKS='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/+esm';
const WASM='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';

export class BrowserPersonPose{
 constructor({modelURL,expected=2,minScore=.27,detectorFactory=null,poseFactory=null}={}){
  this.modelURL=modelURL;this.expected=expected;this.minScore=minScore;
  this.detectorFactory=detectorFactory;this.poseFactory=poseFactory;
  this.personTracks=new PersonTracks({expected});
  this.canvas=typeof document!=='undefined'?document.createElement('canvas'):null;
  this.detector=null;this.pose=null;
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
 reset(){this.personTracks.reset();}
 /** @returns {{poses:Array,trackIds:number[], rawDetectedCount:number,...}} */
 frame(video,t,expectedCount=this.expected){
  if(!this.detector||!this.pose)throw Error('Cần tải bộ phát hiện người trước.');
  const w=video.videoWidth||video.width,h=video.videoHeight||video.height;
  if(!w||!h)throw Error('Video chưa có kích thước hợp lệ.');
  const detections=this.detector.detect(video)?.detections||[];
  const boxes=personBoxes(detections,w,h,{minScore:this.minScore});
  const matched=this.personTracks.update(boxes,t,expectedCount);
  const poses=[],trackIds=[],trackBoxes=[],trackConfidence=[];
  for(const track of matched.selected){
   const roi=expandedCrop(track.box);
   if(roi.w<.05||roi.h<.10)continue;
   const cw=Math.max(128,Math.round(roi.w*w));
   const ch=Math.max(128,Math.round(roi.h*h));
   const scale=Math.min(1,576/Math.max(cw,ch));
   const canvas=this.canvas;if(!canvas)throw Error('Cần trình duyệt có Canvas 2D.');
   canvas.width=Math.max(128,Math.round(cw*scale));
   canvas.height=Math.max(128,Math.round(ch*scale));
   const ctx=canvas.getContext('2d',{willReadFrequently:true});
   if(!ctx)throw Error('Không khởi tạo được Canvas để cắt vùng người.');
   ctx.clearRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(video,roi.x*w,roi.y*h,roi.w*w,roi.h*h,0,0,canvas.width,canvas.height);
   const landmarks=this.pose.detect(canvas)?.landmarks?.[0];
   const measured=toSourceLandmarks(landmarks,roi);
   if(!measured)continue;
   const reliable=[11,12,13,14,15,16,23,24,25,26,27,28]
     .reduce((n,i)=>n+(measured[i]?.visibility>=.40?1:0),0);
   if(reliable<4)continue;
   poses.push(measured);trackIds.push(track.id);trackBoxes.push(track.box);
   trackConfidence.push({id:track.id,detection:track.score,coreReliable:reliable,
     uncertain:track.uncertain});
  }
  return {poses,trackIds,trackBoxes,trackConfidence,
   rawDetectedCount:detections.filter(x=>(x.categories||[]).some(c=>c.categoryName==='person')).length,
   acceptedBoxes:boxes.length,selectedBoxes:matched.selected.length,
   discardedBoxes:matched.suppressedCount,ambiguousMatches:matched.ambiguous,
   missingTracked:matched.missingCount,
   trackingUncertain:matched.ambiguous>0||trackConfidence.some(x=>x.uncertain)};
 }
 close(){this.detector?.close?.();this.pose?.close?.();this.detector=null;this.pose=null;this.reset();}
}
