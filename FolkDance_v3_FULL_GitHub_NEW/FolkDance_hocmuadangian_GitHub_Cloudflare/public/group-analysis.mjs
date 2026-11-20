/**
 * FolkDance group session analysis: set-based observations, NO persistent identity tracking.
 * This is a quality-gated exploratory pose similarity estimator, not a validated dance grade.
 * It must NEVER assign a durable identity to a detected person.
 */
import {getFrame, scorePose} from './scoring.mjs';
import {referenceTime} from './audio-sync.mjs';
import {countReliable, LEG_JOINTS, CORE_JOINTS} from './pose-quality.mjs';
import {measureTrackingTime} from './tracking-metrics.mjs';
import {alignSequences,timingScore} from './dtw-align.mjs';

const MAIN_JOINTS = [11,12,13,14,15,16,23,24,25,26,27,28];
const isVisible = (point) => point && Number.isFinite(point.x) && Number.isFinite(point.y)
  && (point.visibility === undefined || point.visibility >= 0.45);
const clamp = (n,a,b)=>Math.max(a,Math.min(b,n));
const round = n=>Math.round(n);

export function visibilityRatio(pose) {
  if (!Array.isArray(pose) || pose.length < 33) return 0;
  return MAIN_JOINTS.reduce((n,i)=>n+(isVisible(pose[i])?1:0),0)/MAIN_JOINTS.length;
}
export function poseCenter(pose) {
  if (!Array.isArray(pose)) return null;
  const pts=[11,12,23,24].filter(i=>isVisible(pose[i])).map(i=>pose[i]);
  if(pts.length<2) return null;
  return {x:pts.reduce((n,p)=>n+p.x,0)/pts.length,y:pts.reduce((n,p)=>n+p.y,0)/pts.length};
}
function tooClose(poses,threshold=0.10) {
  const centers=poses.map(poseCenter).filter(Boolean);
  for(let i=0;i<centers.length;i++) for(let j=i+1;j<centers.length;j++){
    if(Math.hypot(centers[i].x-centers[j].x,centers[i].y-centers[j].y)<threshold) return true;
  }
  return false;
}
export function inferCount(frames) {
  // Upper-quartile of *detected*, not actual, headcounts. Ask for manual input where possible.
  const counts=frames.map(f=>Array.isArray(f.poses)?f.poses.length:0).filter(n=>n>0).sort((a,b)=>a-b);
  if(!counts.length) return 0;
  return clamp(counts[Math.floor((counts.length-1)*.75)],1,4);
}
function timeString(value){return (Math.round(value*10)/10).toFixed(1);}
function mergeEvents(frameEvents, step) {
  const out=[];
  const maxGap=Math.max(step*1.6,.7);
  for(const entry of frameEvents){
    const last=out.at(-1);
    if(last && last.code===entry.code && last.label===entry.label && entry.t-last.end<=maxGap){
      last.end=entry.t;
      last.frames++;
      continue;
    }
    out.push({code:entry.code,label:entry.label,start:entry.t,end:entry.t,frames:1});
  }
  return out.map(e=>({...e,time:`${timeString(e.start)}${e.end>e.start?`–${timeString(e.end)}`:''} giây`}));
}

/**
 * Compare a full reference group against a full student group at one aligned moment.
 * Optimal one-to-one pairing (at most 4 people) avoids comparing every dancer
 * against the *first* reference dancer. This is temporal pose matching, NOT an
 * identity claim. Legacy single-person reference remains supported.
 */
