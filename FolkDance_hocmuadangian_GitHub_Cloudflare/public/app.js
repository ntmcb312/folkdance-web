import {scorePose,getFrame,summarize} from "./scoring.mjs";

const $=id=>document.getElementById(id);
const META_KEY="folkdance-online-library-v1", REPORT_KEY="folkdance-online-report-v1";
const MODEL_URL="https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const TASKS_URL="https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/+esm";
const WASM_URL="https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm";
const CONNECTIONS=[[11,12],[11,13],[13,15],[15,17],[15,19],[15,21],[12,14],[14,16],[16,18],[16,20],[16,22],
  [11,23],[12,24],[23,24],[23,25],[25,27],[27,29],[29,31],[24,26],[26,28],[28,30],[30,32]];
const memoryBlobs=new Map();
const frameCache=new Map();
let library=readJSON(META_KEY,[]);
let cloudLibrary=[];
if(!Array.isArray(library))library=[];
let selectedUrl=null,stream=null,poseTask=null,poseReady=null,detectClock=0,lastCameraTick=0;
let practice=null,latestReport=readJSON(REPORT_KEY,null),latestMotion=[],busyReference=false;
let recorder=null,recorded=[],captureUrl=null,lastPts=null,toastTimer=null;
const captureCanvas=document.createElement("canvas");
const captureContext=captureCanvas.getContext("2d");

function readJSON(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
function saveJSON(key,v){try{localStorage.setItem(key,JSON.stringify(v));}catch{}}
function message(text,error=false){const el=$("toast");el.textContent=text;el.classList.toggle("error",error);el.classList.add("visible");
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("visible"),5200);}
function showPage(page){document.querySelectorAll(".page").forEach(el=>el.classList.toggle("active",el.id===`page-${page}`));
  document.querySelectorAll("[data-page]").forEach(el=>el.classList.toggle("active",el.dataset.page===page));window.scrollTo(0,0);}
for(const el of document.querySelectorAll("[data-page]"))el.addEventListener("click",()=>showPage(el.dataset.page));
$("go-library").onclick=()=>showPage("library");$("report-go").onclick=()=>showPage("practice");
function status(title,sub,progress){$("practice-state").textContent=title;$("practice-message").textContent=sub;
  if(progress!==undefined)$("practice-progress").style.width=Math.round(progress*100)+"%";}

