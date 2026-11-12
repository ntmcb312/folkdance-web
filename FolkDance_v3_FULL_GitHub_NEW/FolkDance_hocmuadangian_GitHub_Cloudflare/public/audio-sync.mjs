/**
 * Music-first, browser-only timing alignment for sample vs student videos.
 * An offset of +5s means a musical event at reference 2s occurs at student 7s.
 * Only high-confidence, unique matches are auto-applied. No beat warping: genuine
 * movement lag relative to the music must remain visible in scoring.
 */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const referenceTime=(studentTime,sync)=>studentTime-(Number.isFinite(sync?.offsetSec)?sync.offsetSec:0);
export const videoTime=(referenceTimeSec,sync)=>referenceTimeSec+(Number.isFinite(sync?.offsetSec)?sync.offsetSec:0);

/** Estimate a constant offset between precomputed musical fingerprints.
 * Each sample is an array of onset-strength values in fixed frequency bands.
 * The audio match must be strong AND distinct from other time offsets.
 */
export function alignFeatureSequences(reference,student,{rate=10,maxShiftSec=45,minOverlapSec=8}={}){
 if(!Array.isArray(reference)||!Array.isArray(student)||reference.length<rate*8||student.length<rate*8)
  return {reliable:false,reason:'Âm thanh quá ngắn để đồng bộ.'};
 const dimensions=Math.min(reference[0]?.length||0,student[0]?.length||0);
 if(!dimensions)return {reliable:false,reason:'Không có đặc trưng âm nhạc hợp lệ.'};
 const means=[],stds=[];
 for(const seq of [reference,student]){
  const avg=Array(dimensions).fill(0),variance=Array(dimensions).fill(0);
  for(const row of seq)for(let j=0;j<dimensions;j++)avg[j]+=(Number(row[j])||0)/seq.length;
  for(const row of seq)for(let j=0;j<dimensions;j++)variance[j]+=((Number(row[j])||0)-avg[j])**2/seq.length;
  means.push(avg);stds.push(variance.map(x=>Math.sqrt(x)));
 }
 const active=Array.from({length:dimensions},(_,j)=>j).filter(j=>stds[0][j]>1e-5&&stds[1][j]>1e-5);
 if(active.length<2)return {reliable:false,reason:'Không tìm được biến đổi âm thanh đủ rõ.'};
 const normalized=[reference,student].map((seq,k)=>seq.map(row=>active.map(j=>clamp(((Number(row[j])||0)-means[k][j])/stds[k][j],-5,5))));
 const [r,s]=normalized;
 const maxShift=Math.min(Math.round(maxShiftSec*rate),Math.max(reference.length,student.length));
 const minOverlap=Math.max(12,Math.ceil(minOverlapSec*rate));
 const candidates=[];
 for(let lag=-maxShift;lag<=maxShift;lag++){
  const start=Math.max(0,-lag),end=Math.min(r.length,s.length-lag);
  if(end-start<minOverlap)continue;
  let dot=0,rr=0,ss=0;
  for(let i=start;i<end;i++)for(let d=0;d<active.length;d++){
   const a=r[i][d],b=s[i+lag][d];dot+=a*b;rr+=a*a;ss+=b*b;
  }
  if(rr<1e-6||ss<1e-6)continue;
  const correlation=dot/Math.sqrt(rr*ss);
  // Avoid a short, repeated chorus outranking a longer, genuine match.
  const overlapWeight=Math.pow((end-start)/Math.min(r.length,s.length),.25);
  candidates.push({lag,score:correlation*overlapWeight,correlation,overlapSec:(end-start)/rate});
 }
 if(!candidates.length)return {reliable:false,reason:'Hai video không có đủ khoảng âm thanh trùng nhau.'};
 candidates.sort((a,b)=>b.score-a.score);
 const best=candidates[0];
 // Compare alternatives separated by at least one second (adjacent frame shifts are expected).
 const alternative=candidates.find(c=>Math.abs(c.lag-best.lag)>=rate)||{score:-1};
 const margin=best.score-alternative.score;
 const unique=margin>=.075;
 // Conservative thresholds: a false musical match would misgrade otherwise.
 const reliable=best.correlation>=.65&&best.score>=.55&&unique;
 return {reliable,offsetSec:Number((best.lag/rate).toFixed(2)),confidence:Number(clamp((best.score-.22)*1.15+margin*2,0,1).toFixed(2)),
  correlation:Number(best.correlation.toFixed(3)),margin:Number(margin.toFixed(3)),overlapSec:Number(best.overlapSec.toFixed(1)),
  reason:reliable?'Hai đoạn nhạc có đặc trưng tương ứng rõ ràng.':
   !unique?'Nhạc lặp lại hoặc có nhiều thời điểm khớp tương đương.':
   'Âm thanh không đủ giống nhau để tự áp dụng mốc thời gian.'};
}

function fftReal(samples){
 const n=samples.length,re=new Float64Array(n),im=new Float64Array(n);
 for(let i=0,j=0;i<n;i++){
  if(j>i){re[i]=samples[j];re[j]=samples[i];}else if(j===i)re[i]=samples[i];
  let bit=n>>1;while(j&bit){j^=bit;bit>>=1;}j^=bit;
 }
 for(let len=2;len<=n;len<<=1){const angle=-2*Math.PI/len,wr=Math.cos(angle),wi=Math.sin(angle);
  for(let i=0;i<n;i+=len){let ar=1,ai=0;
   for(let j=0;j<len/2;j++){const k=i+j,l=k+len/2;
    const tr=re[l]*ar-im[l]*ai,ti=re[l]*ai+im[l]*ar;
    re[l]=re[k]-tr;im[l]=im[k]-ti;re[k]+=tr;im[k]+=ti;
    const nr=ar*wr-ai*wi;ai=ar*wi+ai*wr;ar=nr;
   }
  }
 }
 return [re,im];
}

