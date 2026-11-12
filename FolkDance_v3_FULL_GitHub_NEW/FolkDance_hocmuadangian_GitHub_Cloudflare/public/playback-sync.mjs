/**
 * Playback timeline math. Student video is always the master clock.
 * Paused/seeked playback still maps to the corresponding reference time.
 * Unverified alignment must never be presented as synchronized playback.
 */
import {referenceTime} from './audio-sync.mjs';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export function playbackTarget(studentSeconds,sync,referenceDuration,studentPlaying=false){
 if(!Number.isFinite(studentSeconds)||!Number.isFinite(referenceDuration)||referenceDuration<=0||
    !sync||!['auto','manual'].includes(sync.mode))
  return {verified:false,shouldPlay:false,target:0,inRange:false};
 const raw=referenceTime(studentSeconds,sync);
 const inRange=raw>=0&&raw<referenceDuration-.03;
 return {verified:true,target:clamp(raw,0,Math.max(0,referenceDuration-.03)),
  inRange,shouldPlay:!!studentPlaying&&inRange};
}
export function playbackAdjustment(current,target,{playing=false,force=false}={}){
 if(!Number.isFinite(current)||!Number.isFinite(target))return {seek:false,rate:1};
 const error=target-current;
 // Discontinuous jumps (start, manual seek, large buffering drift).
 if(force||Math.abs(error)>(playing?.28:.07))return {seek:true,to:target,rate:1};
 // Small rate compensation; avoid constant seeks on browsers with decoders that round timestamps.
 return {seek:false,rate:playing?clamp(1+error*.3,.94,1.06):1};
}