function openDB(){return new Promise((resolve,reject)=>{
  if(!window.indexedDB)return reject(new Error("Trình duyệt không hỗ trợ lưu video."));
  const request=indexedDB.open("folkdance-ai-local-v1",1);
  request.onupgradeneeded=()=>request.result.createObjectStore("videos");
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
});}
async function writeBlob(id,blob){const db=await openDB();try{await new Promise((resolve,reject)=>{
  const tx=db.transaction("videos","readwrite");tx.objectStore("videos").put(blob,id);
  tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}finally{db.close();}}
async function getBlob(id){if(memoryBlobs.has(id))return memoryBlobs.get(id);
  const db=await openDB();try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction("videos");const request=tx.objectStore("videos").get(id);
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}finally{db.close();}}
async function eraseBlob(id){memoryBlobs.delete(id);const db=await openDB();try{await new Promise((resolve,reject)=>{
  const tx=db.transaction("videos","readwrite");tx.objectStore("videos").delete(id);
  tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}finally{db.close();}}
function id(){return typeof crypto.randomUUID==="function"?crypto.randomUUID():String(Date.now())+"-"+Math.random().toString(36).slice(2);}
function youtubeEmbed(raw){
  const u=new URL(raw);
  if(u.protocol!=="https:")throw new Error("Chỉ chấp nhận liên kết HTTPS.");
  const host=u.hostname.toLowerCase();
  let videoId="";
  if(["youtube.com","www.youtube.com","m.youtube.com"].includes(host)){
    videoId=u.pathname==="/watch"?u.searchParams.get("v"):(u.pathname.match(/^\/(?:shorts|embed)\/([\w-]{11})/)||[])[1];
  }else if(host==="youtu.be"||host==="www.youtu.be")videoId=u.pathname.slice(1).split("/")[0];
  if(videoId&&/^[\w-]{11}$/.test(videoId))return "https://www.youtube-nocookie.com/embed/"+videoId;
  if(["vimeo.com","www.vimeo.com","player.vimeo.com"].includes(host)){
    const match=u.pathname.match(/\/(?:video\/)?(\d+)(?:\/|$)/);
    if(match)return "https://player.vimeo.com/video/"+match[1];
  }
  throw new Error("Liên kết không hợp lệ. Hãy dùng YouTube, Shorts hoặc Vimeo công khai.");
}
function allItems(){return [...cloudLibrary,...library];}
function isVideoSample(item){return !!item && (item.kind==="file" || item.kind==="cloud");}
function cloudVideoURL(item){return "/api/videos/"+encodeURIComponent(item.remoteId);}
async function sampleBlob(item){
  if(item.kind==="file")return getBlob(item.id);
  if(item.kind!=="cloud")throw Error("Không phải video mẫu có thể chấm điểm.");
  if(memoryBlobs.has(item.id))return memoryBlobs.get(item.id);
  const resp=await fetch(cloudVideoURL(item));
  if(!resp.ok)throw Error("Không tải được video mẫu từ R2: HTTP "+resp.status);
  const blob=await resp.blob();
  memoryBlobs.clear();memoryBlobs.set(item.id,blob);return blob;
}
function selectOptions(selectId,links){
  const select=$(selectId),old=select.value;select.replaceChildren();
  const placeholder=new Option("— Chọn bài múa —","");select.append(placeholder);
  for(const item of allItems().filter(x=>links||isVideoSample(x)))select.add(new Option(item.title+(item.kind==="link"?" · chỉ phát":item.kind==="cloud"?" · ONLINE":""),item.id));
  if([...select.options].some(o=>o.value===old))select.value=old;
}
function refreshLibrary(){
  saveJSON(META_KEY,library);
  selectOptions("reference-select",true);selectOptions("group-reference",false);
  $("library-count").textContent=allItems().length;
  const list=$("library-list");list.replaceChildren();
  if(!allItems().length){const empty=document.createElement("div");empty.className="card library-entry";
    empty.textContent="Chưa có video. Hãy thêm video giáo viên để bắt đầu.";list.append(empty);return;}
  for(const item of allItems()){
    const box=document.createElement("div");box.className="card library-entry";
    const ico=document.createElement("div");ico.className="icon";ico.textContent=item.kind==="cloud"?"☁":item.kind==="file"?"▣":"↗";
    const detail=document.createElement("div");detail.className="details";
    const title=document.createElement("strong");title.textContent=item.title;
    const note=document.createElement("p");note.textContent=item.kind==="cloud"?"Kho R2 dùng chung · AI có thể phân tích":item.kind==="file"?"Video trong trình duyệt · AI có thể phân tích":"Liên kết Internet · chỉ phát";
    if(item.description)note.textContent+=" · "+item.description;
    detail.append(title,note);
    const controls=document.createElement("div");controls.className="entry-buttons";
    const open=document.createElement("button");open.className="mini";open.textContent="Xem";
    open.onclick=async()=>{$("reference-select").value=item.id;await setReference();showPage("practice");};
    const remove=document.createElement("button");remove.className="mini remove";remove.textContent="Xóa";
    remove.onclick=async()=>{
      if(item.kind==="cloud"){
        const password=$("cloud-admin-pass").value;
        if(!password){message("Để xóa video online, nhập mật khẩu ở mục Tải video lên R2 phía trên.",true);return;}
        if(!confirm(`Xóa vĩnh viễn video "${item.title}" khỏi thư viện chung?`))return;
        try{const r=await fetch(cloudVideoURL(item),{method:"DELETE",headers:{"x-folkdance-admin-key":password}});
          const out=await r.json();if(!r.ok)throw Error(out.error||"Lỗi xóa trên R2");
          $("cloud-admin-pass").value="";memoryBlobs.delete(item.id);frameCache.clear();await reloadCloudLibrary();
          message("Đã xóa video khỏi kho R2.");await setReference();}
        catch(e){message(e.message,true);}return;
      }
      if(!confirm(`Xóa bài múa "${item.title}" trên thiết bị này?`))return;
      try{if(item.kind==="file")await eraseBlob(item.id);}catch(e){message("Không xóa được tệp: "+e.message,true);return;}
      library=library.filter(x=>x.id!==item.id);frameCache.clear();refreshLibrary();await setReference();
    };
    controls.append(open,remove);box.append(ico,detail,controls);list.append(box);
  }
}
function selected(){return allItems().find(x=>x.id===$("reference-select").value);}
function updateButtons(){$("practice-start").disabled=!stream||!selected()||!isVideoSample(selected())||!!practice||busyReference;}
async function setReference(){
  if(practice)return;
  const vid=$("reference-video");vid.pause();vid.removeAttribute("src");vid.load();
  if(selectedUrl){URL.revokeObjectURL(selectedUrl);selectedUrl=null;}
  $("reference-embed").replaceChildren();$("reference-embed").hidden=true;vid.hidden=true;
  const item=selected();$("reference-empty").hidden=!!item;
  if(item?.kind==="cloud"){
    vid.src=cloudVideoURL(item);vid.hidden=false;
    $("reference-note").textContent="Video mẫu trong kho R2 · có thể dùng để so sánh tư thế.";
  }else if(item?.kind==="file"){
    try{const blob=await getBlob(item.id);if(!blob)throw Error("Video đã bị xóa hoặc bộ nhớ trình duyệt bị dọn.");
      selectedUrl=URL.createObjectURL(blob);vid.src=selectedUrl;vid.hidden=false;
      $("reference-note").textContent="Video trên thiết bị · được dùng để so sánh tư thế.";}
    catch(e){$("reference-note").textContent=e.message;message(e.message,true);}
  }else if(item?.kind==="link"){
    const iframe=document.createElement("iframe");iframe.src=item.embed;iframe.allow="autoplay; encrypted-media; picture-in-picture";
    iframe.referrerPolicy="strict-origin-when-cross-origin";iframe.title=item.title;iframe.allowFullscreen=true;
    $("reference-embed").append(iframe);$("reference-embed").hidden=false;
    $("reference-note").textContent="Video Internet chỉ để phát; chấm điểm cần video tải từ máy.";
  }else $("reference-note").textContent="Chọn video tải từ máy trong thư viện để AI chấm điểm.";
  updateButtons();
}
$("reference-select").addEventListener("change",setReference);
$("upload-form").addEventListener("submit",async event=>{
  event.preventDefault();const file=$("upload-file").files[0];if(!file)return;
  if(file.size>200*1024*1024)return message("Bản demo giới hạn mỗi video 200 MB.",true);
  const item={id:id(),kind:"file",title:$("upload-title").value.trim(),description:$("upload-desc").value.trim()};
  if(!item.title)return;
  try{await writeBlob(item.id,file);}catch(e){return message("Không lưu được video. Kiểm tra quyền lưu trữ/bộ nhớ: "+e.message,true);}
  library.push(item);event.target.reset();refreshLibrary();$("reference-select").value=item.id;await setReference();message("Đã lưu video trên thiết bị này.");});
$("link-form").addEventListener("submit",event=>{
  event.preventDefault();try{const embed=youtubeEmbed($("link-url").value);
    const item={id:id(),kind:"link",title:$("link-title").value.trim(),embed,description:$("link-desc").value.trim()};
    if(!item.title)throw Error("Nhập tên bài múa.");
    library.push(item);event.target.reset();refreshLibrary();message("Đã thêm liên kết để phát video.");
  }catch(e){message(e.message,true);}});

async function reloadCloudLibrary(){
  const state=$("cloud-state");state.textContent="Đang tải…";
  try{
    const response=await fetch("/api/videos",{cache:"no-store"});
    const data=await response.json();
    if(!response.ok)throw Error(data.error||"Không đọc được thư viện.");
    cloudLibrary=(data.videos||[]).map(v=>({id:"cloud:"+v.id,remoteId:v.id,kind:"cloud",
      title:v.title||"Video mẫu",description:v.description||"",size:v.size,createdAt:v.createdAt}));
    state.textContent=`R2: ${cloudLibrary.length} video`;refreshLibrary();
  }catch(e){state.textContent="R2 chưa kết nối";$("cloud-upload-status").textContent=e.message;
    cloudLibrary=[];refreshLibrary();}
}
$("cloud-reload").onclick=reloadCloudLibrary;
$("cloud-upload-form").addEventListener("submit",async event=>{
  event.preventDefault();
  const file=$("cloud-file").files[0],password=$("cloud-admin-pass").value;
  const title=$("cloud-title").value.trim(),desc=$("cloud-desc").value.trim();
  if(!file||!password||!title)return;
  if(file.size>50*1024*1024||file.size===0)return message("Video mẫu R2 phải từ 1 byte đến 50 MB.",true);
  if(!["video/mp4","video/webm"].includes(file.type))return message("Chỉ hỗ trợ MP4 hoặc WebM.",true);
  const button=$("cloud-upload-btn"),status=$("cloud-upload-status");button.disabled=true;
  status.textContent="Đang tải video lên kho chung, không đóng tab trong lúc tải…";
  try{
    const response=await fetch("/api/videos",{method:"POST",headers:{
      "Content-Type":file.type,"x-folkdance-admin-key":password,
      "x-video-title":encodeURIComponent(title),"x-video-description":encodeURIComponent(desc)
    },body:file});
    const data=await response.json();if(!response.ok)throw Error(data.error||"Không thể tải video lên R2.");
    event.target.reset();await reloadCloudLibrary();
    status.textContent="Đã tải video vào thư viện online. Mở thiết bị khác để kiểm tra.";
    message("Đã đăng video mẫu lên R2 thành công.");
  }catch(e){status.textContent="Lỗi: "+e.message;message(e.message,true);}
  finally{button.disabled=false;$("cloud-admin-pass").value="";}
});

async function ensurePose(){
  if(poseTask)return poseTask;
  if(poseReady)return poseReady;
  poseReady=(async()=>{status("Đang tải mô hình AI…","Cần Internet trong lần tải mô hình đầu tiên.",0);
    const {FilesetResolver,PoseLandmarker}=await import(TASKS_URL);
    const vision=await FilesetResolver.forVisionTasks(WASM_URL);
    poseTask=await PoseLandmarker.createFromOptions(vision,{
      baseOptions:{modelAssetPath:MODEL_URL,delegate:"CPU"},runningMode:"VIDEO",numPoses:4,
      minPoseDetectionConfidence:0.52,minPosePresenceConfidence:0.52,minTrackingConfidence:0.5});
    return poseTask;})();
  try{return await poseReady;}catch(e){poseReady=null;status("Không tải được AI","Kiểm tra kết nối Internet hoặc trình duyệt.");throw e;}
}
function detect(video){
  detectClock=Math.max(detectClock+34,Math.round(performance.now()));
  return poseTask.detectForVideo(video,detectClock);
}
function fitBox(boxWidth,boxHeight,sourceWidth,sourceHeight){
  const scale=Math.min(boxWidth/sourceWidth,boxHeight/sourceHeight);
  const w=sourceWidth*scale,h=sourceHeight*scale;
  return {x:(boxWidth-w)/2,y:(boxHeight-h)/2,w,h};
}
function paintSkeleton(ctx,pts,rect){
  if(!pts?.length)return;
  ctx.lineWidth=3;ctx.strokeStyle="#64e9bc";ctx.fillStyle="#ffe895";
  for(const [a,b] of CONNECTIONS){
    if(!pts[a]||!pts[b]||pts[a].visibility<0.42||pts[b].visibility<0.42)continue;
    ctx.beginPath();ctx.moveTo(rect.x+pts[a].x*rect.w,rect.y+pts[a].y*rect.h);
    ctx.lineTo(rect.x+pts[b].x*rect.w,rect.y+pts[b].y*rect.h);ctx.stroke();
  }
  for(const point of pts){
    if(!point||point.visibility<0.45)continue;
    ctx.beginPath();ctx.arc(rect.x+point.x*rect.w,rect.y+point.y*rect.h,3.1,0,Math.PI*2);ctx.fill();
  }
}
function renderCamera(pts){
  const v=$("camera-video"),canvas=$("skeleton"),rect=canvas.getBoundingClientRect();
  if(!rect.width||!rect.height)return;
  const dpr=Math.min(devicePixelRatio||1,2);
  canvas.width=Math.round(rect.width*dpr);canvas.height=Math.round(rect.height*dpr);
  const ctx=canvas.getContext("2d");ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,rect.width,rect.height);
  if(v.videoWidth)paintSkeleton(ctx,pts,fitBox(rect.width,rect.height,v.videoWidth,v.videoHeight));
  if(!recorder||recorder.state!=="recording")return;
  captureContext.clearRect(0,0,captureCanvas.width,captureCanvas.height);
  const fit=fitBox(captureCanvas.width,captureCanvas.height,v.videoWidth,v.videoHeight);
  captureContext.drawImage(v,fit.x,fit.y,fit.w,fit.h);
  paintSkeleton(captureContext,pts,fit);
}
function cameraLoop(now){
  if(!stream)return;
  requestAnimationFrame(cameraLoop);
  const video=$("camera-video");
  if(busyReference||!poseTask||video.readyState<2||now-lastCameraTick<170)return;
  lastCameraTick=now;
  try{
    const result=detect(video);const pts=result.landmarks?.[0]||null;
    lastPts=pts;renderCamera(pts);
    if(practice?.running&&pts){
      const t=$("reference-video").currentTime;const reference=getFrame(practice.referenceFrames,t);
      if(reference?.pts){
        const comparison=scorePose(reference.pts,pts);
        if(comparison){
          practice.records.push({...comparison,t});
          latestMotion.push({time:Number(t.toFixed(2)),pose:pts.map(p=>({x:p.x,y:p.y,z:p.z,visibility:p.visibility}))});
          $("live-score").textContent=comparison.score+"/100";$("live-score").hidden=false;
        }
      }
    }
  }catch(e){console.warn("Nhận diện pose:",e);}
}
$("camera-toggle").onclick=async()=>{
  if(practice)return;
  if(stream){
    stream.getTracks().forEach(track=>track.stop());stream=null;
    $("camera-video").srcObject=null;$("camera-empty").hidden=false;
    $("camera-status").textContent="CHƯA BẬT";$("camera-toggle").textContent="◎ Bật camera";
    $("skeleton").getContext("2d").clearRect(0,0,$("skeleton").width,$("skeleton").height);updateButtons();return;
  }
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw Error("Cần dùng trình duyệt hỗ trợ camera qua HTTPS hoặc localhost.");
    stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720},facingMode:"user"},audio:false});
    $("camera-video").srcObject=stream;await $("camera-video").play();
    await ensurePose();$("camera-empty").hidden=true;$("camera-status").textContent="● ĐANG BẬT";
    $("camera-toggle").textContent="Tắt camera";status("Camera đã sẵn sàng","Đứng đủ xa để thấy toàn thân.");
    updateButtons();requestAnimationFrame(cameraLoop);
  }catch(e){
    if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}
    message("Không bật được camera/AI: "+e.message,true);updateButtons();
  }
};
window.addEventListener("beforeunload",()=>stream?.getTracks().forEach(t=>t.stop()));