export function matchGroupPoses(samplePoses,studentPoses){
 const refs=(samplePoses||[]).filter(p=>Array.isArray(p)&&p.length>=33);
 const students=studentPoses||[];
 if(!refs.length||!students.length)return [];
 if(refs.length===1)return students.map(p=>{const r=scorePose(refs[0],p);return r?{...r,referenceIndex:0}:null;});
 if(refs.length<students.length)return students.map(()=>null);
 const matrix=students.map(p=>refs.map(ref=>scorePose(ref,p)));
 let best=null,highest=-Infinity;
 function search(index,used,chosen,score){
  if(index===students.length){if(score>highest){highest=score;best=[...chosen];}return;}
  for(let j=0;j<refs.length;j++){
   if(used.has(j)||!matrix[index][j])continue;
   // Similarity is dominant. A tiny center proximity preference breaks ties.
   const a=poseCenter(students[index]),b=poseCenter(refs[j]);
   const distance=a&&b?Math.hypot(a.x-b.x,a.y-b.y):1;
   used.add(j);chosen.push({...matrix[index][j],referenceIndex:j});
   search(index+1,used,chosen,score+matrix[index][j].score+Math.max(0,1-distance)*.25);
   chosen.pop();used.delete(j);
  }
 }
 search(0,new Set(),[],0);
 return best||students.map(()=>null);
}