/** Browser-independent fingerprint from an AudioBuffer-like PCM object. */
export function fingerprintAudio(buffer,{maxSeconds=150,rate=10}={}){
 const sourceRate=buffer?.sampleRate||0,length=buffer?.length||0,channels=buffer?.numberOfChannels||0;
 if(sourceRate<4000||!length||!channels)return [];
 const source=Array.from({length:Math.min(channels,2)},(_,i)=>buffer.getChannelData(i));
 const targetRate=11025,step=sourceRate/targetRate,window=1024,hop=Math.round(targetRate/rate);
 const maxSamples=Math.min(length,Math.floor(maxSeconds*sourceRate)),frames=[];
 const cutoffs=[60,150,300,550,950,1600,2600,4200,5500];
 const prev=Array(cutoffs.length-1).fill(0);let priorEnergy=0;
 const samples=new Float64Array(window);
 for(let pos=0;pos+window*step<maxSamples;pos+=hop*step){
  let total=0;
  for(let i=0;i<window;i++){
   const loc=Math.floor(pos+i*step),f=(pos+i*step)-loc;
   let value=0;for(const channel of source)value+=(channel[loc]*(1-f)+channel[loc+1]*f)/source.length;
   samples[i]=value*(.5-.5*Math.cos(2*Math.PI*i/(window-1)));total+=value*value;
  }
  const [re,im]=fftReal(samples),bands=Array(prev.length).fill(0);
  for(let k=1;k<window/2;k++){
   const hz=k*targetRate/window;
   for(let b=0;b<bands.length;b++)if(hz>=cutoffs[b]&&hz<cutoffs[b+1]){
    bands[b]+=re[k]*re[k]+im[k]*im[k];break;
   }
  }
  const feature=[];
  for(let b=0;b<bands.length;b++){
   const energy=Math.log1p(bands[b]);feature.push(Math.max(0,energy-prev[b]));prev[b]=energy;
  }
  const rms=Math.log1p(Math.sqrt(total/window)*100);
  feature.push(Math.max(0,rms-priorEnergy)*2);priorEnergy=rms;
  frames.push(feature);
 }
 return frames;
}

export async function decodeVideoAudio(blob,{maxBytes=120*1024*1024}={}){
 if(!blob||blob.size>maxBytes)throw Error('Video lớn, không thể giải mã toàn bộ âm thanh an toàn trên thiết bị này. Hãy điều chỉnh mốc thủ công.');
 const Context=globalThis.AudioContext||globalThis.webkitAudioContext;
 if(!Context)throw Error('Trình duyệt không hỗ trợ bộ giải mã âm thanh Web Audio.');
 const context=new Context();
 try{return await context.decodeAudioData(await blob.arrayBuffer());}
 catch{throw Error('Không trích xuất được nhạc từ MP4/WebM trong trình duyệt này. Bạn có thể tự đặt mốc lệch.');}
 finally{await context.close().catch(()=>{});}
}

/** Byte-exact self-check of two video blobs, performed in bounded-size chunks.
 * It is intentionally NOT based on filename, duration or appearance.
 * The file can be large (500 MB), but memory usage stays below a few MB.
 */
export async function sameVideoBytes(referenceBlob,studentBlob,{chunkBytes=1024*1024}={}){
 if(!referenceBlob||!studentBlob||referenceBlob.size!==studentBlob.size||referenceBlob.size<=0)return false;
 if(referenceBlob===studentBlob)return true;
 for(let start=0;start<referenceBlob.size;start+=chunkBytes){
  const end=Math.min(start+chunkBytes,referenceBlob.size);
  const [a,b]=await Promise.all([referenceBlob.slice(start,end).arrayBuffer(),studentBlob.slice(start,end).arrayBuffer()]);
  const aa=new Uint8Array(a),bb=new Uint8Array(b);
  for(let i=0;i<aa.length;i++)if(aa[i]!==bb[i])return false;
 }
 return true;
}

/** Tries audio first; never silently applies a weak match or fabricates audio. */
export async function alignVideoMusic(referenceBlob,studentBlob){
 try{
  if(await sameVideoBytes(referenceBlob,studentBlob))
   return {mode:'auto',method:'identical-file',offsetSec:0,confidence:1,
    details:'Hai tệp video trùng khớp từng byte. Đồng bộ chính xác mốc 0 giây; đây là phép thử đối chứng, không phải đánh giá học sinh.'};
  const sample=await decodeVideoAudio(referenceBlob);const sampleFeatures=fingerprintAudio(sample);
  const student=await decodeVideoAudio(studentBlob);const studentFeatures=fingerprintAudio(student);
  const result=alignFeatureSequences(sampleFeatures,studentFeatures);
  if(result.reliable)return {mode:'auto',method:'music',offsetSec:result.offsetSec,confidence:result.confidence,
    overlapSec:result.overlapSec,details:result.reason};
  return {mode:'unverified',method:'music',offsetSec:0,suggestedOffsetSec:result.offsetSec??0,
   confidence:result.confidence??0,details:result.reason};
 }catch(e){return {mode:'unverified',method:'music',offsetSec:0,confidence:0,details:e.message||String(e)};}
}