function waitMeta(video){
  if(video.readyState>=1&&Number.isFinite(video.duration))return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const done=()=>{clean();resolve();},fail=()=>{clean();reject(Error("Không đọc được định dạng video trên trình duyệt."));};
    const timer=setTimeout(fail,12000);
    function clean(){clearTimeout(timer);video.removeEventListener("loadedmetadata",done);video.removeEventListener("error",fail);}
    video.addEventListener("loadedmetadata",done,{once:true});video.addEventListener("error",fail,{once:true});
    video.load();
  });
}
async function seekTo(video,t){
  if(Math.abs(video.currentTime-t)<0.04&&video.readyState>=2)return;
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{clean();reject(Error("Không thể tua video. Hãy dùng MP4/H.264 hoặc WebM."));},7000);
    const done=()=>{clean();resolve();};
    function clean(){clearTimeout(timer);video.removeEventListener("seeked",done);video.removeEventListener("error",fail);}
    const fail=()=>{clean();reject(Error("Lỗi giải mã video khi tua."));};
    video.addEventListener("seeked",done,{once:true});video.addEventListener("error",fail,{once:true});
    try{video.currentTime=t;}catch(e){clean();reject(e);}
  });
}
async function analyseFrames(video,maxSeconds,fps,onProgress){
  await waitMeta(video);video.pause();
  const duration=Math.min(Math.max(0,video.duration-.06),Number(maxSeconds));
  if(duration<1)throw Error("Video quá ngắn (cần tối thiểu 1 giây).");
  const total=Math.floor(duration*fps)+1,frames=[];
  for(let n=0;n<total;n++){
    const t=Math.min(duration,n/fps);
    await seekTo(video,t);
    const result=detect(video);
    frames.push({t,poses:result.landmarks||[]});
    if(onProgress)onProgress((n+1)/total);
    // Allow rendering a progress update while performing expensive synchronous inference.
    if(n%3===0)await new Promise(resolve=>setTimeout(resolve,0));
  }
  return frames;
}
async function prepareReference(sampleId,maxSeconds,onProgress){
  const cacheKey=sampleId+":"+maxSeconds;
  if(frameCache.has(cacheKey))return frameCache.get(cacheKey);
  const sample=allItems().find(x=>x.id===sampleId&&isVideoSample(x));
  if(!sample)throw Error("Cần chọn video mẫu tải trực tiếp, không phải link YouTube.");
  const blob=await sampleBlob(sample);if(!blob)throw Error("Không đọc được video mẫu từ thiết bị hoặc kho R2.");
  const video=document.createElement("video");video.muted=true;video.playsInline=true;video.preload="auto";
  const url=URL.createObjectURL(blob);video.src=url;
  busyReference=true;updateButtons();
  try{
    await ensurePose();
    const frames=await analyseFrames(video,maxSeconds,2,onProgress);
    const valid=frames.filter(f=>f.poses?.[0]).map(f=>({t:f.t,pts:f.poses[0]}));
    if(valid.length<4)throw Error("AI không nhận diện đủ tư thế trong video mẫu. Chọn video rõ toàn thân, đủ sáng.");
    frameCache.set(cacheKey,valid);return valid;
  }finally{busyReference=false;updateButtons();video.removeAttribute("src");video.load();URL.revokeObjectURL(url);}
}
function clearCapture(){
  if(captureUrl){URL.revokeObjectURL(captureUrl);captureUrl=null;}
  $("download-skeleton-video").hidden=true;
  recorded=[];
}
function initCapture(){
  clearCapture();
  if(!captureContext||!captureCanvas.captureStream||!window.MediaRecorder)return;
  const video=$("camera-video");
  captureCanvas.width=960;captureCanvas.height=Math.round(960*(video.videoHeight||720)/(video.videoWidth||1280));
  try{
    const stream=captureCanvas.captureStream(12);
    const type=["video/webm;codecs=vp8","video/webm"].find(x=>MediaRecorder.isTypeSupported(x));
    if(!type)return;
    recorder=new MediaRecorder(stream,{mimeType:type});
    const mine=recorder;
    mine.ondataavailable=e=>{if(e.data.size)recorded.push(e.data);};
    mine.onstop=()=>{
      mine.stream.getTracks().forEach(track=>track.stop());
      if(!recorded.length)return;
      captureUrl=URL.createObjectURL(new Blob(recorded,{type:mine.mimeType}));
      $("download-skeleton-video").href=captureUrl;
      $("download-skeleton-video").hidden=false;
      message("Đã tạo video có bộ xương. Nhấn nút Tải video để lưu.");
    };
    mine.start(1000);
  }catch(e){recorder=null;console.warn("Thiết bị không hỗ trợ ghi canvas:",e);}
}
function setPracticeButtons(running){
  $("practice-start").hidden=running;$("practice-stop").hidden=!running;
  $("camera-toggle").disabled=running;$("reference-select").disabled=running;
  $("practice-duration").disabled=running;
  if(!running)updateButtons();
}
$("practice-start").onclick=async()=>{
  if(!stream||!selected()||!isVideoSample(selected())||practice)return;
  const sampleId=selected().id,limit=Number($("practice-duration").value);
  $("practice-start").disabled=true;
  try{
    status("AI đang học động tác mẫu…","Phân tích video giáo viên trước khi học sinh bắt đầu.",0);
    const referenceFrames=await prepareReference(sampleId,limit,p=>status("AI đang học động tác mẫu…",
      `Đã đọc ${Math.round(p*100)}% khung hình video mẫu.`,p));
    if(!stream)throw Error("Camera đã tắt.");
    const video=$("reference-video");await waitMeta(video);
    video.currentTime=0;
    latestMotion=[];$("live-score").hidden=true;clearCapture();
    practice={running:true,records:[],referenceFrames,start:performance.now(),limit,sampleTitle:selected().title,timer:null};
    setPracticeButtons(true);
    initCapture(); // Recording is best-effort: scoring still works if captureStream is unavailable.
    try{await video.play();}catch(e){finishPractice();throw Error("Không phát được video mẫu: "+e.message);}
    $("camera-status").textContent="● ĐANG LUYỆN TẬP";
    status("Đang múa theo video mẫu…","AI chấm điểm theo các tư thế đã quan sát.",0);
    practice.timer=setInterval(()=>{
      if(!practice)return;
      const elapsed=Math.min(practice.limit,(performance.now()-practice.start)/1000);
      $("practice-progress").style.width=Math.round(elapsed/practice.limit*100)+"%";
      $("practice-message").textContent=`Đã luyện tập ${Math.round(elapsed)}/${practice.limit} giây.`;
      if(elapsed>=practice.limit)finishPractice();
    },300);
  }catch(e){status("Không thể bắt đầu",e.message,0);message(e.message,true);setPracticeButtons(false);}
};
function finishPractice(){
  if(!practice)return;
  const active=practice;practice=null;
  clearInterval(active.timer);$("reference-video").pause();
  if(recorder?.state==="recording"){recorder.stop();}
  recorder=null;
  setPracticeButtons(false);$("camera-status").textContent=stream?"● ĐANG BẬT":"CHƯA BẬT";
  $("live-score").hidden=true;
  const summary=summarize({"Học sinh":active.records},80);
  const report={title:active.sampleTitle,kind:"Cá nhân",date:new Date().toISOString(),...summary};
  storeReport(report);$("download-motion").disabled=latestMotion.length===0;
  if(active.records.length<4){
    status("Chưa đủ dữ liệu","AI cần thấy rõ toàn thân và cả video mẫu trong ít nhất 4 lần lấy mẫu.",0);
    message("Chưa đủ tư thế để chấm điểm đáng tin cậy; hãy thử đứng lùi hoặc tăng ánh sáng.",true);
  }else{
    const avg=summary.people[0].score;
    status("Đã hoàn tất luyện tập",`Điểm tham khảo: ${avg===null?"—":avg+"/100"}. Xem mục Báo cáo kết quả.`,1);
    showPage("report");
  }
}
$("practice-stop").onclick=finishPractice;
$("reference-video").addEventListener("ended",finishPractice);
$("download-motion").onclick=()=>{if(!latestMotion.length)return;
  downloadBlob(new Blob([JSON.stringify({format:"FolkDance AI demo/pose33/v1",data:latestMotion},null,2)],{type:"application/json"}),
    "folkdance-motion-33.json");};