/** @returns Whole-group report, never member IDs */
export function analyseGroup(frames,referenceFrames,options={}){
  if(!Array.isArray(frames)||!Array.isArray(referenceFrames)) throw Error('Cần video nhóm và mẫu hợp lệ.');
  const ordered=[...frames].filter(f=>Number.isFinite(f.t)).sort((a,b)=>a.t-b.t);
  const threshold=clamp(Number(options.threshold)||70,55,95);
  const requested=Number(options.expectedCount)||0;
  const autoCount=inferCount(ordered);
  const expectedCount=requested?clamp(Math.trunc(requested),1,4):autoCount;
  const sampleStep=ordered.length>1?(ordered.at(-1).t-ordered[0].t)/(ordered.length-1):1;
  const observations=[],eventFrames=[];
  let missing=0,unclear=0,close=0,scoreCount=0,lowStreak=0,overLimit=0;
  let maxDetected=0,previousDetected=null,changed=0,referenceMissed=0,correctCountFrames=0,fullLegFrames=0,partialLowerFrames=0,partialScoringFrames=0,uncertainTrackFrames=0;
  const scores=[],synchronyScores=[],stabilityDeltas=[];let previousValidScore=null;
  // So khớp chuỗi bằng DTW (tuỳ chọn): mỗi khung học sinh được ghép với khung mẫu giống nhất trong ±2 giây
  // quanh mốc nhạc, giữ đúng thứ tự động tác. Độ lệch thời gian được đo và báo riêng (độ khớp nhịp).
  const useDtw=options.alignment==='dtw';
  const refList=(Array.isArray(referenceFrames)?referenceFrames:[]).filter(f=>Number.isFinite(f?.t)).sort((a,b)=>a.t-b.t);
  const refPosesOf=r=>r?.poses?.length?r.poses:(r?.pts?[r.pts]:[]);
  let aligned=null;
  if(useDtw&&refList.length&&expectedCount>0){
    aligned=alignSequences(ordered.map(f=>referenceTime(f.t,options.sync)),refList.map(f=>f.t),(i,j)=>{
      const f=ordered[i],raw=Array.isArray(f.poses)?f.poses:[];
      if(raw.length!==expectedCount||f.trackingUncertain===true)return null;
      const r=matchGroupPoses(refPosesOf(refList[j]),raw.slice(0,4)).filter(Boolean);
      return r.length===expectedCount?r.reduce((n,x)=>n+x.score,0)/r.length:null;
    },{bandSec:options.bandSec});
  }
  const strictScores=[],lags=[];let lagStreak=0,lagSign=0;
  // Lý do khung KHÔNG được chấm (mỗi khung một lý do, theo thứ tự ưu tiên) để giáo viên biết cần sửa gì.
  const excluded={count:0,uncertain:0,joints:0,reference:0};
  for(const [index,frame] of ordered.entries()){
    const t=frame.t, raw=Array.isArray(frame.poses)?frame.poses:[], poses=raw.slice(0,4);
    const detected=raw.length;
    if(detected>4)overLimit++;
    maxDetected=Math.max(maxDetected,detected);
    if(previousDetected!==null && detected!==previousDetected)changed++;
    previousDetected=detected;
    const strictRef=getFrame(referenceFrames,referenceTime(t,options.sync));
    const ref=aligned?(aligned.match[index]>=0?refList[aligned.match[index]]:null):strictRef;
    const lagNow=aligned?aligned.lag[index]:null;
    const closeNow=tooClose(poses);
    if(closeNow)close++;
    // Chấm dựa trên các đặc trưng khớp đo được; không bắt mọi điểm ở chân đều phải rõ.
    // Nếu chân bị váy/quần che, ghi nhận là đánh giá một phần, không tự cho điểm chân.
    const referencePoses=ref?.poses?.length?ref.poses:(ref?.pts?[ref.pts]:[]);
    const assessments=referencePoses.length?matchGroupPoses(referencePoses,poses):[];
    const usable=assessments.filter(Boolean);
    const countOk=expectedCount>0&&detected===expectedCount;
    if(countOk)correctCountFrames++;
    const trackingUncertain=frame.trackingUncertain===true;
    if(trackingUncertain)uncertainTrackFrames++;
    const frameGood=referencePoses.length>0&&countOk&&usable.length===expectedCount&&!trackingUncertain;
    const legsGood=poses.length===expectedCount&&poses.every(p=>countReliable(p,LEG_JOINTS)>=3)
      && referencePoses.length>0&&referencePoses.every(p=>countReliable(p,LEG_JOINTS)>=3);
    if(legsGood)fullLegFrames++;
    else if(poses.length>0)partialLowerFrames++;
    if(frameGood&&!legsGood)partialScoringFrames++;
    if(!frameGood){
      if(!referencePoses.length)excluded.reference++;else if(!countOk)excluded.count++;
      else if(trackingUncertain)excluded.uncertain++;else excluded.joints++;
    }
    let frameScore=null;
    if(frameGood){
      frameScore=round(usable.reduce((n,r)=>n+r.score,0)/usable.length);
      scores.push(frameScore);scoreCount++;
      const memberScores=usable.map(x=>x.score);
      synchronyScores.push(clamp(100-(Math.max(...memberScores)-Math.min(...memberScores))*1.5,0,100));
      if(previousValidScore!==null)stabilityDeltas.push(Math.abs(frameScore-previousValidScore));
      previousValidScore=frameScore;
      if(aligned){
        if(Number.isFinite(lagNow))lags.push(lagNow);
        // Độ chính xác nếu KHÔNG bù nhịp (so đúng mốc thời gian) — để giáo viên đối chiếu.
        const strict=(strictRef?matchGroupPoses(refPosesOf(strictRef),poses):[]).filter(Boolean);
        if(strict.length===expectedCount)strictScores.push(strict.reduce((n,r)=>n+r.score,0)/strict.length);
      }
    }
    // Cảnh báo lệch nhịp khi ≥ 2 khung liên tiếp lệch từ 0,75 giây cùng chiều.
    if(frameGood&&Number.isFinite(lagNow)&&Math.abs(lagNow)>=.75){
      const sign=Math.sign(lagNow);lagStreak=sign===lagSign?lagStreak+1:1;lagSign=sign;
      if(lagStreak>=2)eventFrames.push({t,code:'timing',label:sign>0?'Chậm nhịp so với mẫu':'Nhanh nhịp so với mẫu'});
    }else{lagStreak=0;lagSign=0;}
    if(!referencePoses.length){referenceMissed++;eventFrames.push({t,code:'reference',label:'Thiếu khung mẫu đối chiếu'});}
    else if(!countOk){
      missing++;
      eventFrames.push({t,code:'count',label:detected<expectedCount?'Phát hiện ít người hơn dự kiến':'Phát hiện nhiều người hơn dự kiến'});
    }else if(!frameGood){unclear++;eventFrames.push({t,code:'unclear',label:'Tư thế bị che hoặc thiếu điểm khớp'});}
    if(closeNow)eventFrames.push({t,code:'proximity',label:'Các khung xương gần nhau: nguy cơ nhầm thứ tự'});
    if(trackingUncertain)eventFrames.push({t,code:'uncertain-track',label:'Liên kết người chưa đủ tin cậy để chấm điểm'});
    if(frameScore!==null&&frameScore<threshold){lowStreak++;
      if(lowStreak>=2){
       const candidate=usable.flatMap(x=>Object.entries(x.parts||{})).sort((a,b)=>b[1]-a[1])[0];
       const part=candidate?.[1]>=28?candidate[0]:'toàn thân';
       eventFrames.push({t,code:'pose',label:`Động tác cần luyện lại: ${part}`});
      }
    }else lowStreak=0;
    observations.push({t,detected,usable:usable.length,frameScore,close:closeNow,used:frameGood,legsGood,
      lag:frameGood&&Number.isFinite(lagNow)?lagNow:null,refT:ref&&Number.isFinite(ref.t)?ref.t:null});
  }
  // Events can overlap; group by event category then by time before display.
  const events=[...new Set(eventFrames.map(e=>e.code))].flatMap(code=>mergeEvents(eventFrames.filter(e=>e.code===code),sampleStep))
    .sort((a,b)=>a.start-b.start||a.code.localeCompare(b.code)).slice(0,60);
  const trackingTime=measureTrackingTime(ordered,{
    expectedCount:expectedCount||1,
    analyzedDurationSec:options.analyzedDurationSec,
    sourceVideoDurationSec:options.sourceVideoDurationSec
  });
  const coverage=ordered.length?round(scoreCount/ordered.length*100):0;
  const detectionCoverage=ordered.length?round(correctCountFrames/ordered.length*100):0;
  const referenceCoverage=ordered.length?round((ordered.length-referenceMissed)/ordered.length*100):0;
  const lowerBodyCoverage=ordered.length?round(fullLegFrames/ordered.length*100):0;
  const accuracy=scoreCount>=4?round(scores.reduce((a,b)=>a+b,0)/scoreCount):null;
  // Stability is a *proxy*: consistency of pose-similarity over adjacent sampled observations.
  // Synchrony is a *proxy*: spread of similarity scores across visible members (not true musical timing).
  const stability=accuracy===null?null:round(clamp(100-(stabilityDeltas.length?
    stabilityDeltas.reduce((a,b)=>a+b,0)/stabilityDeltas.length*2:0),0,100));
  const synchrony=accuracy===null?null:round(synchronyScores.reduce((a,b)=>a+b,0)/synchronyScores.length);
  const hasVerifiedTime=options.sync?.mode!=='unverified';
  const timing=accuracy===null||!aligned?null:timingScore(lags);
  const meanLagSec=lags.length?Math.round(lags.reduce((a,b)=>a+b,0)/lags.length*100)/100:null;
  const meanAbsLagSec=lags.length?Math.round(lags.reduce((a,b)=>a+Math.abs(b),0)/lags.length*100)/100:null;
  const strictAccuracy=strictScores.length>=4?round(strictScores.reduce((a,b)=>a+b,0)/strictScores.length):null;
  // Có DTW: tách "đúng động tác" (accuracy) và "đúng nhịp" (timing) thành hai thành phần riêng.
  const blended=timing!==null?accuracy*.35+timing*.15+stability*.25+synchrony*.25:accuracy*.4+stability*.3+synchrony*.3;
  const score=scoreCount>=4&&coverage>=60&&hasVerifiedTime?round(blended):null;
  const riskPct=ordered.length?round(close/ordered.length*100):0;
  const reliability=coverage<60?'Không đủ dữ liệu':!requested?'Cần xác nhận số người':
    lowerBodyCoverage<60?'Thiếu dữ liệu chân':coverage<85||riskPct>12?'Cần giáo viên kiểm tra':'Quan sát tương đối ổn định';
  const note=score===null?(hasVerifiedTime?'Không công bố điểm vì dữ liệu chưa đủ. Không tự trừ điểm khi mất phát hiện.':'Chưa xác thực mốc nhạc tương ứng; chưa công bố điểm cho tới khi đồng bộ.'):
    `Điểm tham khảo được tính trên ${scoreCount}/${ordered.length} khung đủ điều kiện; không chấm riêng từng người.`;
  const flags=events.map(e=>({id:'Cả nhóm',t:e.start,part:e.label,score:e.code==='pose'?threshold-1:'—'}));
  return {
    version:2,kind:'Nhóm — không định danh cá nhân',source:'FolkDance browser pose33 · tối đa 4 người',
    people:[{id:'Cả nhóm',score,frames:scoreCount,comment:note}],flags,
    group:{expectedCount,inferred:!requested,maxDetected,totalFrames:ordered.length,validFrames:scoreCount,
      coverage,detectionCoverage,...trackingTime,referenceCoverage,lowerBodyCoverage,partialLowerFrames,partialScoringFrames,riskFrames:close,riskPct,countMismatchFrames:missing,unclearFrames:unclear,overLimitFrames:overLimit,
      refMissingFrames:referenceMissed,changedCountFrames:changed,uncertainTrackFrames,reliability,
      score,accuracy:score===null?null:accuracy,stability:score===null?null:stability,synchrony:score===null?null:synchrony,threshold,
      alignment:aligned?'dtw':'time',excluded,timing:score===null?null:timing,meanLagSec,meanAbsLagSec,strictAccuracy:score===null?null:strictAccuracy,samplingHz:sampleStep>0?Number((1/sampleStep).toFixed(2)):null},
    events,timeline:observations.map(o=>({t:o.t,score:o.frameScore,lag:o.lag,refT:o.refT})),notes:[
      'AI so sánh tập hợp tư thế tại mỗi thời điểm; không gán mã hay theo dõi danh tính học sinh.',
      'Khung xương gần nhau hoặc số người phát hiện biến động chỉ là dấu hiệu RỦI RO, không chứng minh đã đổi ID.',
      'Không áp dụng điểm phạt cho khung thiếu người/khớp. Điểm số chỉ tính trên các khung đủ dữ liệu.',
      'Nếu mẫu có nhiều người, hệ thống ghép tương ứng từng tư thế tại mỗi mốc nhạc. Mẫu chỉ có một người sẽ được đối chiếu với cả nhóm; không xác nhận danh tính.',
      'Độ bao phủ là tỷ lệ khung đủ điều kiện chấm điểm, KHÔNG phải xác suất AI nhận diện đúng.',
      'Tỷ lệ tracking là phần thời gian đã phân tích mà AI ghi nhận đủ khung xương người múa, gồm cả khớp xám; không đánh giá khớp xám là chính xác.',
      'Khung đủ số người, khung có mẫu và khung có khớp chân đủ tin cậy được đo riêng. Điểm từ khung thiếu chân chỉ đánh giá phần cơ thể còn thấy rõ.',
      'Đường xám nét đứt trong video chỉ là ước lượng hình ảnh: KHÔNG được đưa vào phép chấm.',
      'Bản tách người trên trình duyệt lọc người theo hộp phát hiện và tính liên tục: không bảo đảm chọn đúng người khi sân khấu có hình người trong phông nền.',
      'Độ ổn định và độ đồng đều chỉ là chỉ số ước lượng từ điểm tư thế, không trực tiếp đo nhịp âm nhạc.',
      ...(aligned?['So khớp chuỗi động tác (DTW) trong ±2 giây quanh mốc nhạc: độ chính xác đo động tác sau khi bù lệch nhịp; độ khớp nhịp đo riêng độ lệch thời gian so với mẫu. Lệch quá 2 giây nằm ngoài phạm vi bù và bị tính là lệch nhịp nặng.']:[])
    ]
  };
}