$("group-threshold").oninput=()=>{$("threshold-text").textContent=$("group-threshold").value;};
$("group-form").addEventListener("submit",async event=>{
  event.preventDefault();if(practice||busyReference)return;
  const sampleId=$("group-reference").value,groupFile=$("group-file").files[0];
  if(!sampleId||!groupFile)return message("Chọn video mẫu và video nhóm.",true);
  if(groupFile.size>200*1024*1024)return message("Video vượt 200 MB.",true);
  const maxSeconds=Number($("group-duration").value),button=$("group-submit");
  button.disabled=true;const progress=$("group-progress");
  let video=null,url=null;
  try{
    progress.textContent="Đang phân tích video mẫu…";
    const reference=await prepareReference(sampleId,maxSeconds,p=>{progress.textContent=`Video mẫu: ${Math.round(p*100)}%...`;});
    await ensurePose();
    video=document.createElement("video");video.muted=true;video.preload="auto";video.playsInline=true;
    url=URL.createObjectURL(groupFile);video.src=url;
    const threshold=Number($("group-threshold").value),records={};
    busyReference=true;
    const frames=await analyseFrames(video,maxSeconds,1,p=>{progress.textContent=`Phân tích video nhóm: ${Math.round(p*100)}%...`;});
    busyReference=false;
    for(const f of frames){
      const sample=getFrame(reference,f.t);
      if(!sample)continue;
      // No persistent tracking IDs in this browser-only demo; positions may swap when dancers move.
      const ordered=[...f.poses].sort((a,b)=>((a[23]?.x??a[11]?.x??0)-(b[23]?.x??b[11]?.x??0))).slice(0,4);
      ordered.forEach((landmarks,i)=>{
        const comparison=scorePose(sample.pts,landmarks);
        if(!comparison)return;
        const key="Vị trí "+(i+1);(records[key]??=[]).push({...comparison,t:f.t});
      });
    }
    if(!Object.keys(records).length)throw Error("Không tìm thấy tư thế đủ rõ để so sánh trong video nhóm.");
    const summary=summarize(records,threshold);
    storeReport({title:"Video nhóm · "+(allItems().find(x=>x.id===sampleId)?.title||"Video mẫu"),
      kind:"Nhóm (mã vị trí không định danh)",date:new Date().toISOString(),...summary});
    progress.textContent="Đã phân tích xong. Chuyển đến Báo cáo kết quả.";showPage("report");
    message("Báo cáo nhóm thử nghiệm đã sẵn sàng.");
  }catch(e){progress.textContent="Lỗi: "+e.message;message(e.message,true);}
  finally{busyReference=false;updateButtons();button.disabled=false;if(video){video.removeAttribute("src");video.load();}if(url)URL.revokeObjectURL(url);}
});

function storeReport(report){latestReport=report;saveJSON(REPORT_KEY,report);renderReport();}
function cell(row,text){const td=document.createElement("td");td.textContent=String(text);row.append(td);}
function renderReport(){
  $("report-empty").hidden=!!latestReport;$("report-area").hidden=!latestReport;
  if(!latestReport)return;
  const report=latestReport;
  $("report-title").textContent=report.title;
  $("report-time").textContent=new Date(report.date).toLocaleString("vi-VN");
  const valid=report.people.filter(p=>p.score!==null),avg=valid.length?Math.round(valid.reduce((s,p)=>s+p.score,0)/valid.length):null;
  $("metric-score").textContent=avg===null?"—":avg+"/100";
  $("metric-frames").textContent=report.people.reduce((n,p)=>n+p.frames,0);
  $("metric-flags").textContent=report.flags.length;
  const rows=$("result-body");rows.replaceChildren();
  for(const item of report.people){const tr=document.createElement("tr");
    cell(tr,item.id);cell(tr,item.score===null?"Không đủ dữ liệu":item.score);cell(tr,item.frames);cell(tr,item.comment);rows.append(tr);}
  const flags=$("flag-body");flags.replaceChildren();
  for(const item of report.flags){const tr=document.createElement("tr");
    cell(tr,item.id);cell(tr,item.t.toFixed(1)+" giây");cell(tr,item.part);cell(tr,item.score+"/100");flags.append(tr);}
  if(!report.flags.length){const tr=document.createElement("tr");const td=document.createElement("td");td.colSpan=4;
    td.textContent="Không tìm thấy hai lần đo liên tiếp dưới ngưỡng; không có nghĩa là động tác hoàn toàn đúng.";tr.append(td);flags.append(tr);}
}
function downloadBlob(blob,name){
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}
function csvSafe(s){
  const v=String(s??"");const safe=/^[\s]*[=+@-]/.test(v)?"'"+v:v;
  return '"'+safe.replaceAll('"','""')+'"';
}
$("export-json").onclick=()=>{if(latestReport)downloadBlob(new Blob([JSON.stringify(latestReport,null,2)],{type:"application/json"}),
  "folkdance-report.json");};
$("export-csv").onclick=()=>{
  if(!latestReport)return;
  const lines=[["Mã","Điểm AI","Số khung hợp lệ","Nhận xét"],...latestReport.people.map(p=>[p.id,p.score??"",p.frames,p.comment])];
  const csv="\uFEFF"+lines.map(line=>line.map(csvSafe).join(",")).join("\r\n");
  downloadBlob(new Blob([csv],{type:"text/csv;charset=utf-8"}),"folkdance-report.csv");
};
$("print-report").onclick=()=>window.print();
refreshLibrary();setReference();renderReport();reloadCloudLibrary();
