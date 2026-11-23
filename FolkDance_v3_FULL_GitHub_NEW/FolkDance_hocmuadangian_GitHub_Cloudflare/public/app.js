import {scorePose,getFrame,summarize} from './scoring.mjs';
import {analyseGroup,visibilityRatio,matchGroupPoses,poseCenter} from './group-analysis.mjs';
import {displayPoseForFrame, reliableJoint} from './pose-quality.mjs';
import {richFeedback,SCALE} from './ai-feedback.mjs';
import {BrowserPersonPose} from './browser-person-pose.mjs';
import {alignVideoMusic,referenceTime,videoTime} from './audio-sync.mjs';
import {suggestMotionOffset} from './motion-sync.mjs';
import {measureTrackingTime} from './tracking-metrics.mjs';
import {playbackTarget,playbackAdjustment} from './playback-sync.mjs';
import {initNews} from './news.mjs';
import {prepareReference,describeComparison} from './reference-select.mjs';
import {renderScoreTimeline,lagText} from './score-timeline.mjs';

const $=id=>document.getElementById(id);
// Nhận diện chất lượng cao cho video nhóm; Lite vẫn dùng cho camera yếu/cần tốc độ.
const MODEL_URLS={
 lite:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
 full:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
 heavy:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task'
};
const TASKS_URL='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/+esm';
const WASM_URL='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';
const REVIEW_THRESHOLD=70,VIDEO_LIMIT=500*1024*1024;
const gradingCss=document.createElement('link');gradingCss.rel='stylesheet';gradingCss.href=new URL('./ai-feedback.css',import.meta.url).href;document.head.append(gradingCss);
const BONES=[[11,12],[11,13],[13,15],[15,17],[15,19],[15,21],[12,14],[14,16],[16,18],[16,20],[16,22],
  [11,23],[12,24],[23,24],[23,25],[25,27],[27,29],[29,31],[24,26],[26,28],[28,30],[30,32]];
let library=[],internetLinks=[],adminKey='',currentReferenceId='',poseTask=null,poseTaskModel=null,poseLoading=null,clock=0,stream=null,cameraTick=0,cameraInterval=170,cameraLockedIds=new Set();
let busy=false,groupAnalysing=false,practice=null,recorder=null,recorded=[],captureCanvas=document.createElement('canvas');
let captureCtx=captureCanvas.getContext('2d'),latestReport=null,pendingVideo=null,reviewUrl=null,recordFinalizing=false;
let history=[],showSkeleton=true,lastFrameIndex=-1,lastToast=null,cameraPersonPose=null;
const sampleCache=new Map(),referenceFrameCache=new Map();
const uuid=()=>crypto.randomUUID();
const freshTime=()=>new Date().toISOString();
function toast(text,error=false){const e=$('toast');e.textContent=text;e.classList.toggle('error',error);e.classList.add('visible');
  clearTimeout(lastToast);lastToast=setTimeout(()=>e.classList.remove('visible'),5000);}
function showPage(page){for(const e of document.querySelectorAll('.page'))e.classList.toggle('active',e.id===`page-${page}`);
  for(const e of document.querySelectorAll('.nav'))e.classList.toggle('active',e.dataset.page===page);window.scrollTo(0,0);}
for(const nav of document.querySelectorAll('.nav'))nav.onclick=()=>showPage(nav.dataset.page);
$('go-library').onclick=()=>showPage('library');$('report-go').onclick=()=>showPage('group');

// Thu gọn báo cáo bằng JavaScript; KHÔNG cần ghi đè index.html hay styles.css hiện có.
// Điều này giữ các tùy biến giao diện, nội dung Giới thiệu và MV đã có trên GitHub.
const obsoleteReliability=$('metric-reliability');obsoleteReliability?.closest('div')?.remove();
for(const footer of document.querySelectorAll('footer')){
 if(footer.textContent.trim()==='Vũ điệu di sản · Học múa dân gian Việt Nam · Tôn trọng quyền riêng tư người học')footer.remove();
}
const flagMetric=$('metric-flags');
if(flagMetric)flagMetric.parentElement.querySelector('span')?.replaceChildren(document.createTextNode('Đoạn sai lệch động tác'));
const reportActions=document.querySelector('.review-actions');
const syncTools=document.createElement('div');syncTools.id='sync-tools';syncTools.className='sync-tools';syncTools.hidden=true;
syncTools.innerHTML=`<div class="sync-status" id="sync-status" role="status">Đang xác định độ lệch âm nhạc…</div>
 <details class="sync-manual"><summary>Điều chỉnh mốc thời gian khi cần</summary>
 <div class="sync-manual-controls"><label for="sync-offset">Độ lệch video học sinh so với mẫu (giây)</label>
 <input id="sync-offset" type="number" min="-120" max="120" step="0.1" value="0" aria-describedby="sync-offset-help">
 <button class="btn secondary" type="button" id="sync-apply">Áp dụng và tính lại điểm</button></div>
 <p class="hint" id="sync-offset-help">Số dương: nhạc xuất hiện muộn hơn trong video học sinh. Số âm: nhạc xuất hiện sớm hơn. Nếu không đọc được nhạc, hãy đặt mốc thủ công.</p>
 </details>`;
reportActions?.before(syncTools);
const compactCss=document.createElement('style');compactCss.textContent=`
#tracking-info.tracking-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.score-grid{grid-template-columns:repeat(4,minmax(0,1fr))}
@media(max-width:890px){.score-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
.sync-tools[hidden]{display:none!important}
.sync-tools{margin-top:14px;border:1px solid #f0dce6;border-radius:12px;background:#fff9fc;padding:12px 14px}
.sync-status{font-weight:600;color:#713653;font-size:13px;line-height:1.6}
.sync-manual{margin-top:9px}
.sync-manual>summary{font-size:12px;cursor:pointer;color:#985376}
.sync-manual-controls{display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin:12px 0 6px}
.sync-manual-controls>label{font-size:12px;color:#6d4d60}
.sync-manual-controls>input{width:116px;padding:9px;border:1px solid #e9cfdd;border-radius:8px}
@media(max-width:680px){.sync-manual-controls{align-items:stretch;flex-direction:column}.sync-manual-controls>input{width:100%}}
`;document.head.append(compactCss);
if($('review-sync'))$('review-sync').textContent='Đồng bộ phát lại hai video';

// Thêm lựa chọn chất lượng ngay bên cạnh thời lượng, không đụng vào HTML/CSS hiện tại.
const groupQualityField=document.createElement('div');groupQualityField.className='field';
const groupQualityLabel=document.createElement('label');groupQualityLabel.htmlFor='group-pose-quality';groupQualityLabel.textContent='Độ chi tiết nhận diện AI';
const groupQualitySelect=document.createElement('select');groupQualitySelect.id='group-pose-quality';
for(const [value,label] of [['full','Full · khuyên dùng cho video nhóm'],['lite','Lite · nhanh hơn'],['heavy','Heavy · máy tính mạnh']]){
 const option=document.createElement('option');option.value=value;option.textContent=label;groupQualitySelect.append(option);
}
groupQualitySelect.value='heavy';
groupQualityField.append(groupQualityLabel,groupQualitySelect);
// Giữ mã chọn Lite / Full / Heavy cho việc khôi phục về sau; ẩn ô trên giao diện.
groupQualityField.style.display='none';
$('group-duration').closest('.form-grid')?.append(groupQualityField);
// Không xóa lựa chọn Lite / Full / Heavy: bổ sung chế độ tách người và giữ chế độ cũ.
const groupPipelineField=document.createElement('div');groupPipelineField.className='field';
const groupPipelineLabel=document.createElement('label');groupPipelineLabel.htmlFor='group-pipeline';
groupPipelineLabel.textContent='Phương thức nhận diện nhóm';
const groupPipelineSelect=document.createElement('select');groupPipelineSelect.id='group-pipeline';
for(const [value,label] of [
 ['hybrid','Tách từng người · khuyên dùng (trình duyệt)'],
 ['legacy','Nhận diện toàn cảnh · bản cũ']
])groupPipelineSelect.add(new Option(label,value));
groupPipelineSelect.value='hybrid';
groupPipelineField.append(groupPipelineLabel,groupPipelineSelect);
// Phân tích nhóm cố định phương thức tách từng người; không xóa thuật toán dự phòng.
groupPipelineField.style.display='none';
groupQualityField.after(groupPipelineField);
// Camera luôn dùng chế độ tách từng người (EfficientDet-Lite0 + Pose 33); không còn lựa chọn bản cũ.

function showReportTab(name){
 for(const tab of document.querySelectorAll('[data-report-tab]'))tab.classList.toggle('active',tab.dataset.reportTab===name);
 $('report-current').hidden=name!=='current';$('report-history').hidden=name!=='history';
 if(name==='history')loadHistory();
}
for(const tab of document.querySelectorAll('[data-report-tab]'))tab.onclick=()=>showReportTab(tab.dataset.reportTab);
function authHeaders(extra={}){if(!adminKey)throw Error('Mở Quyền giáo viên và xác minh mật khẩu trước.');return {'x-folkdance-admin-key':adminKey,...extra};}
async function api(path,opts={}){
 const r=await fetch(path,{cache:'no-store',...opts});
 let data=null;try{data=await r.json();}catch{data={error:`Máy chủ trả về HTTP ${r.status} không phải JSON.`};}
 if(!r.ok)throw Error(data?.error||`HTTP ${r.status}`);return data;
}
// Tin tức & hoạt động của nhà trường (chỉ giáo viên đã xác minh mới thấy khung đăng bài).
const news=initNews({api,authHeaders,isAdmin:()=>!!adminKey,toast,uploadVideo:(file,onProgress)=>uploadR2InParts(file,{kind:'news'},onProgress)});
// Bấm logo góc trên bên trái: về trang Tin tức & hoạt động (danh sách tin).
$('brand-home')?.addEventListener('click',e=>{e.preventDefault();showPage('news');news.home();});
// Tải theo phần 8 MiB để mỗi request đều dưới giới hạn Cloudflare Pages/Workers.
// Mật khẩu quản trị chỉ ở request API; không bao giờ lưu trong URL hay localStorage.
async function uploadR2InParts(file,info,onProgress=()=>{}){
 if(!file||file.size<1||file.size>VIDEO_LIMIT)throw Error('Mỗi video phải có dung lượng từ 1 byte đến tối đa 500 MB.');
 if(!['video/mp4','video/webm'].includes(file.type))throw Error('Chỉ hỗ trợ MP4 hoặc WebM.');
 const headers=authHeaders({'Content-Type':'application/json'});
 onProgress('Đang tạo phiên tải lên R2…');
 const started=await api('/api/uploads',{method:'POST',headers,body:JSON.stringify({action:'create',type:file.type,size:file.size,...info})});
 const {key,uploadId}=started;
 const partSize=started.partBytes||8*1024*1024;
 const count=Math.ceil(file.size/partSize),parts=[];
 try{
  for(let i=0;i<count;i++){
   const partNumber=i+1,chunk=file.slice(i*partSize,Math.min(file.size,(i+1)*partSize));
   const query=new URLSearchParams({key,uploadId,partNumber:String(partNumber)});
   let result=null;
   for(let retry=0;retry<3;retry++){
    try{
     result=await api('/api/uploads/part?'+query.toString(),{method:'PUT',headers:authHeaders({'Content-Type':'application/octet-stream'}),body:chunk});
     break;
    }catch(e){if(retry===2)throw Error('Lỗi tải phần '+partNumber+'/'+count+': '+e.message);}
   }
   parts.push(result);
   onProgress('Đang tải video lên R2: '+Math.round(partNumber/count*100)+'% ('+partNumber+'/'+count+' phần)');
  }
  onProgress('Đang hoàn tất và kiểm tra dung lượng…');
  return await api('/api/uploads',{method:'POST',headers,body:JSON.stringify({action:'complete',key,uploadId,size:file.size,parts})});
 }catch(error){
  try{await api('/api/uploads',{method:'POST',headers,body:JSON.stringify({action:'abort',key,uploadId})});}catch{}
  throw error;
 }
}
// Cập nhật chú thích mà không ghi đè HTML/CSS tùy biến hiện tại.
const cloudVideoLabel=$('cloud-file')?.closest('.field')?.querySelector('label');
if(cloudVideoLabel)cloudVideoLabel.textContent='Tệp video MP4 / WebM (tối đa 500 MB mỗi video)';
const studentVideoLabel=$('group-file')?.closest('.field')?.querySelector('label');
if(studentVideoLabel)studentVideoLabel.textContent='Video nhóm học sinh (tối đa 500 MB; chỉ phân tích đoạn thời lượng đã chọn)';

$('admin-login').onclick=async()=>{
 const pass=$('admin-key').value.trim();if(!pass)return toast('Nhập mật khẩu giáo viên.',true);
 $('admin-status').textContent='Đang xác minh…';
 try{
  const r=await api('/api/sessions',{headers:{'x-folkdance-admin-key':pass}});
  adminKey=pass;history=r.sessions||[];$('admin-key').value='';news.render();
  $('admin-status').textContent='Đã mở quyền quản trị cho phiên truy cập này.';
  $('admin-menu').open=false;renderHistory();toast('Đã xác minh quyền giáo viên.');
 }catch(e){adminKey='';$('admin-status').textContent=e.message;toast('Không thể xác minh: '+e.message,true);}
};
$('admin-logout').onclick=()=>{adminKey='';history=[];news.render();$('admin-status').textContent='Đã khóa quyền quản trị.';renderHistory();toast('Đã khóa quyền giáo viên.');};

function videoURL(item){return '/api/videos/'+encodeURIComponent(item.id);}
function options(){
 for(const id of ['reference-select','group-reference']){
  const el=$(id),old=el.value;el.replaceChildren(new Option('— Chọn bài múa —',''));
  for(const item of library)el.add(new Option(item.title,item.id));
  if(id==='reference-select')for(const item of internetLinks)el.add(new Option(item.title+' · chỉ xem',item.id));
  if([...library,...(id==='reference-select'?internetLinks:[])].some(x=>x.id===old))el.value=old;
 }
}
function updatePracticeButton(){$('practice-start').disabled=!!practice||busy||!stream||!library.some(x=>x.id===$('reference-select').value);}
async function loadLibrary(){
 $('cloud-state').textContent='Đang tải…';
 try{
  const data=await api('/api/videos');library=(data.videos||[]).map(x=>({id:x.id,title:x.title||'Video mẫu',description:x.description||'',createdAt:x.createdAt,size:x.size}));
  // Keep file-video analysis available even if the separate Internet-link endpoint has a problem.
  try{const links=await api('/api/links');internetLinks=(links.links||[]).map(x=>({id:x.id,title:x.title,description:x.description||'',url:x.url,createdAt:x.createdAt,embed:x.embed}));}
  catch(e){internetLinks=[];$('internet-status').textContent='Không tải được liên kết Internet: '+e.message;}
  $('cloud-state').textContent=`R2 · ${library.length} video`;
  options();renderLibrary();await setReference();
 }catch(e){$('cloud-state').textContent='R2 chưa sẵn sàng';$('cloud-upload-status').textContent='Không tải được thư viện: '+e.message;
  toast('Lỗi thư viện R2: '+e.message,true);}
}
function renderLibrary(){
 const root=$('library-list');root.replaceChildren();$('library-count').textContent=library.length+internetLinks.length;
 if(!library.length&&!internetLinks.length){const empty=document.createElement('div');empty.className='card library-entry';empty.textContent='Thư viện chưa có bài múa. Giáo viên có thể tải video lên R2 hoặc thêm liên kết từ Internet.';root.append(empty);return;}
 for(const item of library){
  const box=document.createElement('div');box.className='card library-entry';
  const icon=document.createElement('span');icon.className='icon';icon.textContent='▣';
  const detail=document.createElement('div');detail.className='details';
  const name=document.createElement('strong');name.textContent=item.title;
  const note=document.createElement('p');note.textContent='Video R2 · '+(item.description||'Video mẫu dùng chung')+(item.size?' · '+(Math.round(item.size/1024/1024*10)/10)+' MB':'');
  detail.append(name,note);
  const btns=document.createElement('div');btns.className='entry-buttons';
  const choose=document.createElement('button');choose.className='mini';choose.textContent='Chọn để phân tích';
  choose.onclick=async()=>{$('reference-select').value=item.id;await setReference();showPage('practice');};
  const remove=document.createElement('button');remove.className='mini remove';remove.textContent='Xóa';
  remove.onclick=async()=>{
   if(!adminKey)return toast('Cần quyền giáo viên để xóa video.',true);
   if(!confirm(`Xóa vĩnh viễn video mẫu “${item.title}” khỏi R2?`))return;
   try{await api(videoURL(item),{method:'DELETE',headers:authHeaders()});sampleCache.delete(item.id);referenceFrameCache.clear();await loadLibrary();toast('Đã xóa video mẫu.');}
   catch(e){toast(e.message,true);}
  };btns.append(choose,remove);box.append(icon,detail,btns);root.append(box);
 }
 for(const item of internetLinks){
  const box=document.createElement('div');box.className='card library-entry';
  const icon=document.createElement('span');icon.className='icon';icon.textContent='↗';
  const detail=document.createElement('div');detail.className='details';
  const name=document.createElement('strong');name.textContent=item.title;
  const note=document.createElement('p');note.textContent='Liên kết Internet · '+(item.description||'YouTube / Vimeo')+' · Chỉ xem tham khảo';
  detail.append(name,note);
  const btns=document.createElement('div');btns.className='entry-buttons';
  const watch=document.createElement('button');watch.className='mini';watch.textContent='Xem trong trang';
  watch.onclick=async()=>{$('reference-select').value=item.id;await setReference();showPage('practice');};
  const original=document.createElement('a');original.className='mini link-action';original.textContent='Mở nguồn';original.href=item.url;original.target='_blank';original.rel='noopener noreferrer';
  const remove=document.createElement('button');remove.className='mini remove';remove.textContent='Xóa';
  remove.onclick=async()=>{
   if(!adminKey)return toast('Cần quyền giáo viên để xóa liên kết.',true);
   if(!confirm(`Xóa liên kết “${item.title}” khỏi thư viện?`))return;
   try{await api('/api/links/'+encodeURIComponent(item.id),{method:'DELETE',headers:authHeaders()});await loadLibrary();toast('Đã xóa liên kết Internet.');}
   catch(e){toast(e.message,true);}
  };btns.append(watch,original,remove);box.append(icon,detail,btns);root.append(box);
 }
}
$('cloud-reload').onclick=loadLibrary;
$('cloud-upload-form').addEventListener('submit',async event=>{
 event.preventDefault();const file=$('cloud-file').files?.[0],title=$('cloud-title').value.trim(),desc=$('cloud-desc').value.trim();
 if(!file||!title)return;
 if(!['video/mp4','video/webm'].includes(file.type)||file.size>VIDEO_LIMIT||file.size<1)
  return toast('Chỉ chấp nhận MP4 / WebM đến 500 MB mỗi video.',true);
 const btn=$('cloud-upload-btn');btn.disabled=true;$('cloud-upload-status').textContent='Đang tải video lên R2…';
 try{
  await uploadR2InParts(file,{kind:'sample',title,description:desc},text=>$('cloud-upload-status').textContent=text);
  event.target.reset();await loadLibrary();$('cloud-upload-status').textContent='Đã lưu video vào thư viện chung.';toast('Đã tải video mẫu lên R2.');
 }catch(e){$('cloud-upload-status').textContent='Lỗi: '+e.message;toast(e.message,true);}finally{btn.disabled=false;}
});


$('internet-link-form').addEventListener('submit',async event=>{
 event.preventDefault();
 const title=$('internet-title').value.trim(),url=$('internet-url').value.trim(),description=$('internet-desc').value.trim();
 if(!title||!url)return;
 const btn=$('internet-add-btn');btn.disabled=true;$('internet-status').textContent='Đang thêm liên kết lên thư viện…';
 try{
  await api('/api/links',{method:'POST',headers:authHeaders({'Content-Type':'application/json'}),body:JSON.stringify({title,url,description})});
  event.target.reset();await loadLibrary();$('internet-status').textContent='Đã thêm liên kết vào thư viện chung.';
  toast('Đã lưu liên kết video từ Internet.');
 }catch(e){$('internet-status').textContent='Lỗi: '+e.message;toast(e.message,true);}
 finally{btn.disabled=false;}
});

function currentSample(){return library.find(x=>x.id===$('reference-select').value)||null;}
async function setReference(){
 const v=$('reference-video'),sample=currentSample(),link=internetLinks.find(x=>x.id===$('reference-select').value);
 v.pause();v.removeAttribute('src');v.load();v.hidden=true;
 const embed=$('reference-embed');embed.replaceChildren();embed.hidden=true;
 if(sample){currentReferenceId=sample.id;v.src=videoURL(sample);v.hidden=false;$('reference-empty').hidden=true;
  $('reference-note').textContent=sample.title+' · Video mẫu dùng chung từ R2.';
 }else if(link&&link.embed){currentReferenceId='';const frame=document.createElement('iframe');
  frame.src=link.embed;frame.title=link.title;frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.referrerPolicy='strict-origin-when-cross-origin';frame.allowFullscreen=true;
  embed.append(frame);embed.hidden=false;$('reference-empty').hidden=true;
  $('reference-note').textContent=link.title+' · Video Internet chỉ để xem. Để chấm điểm AI, hãy chọn video mẫu đã tải lên thư viện R2.';
 }else{currentReferenceId='';$('reference-empty').hidden=false;$('reference-note').textContent='Chọn một video mẫu để bắt đầu.';}
 updatePracticeButton();
}
$('reference-select').onchange=setReference;
async function sampleBlob(id){
 if(sampleCache.has(id))return sampleCache.get(id);
 const r=await fetch('/api/videos/'+encodeURIComponent(id));if(!r.ok)throw Error('Không tải được video mẫu từ R2 (HTTP '+r.status+').');
 const b=await r.blob();sampleCache.clear();sampleCache.set(id,b);return b;
}
async function ensurePose(model='lite'){
 if(!Object.hasOwn(MODEL_URLS,model))throw Error('Chưa hỗ trợ mô hình '+model);
 if(poseTask&&poseTaskModel===model)return poseTask;
 if(poseLoading){await poseLoading;if(poseTask&&poseTaskModel===model)return poseTask;}
 // Mô hình không dùng chung tracker giữa các chất lượng khác nhau.
 if(poseTask){poseTask.close();poseTask=null;poseTaskModel=null;}
 poseLoading=(async()=>{
  const {FilesetResolver,PoseLandmarker}=await import(TASKS_URL);
  const wasm=await FilesetResolver.forVisionTasks(WASM_URL);
  const created=await PoseLandmarker.createFromOptions(wasm,{baseOptions:{modelAssetPath:MODEL_URLS[model],delegate:'CPU'},
   runningMode:'VIDEO',numPoses:4,minPoseDetectionConfidence:.45,minPosePresenceConfidence:.45,minTrackingConfidence:.45});
  poseTask=created;poseTaskModel=model;clock=0;
  return created;
 })();
 try{return await poseLoading;}catch(e){poseTask=null;poseTaskModel=null;throw Error('Không tải được mô hình '+model+': '+e.message);}
 finally{poseLoading=null;}
}
// Xóa trạng thái bám người từ video mẫu trước khi bắt đầu một video mới;
// tracker cũ không được mang qua các cảnh quay khác nhau.
async function freshPoseForVideo(model){
 if(poseLoading)await poseLoading;
 if(poseTask){poseTask.close();poseTask=null;poseTaskModel=null;}
 return ensurePose(model);
}
function detect(video,videoTimeSec=null){
 const ms=videoTimeSec===null?Math.round(performance.now()):Math.round(videoTimeSec*1000);
 clock=Math.max(clock+1,ms);
 return poseTask.detectForVideo(video,clock);
}
function pauseForUI(){return new Promise(resolve=>setTimeout(resolve,0));}
function waitMetadata(video){
 if(video.readyState>=1&&Number.isFinite(video.duration))return Promise.resolve();
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>end(false),12000);
  function end(ok){clearTimeout(timer);video.removeEventListener('loadedmetadata',yes);video.removeEventListener('error',no);
   ok?resolve():reject(Error('Không đọc được video; hãy sử dụng MP4/H.264 hoặc WebM.'));}
  function yes(){end(true);}function no(){end(false);}
  video.addEventListener('loadedmetadata',yes);video.addEventListener('error',no);video.load();
 });
}
function seek(video,time){
 if(Math.abs(video.currentTime-time)<.04&&video.readyState>=2)return Promise.resolve();
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>done(false),8000);
  function done(ok){clearTimeout(timer);video.removeEventListener('seeked',yes);video.removeEventListener('error',no);
   ok?resolve():reject(Error('Không thể tua video tới mốc '+time.toFixed(1)+' giây.'));}
  function yes(){done(true);}function no(){done(false);}
  video.addEventListener('seeked',yes);video.addEventListener('error',no);
  try{video.currentTime=time;}catch{done(false);}
 });
}
async function readFrames(video,maxSeconds,fps,cb,engine=null,expectedCount=1){
 await waitMetadata(video);video.pause();const duration=Math.min(Math.max(0,video.duration-.06),maxSeconds);
 if(duration<1)throw Error('Video cần dài tối thiểu 1 giây.');
 const out=[],total=Math.floor(duration*fps)+1;
 for(let i=0;i<total;i++){
  const t=Math.min(duration,i/fps);await seek(video,t);
  if(engine){
   const result=engine.frame(video,t,expectedCount);
   out.push({t,...result});
  }else{
   const result=detect(video,t);out.push({t,poses:result.landmarks||[]});
  }
  if(cb)cb((i+1)/total);
  if(i%3===0)await pauseForUI();
 }return out;
}
async function referenceFrames(id,maxSeconds,cb,model='lite',engine=null,expectedPeople=1){
 const cacheKey=id+':'+maxSeconds+':'+model+':'+(engine?'cropped-person':'whole-frame')+':'+expectedPeople;
 if(referenceFrameCache.has(cacheKey))return referenceFrameCache.get(cacheKey);
 const blob=await sampleBlob(id);const v=document.createElement('video'),url=URL.createObjectURL(blob);
 v.muted=true;v.playsInline=true;v.preload='auto';v.src=url;busy=true;updatePracticeButton();
 try{
  if(engine)engine.reset();else await freshPoseForVideo(model);
  const frames=await readFrames(v,maxSeconds,2,cb,engine,expectedPeople);
  const valid=frames.filter(x=>x.poses?.[0]).map(x=>({t:x.t,pts:x.poses[0],poses:x.poses.slice(0,4),
   ...(Array.isArray(x.trackIds)?{trackIds:x.trackIds.slice(0,4)}:{})}));
  if(valid.length<4)throw Error('Không nhận diện đủ tư thế người mẫu. Video mẫu cần rõ toàn thân.');
  referenceFrameCache.set(cacheKey,valid);return valid;
 }finally{busy=false;updatePracticeButton();v.removeAttribute('src');v.load();URL.revokeObjectURL(url);}
}
function fit(containerWidth,containerHeight,w,h){const scale=Math.min(containerWidth/w,containerHeight/h);
 const width=w*scale,height=h*scale;return {x:(containerWidth-width)/2,y:(containerHeight-height)/2,w:width,h:height};}
function colorForPenalty(p){if(p===null||p===undefined||!Number.isFinite(p))return '#a7aeb9';
 if(p<15)return '#28bb75';if(p<30)return '#b7d948';if(p<45)return '#edbe44';if(p<65)return '#f47744';return '#e34155';}
function bonePart(a,b){const key=[a,b].sort((x,y)=>x-y).join('-');
 const map={
  '11-13':'Vai trái','13-15':'Khuỷu tay trái','15-17':'Bàn tay trái','15-19':'Bàn tay trái','15-21':'Bàn tay trái',
  '12-14':'Vai phải','14-16':'Khuỷu tay phải','16-18':'Bàn tay phải','16-20':'Bàn tay phải','16-22':'Bàn tay phải',
  '23-25':'Hông trái','25-27':'Gối trái','27-29':'Bàn chân trái','29-31':'Bàn chân trái',
  '24-26':'Hông phải','26-28':'Gối phải','28-30':'Bàn chân phải','30-32':'Bàn chân phải',
  '11-23':'Hông trái','12-24':'Hông phải','11-12':'Vai trái','23-24':'Hông trái'
 };return map[key]||null;}
function drawPose(ctx,pose,rect,reference=null,eligible=false,rawForColor=pose){
 if(!Array.isArray(pose)||pose.length<33)return;
 const comparison=eligible&&reference?scorePose(reference,rawForColor):null;
 const parts=comparison?.parts||{};
 ctx.lineWidth=3;ctx.lineCap='round';
 for(const [a,b] of BONES){const p=pose[a],q=pose[b];
  if(!p||!q||!Number.isFinite(p.x)||!Number.isFinite(q.x)||!Number.isFinite(p.y)||!Number.isFinite(q.y))continue;
  if((p.visibility??1)<.20||(q.visibility??1)<.20)continue;
  // Khớp dưới ngưỡng đánh giá vẫn vẽ xám nét đứt để quan sát,
  // kể cả khi vị trí được giữ lại từ khung hình sát trước. KHÔNG dùng để tính điểm.
  const uncertain=!reliableJoint(p)||!reliableJoint(q);
  const part=bonePart(a,b);const penalty=part&&Object.hasOwn(parts,part)?parts[part]:null;
  ctx.strokeStyle=uncertain?'#adb5c3':colorForPenalty(penalty);
  ctx.setLineDash(uncertain?[5,5]:[]);
  ctx.beginPath();ctx.moveTo(rect.x+p.x*rect.w,rect.y+p.y*rect.h);
  ctx.lineTo(rect.x+q.x*rect.w,rect.y+q.y*rect.h);ctx.stroke();
 }
 ctx.setLineDash([]);
 for(const point of pose){if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y)||(point.visibility??1)<.20)continue;
  ctx.fillStyle=!reliableJoint(point)?'#adb5c3':eligible&&comparison?'#fef3bd':'#b1b3be';ctx.beginPath();ctx.arc(rect.x+point.x*rect.w,rect.y+point.y*rect.h,2.5,0,Math.PI*2);ctx.fill();
 }
}
function prepCanvas(canvas){const bounds=canvas.getBoundingClientRect();if(!bounds.width||!bounds.height)return null;
 const dpr=Math.min(window.devicePixelRatio||1,2),w=bounds.width,h=bounds.height;
 if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
 const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);return {ctx,w,h};
}
function markStatus(text,progress=null){$('practice-state').textContent=text;if(progress!==null)$('practice-progress').style.width=Math.round(progress*100)+'%';}
// Thứ tự hiển thị 1..N theo vị trí trên màn hình (từ trái sang phải của hình đã lật gương).
function screenOrder(poses){return poses.map((p,k)=>({k,x:poseCenter(p)?.x??.5})).sort((a,b)=>b.x-a.x).map(o=>o.k);}
function renderCamera(poses,refPoses=[],matches=[]){const v=$('camera-video'),ready=prepCanvas($('skeleton'));if(!ready||!v.videoWidth)return;
 const rect=fit(ready.w,ready.h,v.videoWidth,v.videoHeight),many=cameraPeople()>1;
 const order=screenOrder(poses||[]);
 order.forEach((k,rank)=>{
  const pose=poses[k],m=matches[k],refPose=m?refPoses[m.referenceIndex??0]:(refPoses.length===1?refPoses[0]:null);
  drawPose(ready.ctx,pose,rect,refPose,!!practice&&!!refPose);
  if(many){const head=pose[0]&&Number.isFinite(pose[0].x)?pose[0]:poseCenter(pose);if(!head)return;
   const x=rect.x+head.x*rect.w,y=Math.max(16,rect.y+head.y*rect.h-22),label=(rank+1)+(m&&practice?' · '+m.score:'');
   const ctx=ready.ctx;ctx.save();ctx.translate(x,y);ctx.scale(-1,1); // hủy lật gương của CSS để chữ đọc xuôi
   ctx.font='bold 13px system-ui,sans-serif';const w=ctx.measureText(label).width+12;
   ctx.fillStyle='rgba(72,35,61,.85)';ctx.beginPath();ctx.roundRect?.(-w/2,-12,w,20,8);ctx.fill();
   ctx.fillStyle='#fff';ctx.textAlign='center';ctx.fillText(label,0,3);ctx.restore();}
 });
 if(recorder?.state==='recording'&&captureCtx){captureCtx.clearRect(0,0,captureCanvas.width,captureCanvas.height);
  const dst=fit(captureCanvas.width,captureCanvas.height,v.videoWidth,v.videoHeight);captureCtx.drawImage(v,dst.x,dst.y,dst.w,dst.h);}
}
function cameraLoop(now){if(!stream)return;requestAnimationFrame(cameraLoop);
 const v=$('camera-video');if(busy||groupAnalysing||(!poseTask&&!cameraPersonPose)||v.readyState<2||now-cameraTick<cameraInterval)return;
 cameraTick=now;
 try{
  const n=practice?.people??cameraPeople(),began=performance.now();
  const result=cameraPersonPose?cameraPersonPose.frame(v,now/1000,n,{preferIds:cameraLockedIds}):{poses:detect(v).landmarks||[]};
  // Nhiều người tốn thời gian hơn: tự giãn nhịp nhận diện để máy không bị đơ (tối thiểu 170 ms, tối đa 600 ms).
  cameraInterval=Math.min(600,Math.max(170,(performance.now()-began)*1.6));
  const poses=result.poses||[];
  if(Array.isArray(result.trackIds))cameraLockedIds=new Set(result.trackIds);
  if(practice)practice.referenceVideoTime=$('reference-video').currentTime;
  const t=practice?.referenceVideoTime??0,ref=practice?getFrame(practice.referenceFrames,t):null;
  const refPoses=ref?.poses?.length?ref.poses:(ref?.pts?[ref.pts]:[]);
  const matches=refPoses.length&&poses.length?matchGroupPoses(refPoses,poses):[];
  renderCamera(poses,refPoses,matches);
  if(practice?.running){
   practice.frames.push({t,...result,poses});
   const usable=matches.filter(Boolean);
   if(n===1&&usable[0])practice.records.push({...usable[0],t});
   if(usable.length){
    const avg=Math.round(usable.reduce((a,m)=>a+m.score,0)/usable.length);
    $('live-score').textContent=n>1?`${avg}/100 · ${Math.min(usable.length,n)}/${n} người`:avg+'/100';$('live-score').hidden=false;
   }
   if(n>1&&poses.length<n)$('practice-message').textContent=`Camera đang thấy ${poses.length}/${n} người — lùi xa hoặc dàn hàng để thấy đủ toàn thân.`;
  }
 }catch(e){console.warn('Camera inference:',e);}
}
$('camera-toggle').onclick=async()=>{
 if(practice)return;
 if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;cameraPersonPose?.close();cameraPersonPose=null;$('camera-video').srcObject=null;
  $('camera-empty').hidden=false;$('camera-status').textContent='CHƯA BẬT';$('camera-toggle').textContent='Bật camera';
  const cv=prepCanvas($('skeleton'));if(cv)cv.ctx.clearRect(0,0,cv.w,cv.h);updatePracticeButton();return;}
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera cần trình duyệt hỗ trợ HTTPS.');
  stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720},facingMode:'user'},audio:false});
  $('camera-video').srcObject=stream;await $('camera-video').play();
  markStatus('Đang tải AI…');
  cameraPersonPose=new BrowserPersonPose({modelURL:MODEL_URLS.full,expected:cameraPeople()});
  await cameraPersonPose.init();cameraPersonPose.reset();cameraLockedIds=new Set();cameraInterval=170;
  $('camera-empty').hidden=true;$('camera-status').textContent='ĐANG BẬT';
  $('camera-toggle').textContent='Tắt camera';markStatus('Camera đã sẵn sàng');$('practice-message').textContent=cameraPeople()>1?`Đặt camera đủ xa để thấy toàn thân cả ${cameraPeople()} người.`:'Đứng đủ xa để thấy toàn thân.';
  updatePracticeButton();requestAnimationFrame(cameraLoop);
 }catch(e){if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}cameraPersonPose?.close();cameraPersonPose=null;toast(e.message,true);updatePracticeButton();}
};
window.addEventListener('beforeunload',()=>{stream?.getTracks().forEach(t=>t.stop());cameraPersonPose?.close();});
function setPracticeState(running){$('practice-start').hidden=running;$('practice-stop').hidden=!running;
 $('camera-toggle').disabled=running;$('reference-select').disabled=running;$('practice-duration').disabled=running;
 for(const id of ['camera-people','practice-reference-count','practice-compare-mode','practice-leader','practice-mirror'])if($(id))$(id).disabled=running;
 if(!running)updatePracticeButton();}
function startRecord(){recorded=[];recorder=null;recordFinalizing=false;if(!captureCtx||!captureCanvas.captureStream||!window.MediaRecorder)return;
 const v=$('camera-video');captureCanvas.width=960;captureCanvas.height=Math.round(960*(v.videoHeight||720)/(v.videoWidth||1280));
 try{const m=['video/webm;codecs=vp8','video/webm'].find(x=>MediaRecorder.isTypeSupported(x));if(!m)return;
  recorder=new MediaRecorder(captureCanvas.captureStream(12),{mimeType:m});
  const mine=recorder;mine.ondataavailable=e=>{if(e.data.size)recorded.push(e.data);};
  mine.onstop=()=>{mine.stream.getTracks().forEach(t=>t.stop());recordFinalizing=false;
   if(recorded.length){pendingVideo=new Blob(recorded,{type:'video/webm'});$('save-session-status').textContent='Video camera đã sẵn sàng để lưu vào R2.';
    if(latestReport?.kind==='Luyện tập camera'||latestReport?.source==='camera')openReviewBlob(pendingVideo);}
   else $('save-session-status').textContent='Máy không hỗ trợ ghi video camera; có thể lưu báo cáo không kèm video.';
   $('save-session').disabled=!!latestReport?.saved;
  };mine.start(1000);
 }catch(e){recorder=null;console.warn('Không ghi video được:',e);}
}
$('practice-start').onclick=async()=>{
 const sample=currentSample();if(!stream||!sample||practice)return;
 $('practice-start').disabled=true;const duration=Number($('practice-duration').value);
 try{
  markStatus('Đang phân tích video mẫu…',0);
  const people=cameraPeople(),refCount=Number($('practice-reference-count').value)||1;
  const compareMode=$('practice-compare-mode').value,leaderRule=$('practice-leader').value,mirror=$('practice-mirror').checked;
  if(compareMode==='formation'&&refCount>1&&people>refCount)throw Error(`Video mẫu có ${refCount} người nhưng trước camera có ${people} người: không thể ghép theo đội hình. Hãy chọn “Cả nhóm theo một người mẫu dẫn”.`);
  const onProgress=p=>{$('practice-message').textContent='Video mẫu '+Math.round(p*100)+'%';$('practice-progress').style.width=p*100+'%';};
  // 1 người & mẫu 1 người: giữ cách đọc nhanh như cũ. Có nhiều người: tách từng người để bám và chọn đúng người mẫu.
  const raw=people===1&&refCount===1?await referenceFrames(sample.id,duration,onProgress)
   :await referenceFrames(sample.id,duration,onProgress,'full',cameraPersonPose,refCount);
  cameraPersonPose?.reset();cameraLockedIds=new Set();
  const prepared=prepareReference(raw,{mode:refCount>1?compareMode:'formation',leader:leaderRule,mirror});
  const refs=prepared.frames;
  if(refs.length<4)throw Error('Không giữ được người mẫu dẫn đủ lâu trong video mẫu. Thử chọn vị trí người dẫn khác.');
  if(!stream)throw Error('Camera đã tắt.');
  const v=$('reference-video');await waitMetadata(v);v.currentTime=0;
  pendingVideo=null;practice={running:true,frames:[],records:[],referenceFrames:refs,referenceVideoTime:0,
   sampleTitle:sample.title,sampleId:sample.id,started:performance.now(),limit:duration,timer:null,
   people,referenceInfo:{referenceSetting:String(refCount),...prepared.info}};
  setPracticeState(true);startRecord();
  try{await v.play();}catch(e){stopPractice();throw Error('Không phát được video mẫu: '+e.message);}
  markStatus('Đang luyện tập…',0);$('camera-status').textContent='ĐANG LUYỆN TẬP';
  practice.timer=setInterval(()=>{if(!practice)return;const elapsed=(performance.now()-practice.started)/1000;
   $('practice-progress').style.width=Math.min(100,elapsed/practice.limit*100)+'%';
   $('practice-message').textContent=Math.round(Math.min(elapsed,practice.limit))+' / '+practice.limit+' giây';
   if(elapsed>=practice.limit)stopPractice();},300);
 }catch(e){toast(e.message,true);markStatus('Không thể bắt đầu',0);$('practice-message').textContent=e.message;setPracticeState(false);}
};
function compressPose(pose){return pose.map(p=>({x:Number(p.x.toFixed(4)),y:Number(p.y.toFixed(4)),visibility:Number((p.visibility??1).toFixed(2))}));}
function compactFrames(frames){return frames.map(f=>({
 t:Number(f.t.toFixed(2)),poses:(f.poses||[]).slice(0,4).map(compressPose),
 ...(Array.isArray(f.trackIds)?{trackIds:f.trackIds.slice(0,4)}:{}),
 ...(Array.isArray(f.trackBoxes)?{trackBoxes:f.trackBoxes.slice(0,4).map(b=>({x:+b.x.toFixed(4),y:+b.y.toFixed(4),w:+b.w.toFixed(4),h:+b.h.toFixed(4)}))}:{}),
 ...(Number.isFinite(f.rawDetectedCount)?{rawDetectedCount:f.rawDetectedCount,acceptedBoxes:f.acceptedBoxes,
  discardedBoxes:f.discardedBoxes,ambiguousMatches:f.ambiguousMatches,trackingUncertain:f.trackingUncertain}: {})
}));}
function compactRefs(refs){return refs.map(f=>({t:Number(f.t.toFixed(2)),pts:compressPose(f.pts),
  ...(Array.isArray(f.poses)?{poses:f.poses.slice(0,4).map(compressPose)}:{})}));}
function stopPractice(){if(!practice)return;
 const p=practice;practice=null;clearInterval(p.timer);$('reference-video').pause();
 if(recorder?.state==='recording'){recordFinalizing=true;recorder.stop();}$('live-score').hidden=true;
 setPracticeState(false);$('camera-status').textContent=stream?'ĐANG BẬT':'CHƯA BẬT';
 if(p.people>1)return finishCameraGroup(p);
 const stats=summarize({'Cá nhân':p.records},REVIEW_THRESHOLD);
 const valid=stats.people[0]?.frames||0,score=stats.people[0]?.score??null;
 const total=p.frames.length,coverage=total?Math.round(valid/total*100):0;
 const cameraTracking=measureTrackingTime(p.frames,{expectedCount:1});
 const group={score,accuracy:score,stability:null,synchrony:null,coverage,validFrames:valid,totalFrames:total,
  ...cameraTracking,
  expectedCount:1,countMismatchFrames:total-p.frames.filter(f=>f.poses.length).length,
  unclearFrames:p.frames.filter(f=>f.poses.length&&visibilityRatio(f.poses[0])<2/3).length,
  riskFrames:0,changedCountFrames:0,reliability:coverage<60?'Không đủ dữ liệu':'Cần giáo viên kiểm tra',
  extraPeopleFrames:p.frames.filter(f=>(f.acceptedBoxes??0)>1).length,...p.referenceInfo};
 const report={reportId:uuid(),title:'Luyện tập camera · '+p.sampleTitle,sampleTitle:p.sampleTitle,
  sampleId:p.sampleId,kind:'Luyện tập camera',date:freshTime(),group,flags:stats.flags,
  events:stats.flags.map(f=>({start:f.t,time:f.t.toFixed(1)+' giây',code:'pose',label:'Tư thế tương đồng dưới ngưỡng'})),
  timeline:p.records.filter(r=>Number.isFinite(r.t)&&Number.isFinite(r.score)).map(r=>({t:Number(r.t.toFixed(2)),score:r.score})),
  frames:compactFrames(p.frames),referenceFrames:compactRefs(p.referenceFrames),videoExt:null};
 report.advice=makeAdvice(report);
 setReport(report,null);markStatus(valid<4?'Chưa đủ dữ liệu':'Đã luyện tập xong',1);
 $('practice-message').textContent=score===null?'Cần thấy toàn thân rõ hơn để chấm điểm.':`Điểm tham khảo: ${score}/100.`;
 showPage('report');showReportTab('current');
}
// Luyện tập camera nhiều người: chấm như phân tích nhóm. Video mẫu và camera chạy cùng lúc nên lệch thời gian = 0.
const CAMERA_SYNC={mode:'manual',method:'camera',offsetSec:0,confidence:1,details:'Luyện tập trực tiếp: video mẫu và camera chạy cùng lúc.'};
function finishCameraGroup(p){
 const n=p.people,last=p.frames.at(-1)?.t??0;
 const summary=analyseGroup(p.frames,p.referenceFrames,{threshold:REVIEW_THRESHOLD,expectedCount:n,sync:CAMERA_SYNC,
  analyzedDurationSec:last,sourceVideoDurationSec:last,alignment:'dtw'});
 const report={reportId:uuid(),title:`Luyện tập camera nhóm ${n} người · ${p.sampleTitle}`,sampleTitle:p.sampleTitle,sampleId:p.sampleId,
  kind:'Phân tích nhóm',source:'camera',date:freshTime(),
  group:{...summary.group,model:'full',mode:'hybrid',method:'Camera trực tiếp · EfficientDet-Lite0 + Pose 33',...p.referenceInfo,
   extraPeopleFrames:p.frames.filter(f=>(f.acceptedBoxes??0)>n).length,
   recoveredFrames:p.frames.filter(f=>(f.recoveredPeople||0)>0).length,
   discardedFrames:p.frames.filter(f=>(f.discardedBoxes||0)>0).length,
   ambiguousTrackFrames:p.frames.filter(f=>(f.ambiguousMatches||0)>0).length},
  flags:summary.flags,events:summary.events,timeline:summary.timeline,sync:CAMERA_SYNC,
  frames:compactFrames(p.frames),referenceFrames:compactRefs(p.referenceFrames),videoExt:null};
 report.advice=makeAdvice(report);
 setReport(report,null);markStatus(summary.group.score===null?'Chưa đủ dữ liệu':'Đã luyện tập xong',1);
 $('practice-message').textContent=summary.group.score===null?`Cần thấy rõ toàn thân cả ${n} người hơn để chấm điểm.`:`Điểm tham khảo của nhóm: ${summary.group.score}/100.`;
 showPage('report');showReportTab('current');
}
$('practice-stop').onclick=stopPractice;
$('reference-video').addEventListener('ended',stopPractice);

// Khung mẫu tương ứng với thời điểm t của video học sinh: theo đường khớp DTW nếu có, ngược lại theo mốc nhạc.
function referenceFor(report,t){
 const tl=report.timeline;
 if(report.group?.alignment==='dtw'&&Array.isArray(tl)&&tl.length){
  let best=null;for(const p of tl)if(!best||Math.abs(p.t-t)<Math.abs(best.t-t))best=p;
  if(best&&Math.abs(best.t-t)<=.85&&Number.isFinite(best.refT))return getFrame(report.referenceFrames||[],best.refT);
 }
 return getFrame(report.referenceFrames||[],referenceTime(t,report.sync));
}
function makeAdvice(report){
 const g=report.group||{},frames=report.frames||[],refs=report.referenceFrames||[],areas=new Map();
 let badTime=null;
 for(const f of frames){
  const ref=refs.length?referenceFor(report,f.t):null;if(!ref?.pts||!f.poses?.length||g.expectedCount>0&&f.poses.length!==g.expectedCount)continue;
  const matches=matchGroupPoses(ref.poses?.length?ref.poses:[ref.pts],f.poses);
  for(let k=0;k<f.poses.length;k++){const pose=f.poses[k];if(visibilityRatio(pose)<.50)continue;
   const result=matches[k];if(!result)continue;
   if(result.score<REVIEW_THRESHOLD&&badTime===null)badTime=f.t;
   const prior=areas.get(result.part)||{n:0,total:0};prior.n++;prior.total+=100-result.score;areas.set(result.part,prior);
  }
 }
 report.adviceMeta={weakPart:null,weakPartTip:null,badTime};
 const highest=[...areas.entries()].sort((a,b)=>(b[1].total/Math.max(1,b[1].n))-(a[1].total/Math.max(1,a[1].n)))[0];
 const advice=[];
 if(g.score===null){advice.push({title:'Chưa đủ dữ liệu để kết luận',text:'Hãy quay lại với toàn thân của mọi thành viên trong khung, đủ sáng và hạn chế che khuất. AI không tự chấm điểm 0 cho đoạn mất tracking.'});}
 else{advice.push({title:'Nhận xét tổng quan',text:`Điểm tham khảo của nhóm là ${g.score}/100 với ${g.coverage}% khung được đánh giá. Hãy đối chiếu các cảnh báo trực tiếp trên video thay vì chỉ dựa vào điểm số.`});}
 if(highest){
  const suggestions={
   'Khuỷu tay trái':'Luyện lại nhịp gập và duỗi tay trái, quan sát góc khuỷu tay so với mẫu.',
   'Khuỷu tay phải':'Tập chậm chuyển động của tay phải, chú ý góc khuỷu tay.',
   'Vai trái':'Chú ý hướng mở vai trái khi chuyển động và giữ thân người cân bằng.',
   'Vai phải':'Chú ý độ nâng vai phải và vị trí cánh tay theo video mẫu.',
   'Gối trái':'Tập lại nhịp bước của chân trái và độ gập đầu gối.',
   'Gối phải':'Tập nhịp chuyển trọng tâm sang chân phải, quan sát độ gập đầu gối.',
   'Hông trái':'Chú ý hướng hông trái và độ nghiêng thân người.',
   'Hông phải':'Chú ý hướng hông phải và cách giữ thăng bằng.',
   'Bàn tay trái':'So sánh độ cao và vị trí bàn tay trái so với vai và hông.',
   'Bàn tay phải':'So sánh độ cao và vị trí bàn tay phải theo mẫu.',
   'Bàn chân trái':'Chú ý vị trí đặt bàn chân trái khi kết thúc nhịp.',
   'Bàn chân phải':'Chú ý vị trí đặt bàn chân phải và điểm chuyển hướng.'
  };
  report.adviceMeta={weakPart:highest[0],weakPartTip:suggestions[highest[0]]||null,badTime};
  advice.push({title:'Vùng tư thế cần tập thêm: '+highest[0],text:(suggestions[highest[0]]||'Quan sát lại bộ phận này.')+
   (badTime!==null?' Bắt đầu xem lại từ khoảng '+badTime.toFixed(1)+' giây.':'')});
 }
 if(g.partialScoringFrames>0){
  advice.push({title:'Lưu ý: động tác chân có thể bị che',text:`Có ${g.partialScoringFrames} khung được đánh giá một phần khi dữ liệu chân chưa đủ rõ. Các phần chân không quan sát được KHÔNG được mặc định là đúng hoặc sai. Khung xương xám nét đứt chỉ giúp xem lại.`});
 }
 if(g.referenceCoverage!==undefined&&g.referenceCoverage<95){
  advice.push({title:'Kiểm tra thời lượng video mẫu',text:`Chỉ ${g.referenceCoverage}% khung video test có mốc video mẫu tương ứng. Hãy chọn hai đoạn có cùng động tác và thời gian bắt đầu để đánh giá chính xác hơn.`});
 }
 if(g.excluded&&g.coverage<85){
  const x=g.excluded,top=[['count',x.count],['uncertain',x.uncertain],['joints',x.joints],['reference',x.reference]].sort((a,b)=>b[1]-a[1])[0];
  const tips={
   count:`Ở ${x.count} khung, AI không thấy đủ ${g.expectedCount} người (thường do người đứng xa, nhỏ trong khung, đứng che nhau hoặc lẫn màu với nền). Nên quay gần hơn để mỗi người cao khoảng một nửa khung hình, đủ sáng, dàn hàng không che nhau.`,
   uncertain:`Ở ${x.uncertain} khung, AI chưa chắc đang bám đúng người (người mới bước vào, đứng sát hoặc đổi chỗ nhanh). Nên giữ khoảng cách giữa các bạn và để người không tham gia đứng ngoài khung hình.`,
   joints:`Ở ${x.joints} khung, tay/chân bị che hoặc người mẫu quay nghiêng nên không đủ khớp để so sánh. Nên quay chính diện, không để tay chân ra ngoài khung hình; với đoạn quay lưng có thể xem bằng mắt thay vì chấm tự động.`,
   reference:`Ở ${x.reference} khung không có khung mẫu tương ứng (người mẫu không rõ, hoặc đoạn này nằm ngoài video mẫu sau khi căn mốc thời gian).`};
  if(top&&top[1]>0)advice.push({title:'Vì sao nhiều khung chưa được chấm',text:tips[top[0]]});
 }
 if(g.extraPeopleFrames>0){
  advice.push({title:'Camera thấy nhiều người hơn số đã chọn',text:`Ở ${g.extraPeopleFrames} khung, camera phát hiện thêm người ngoài số người đã chọn. AI ưu tiên giữ đúng những người đang theo dõi, nhưng nên để người không tham gia đứng ngoài khung hình.`});
 }
 if(g.compareMode==='leader'&&g.leaderReacquired>0){
  advice.push({title:'Người mẫu dẫn từng bị mất dấu',text:`Trong video mẫu, người dẫn bị mất dấu ${g.leaderReacquired} lần và AI đã chọn lại theo vị trí (${describeComparison(g)}). Nên xem lại đoạn đó để chắc AI vẫn bám đúng người dẫn.`});
 }
 if(g.mode==='hybrid'&&g.discardedFrames>0){
  advice.push({title:'AI đã lọc đối tượng phát hiện thừa',text:`Ở ${g.discardedFrames} khung, bộ phát hiện đã chọn các khung người biểu diễn có tính liên tục cao hơn. Việc lọc KHÔNG bảo đảm đúng người trong mọi cảnh; hãy kiểm tra lại khung xương ở những đoạn có phông nền chứa hình người.`});
 }
 if(g.coverage<85||g.riskFrames>0||g.changedCountFrames>0){
  advice.push({title:'Kiểm tra chất lượng tracking',text:'Khung xương có lúc chưa đầy đủ hoặc đứng gần nhau. Cần xem lại đoạn cảnh báo và tránh kết luận có đổi ID khi chưa có kiểm chứng thủ công.'});
 }
 advice.push({title:'Bài tập đề xuất',text:'Chia bài múa thành các đoạn ngắn, luyện động tác khó với tốc độ chậm, sau đó ghép cả nhóm theo nhịp. Quay lại cùng góc máy để so sánh giữa các buổi.'});
 return advice;
}
// Luyện tập camera: số người trước camera, số người mẫu, người dẫn, gương.
function cameraPeople(){return Math.min(4,Math.max(1,Number($('camera-people')?.value)||1));}
function updatePracticeCompareUI(){
 const many=(Number($('practice-reference-count')?.value)||1)>1;
 if($('practice-compare-field'))$('practice-compare-field').hidden=!many;
 if($('practice-leader-field'))$('practice-leader-field').hidden=!many||$('practice-compare-mode').value!=='leader';
}
for(const id of ['practice-reference-count','practice-compare-mode'])$(id)?.addEventListener('change',updatePracticeCompareUI);
$('camera-people')?.addEventListener('change',()=>{cameraLockedIds=new Set();cameraPersonPose?.reset();
 if(stream&&!practice)$('practice-message').textContent=cameraPeople()>1?`Đặt camera đủ xa để thấy toàn thân cả ${cameraPeople()} người.`:'Đứng đủ xa để thấy toàn thân.';});
updatePracticeCompareUI();
// Lựa chọn so sánh với video mẫu: chỉ hiện "cách so sánh" khi mẫu có nhiều người, chỉ hiện "người dẫn" khi theo người dẫn.
function referenceCountValue(){const v=$('group-reference-count').value;return v==='same'?Number($('group-expected').value):Number(v);}
function updateCompareUI(){
 const many=$('group-reference-count').value==='same'||referenceCountValue()>1;
 $('group-compare-field').hidden=!many;
 $('group-leader-row').hidden=!many||$('group-compare-mode').value!=='leader';
}
for(const id of ['group-reference-count','group-compare-mode','group-expected'])$(id)?.addEventListener('change',updateCompareUI);
updateCompareUI();
$('group-form').addEventListener('submit',async event=>{
 event.preventDefault();if(practice||busy)return;
 const sampleId=$('group-reference').value,file=$('group-file').files?.[0],groupName=$('group-name').value.trim();
 if(!file||!sampleId||!groupName)return toast('Chọn video mẫu, tên nhóm và video luyện tập.',true);
 if(!['video/mp4','video/webm'].includes(file.type))return toast('Chỉ hỗ trợ MP4 hoặc WebM.',true);
 if(file.size>VIDEO_LIMIT)return toast('Video học sinh không được vượt 500 MB.',true);
 {const refCount=referenceCountValue(),students=Number($('group-expected').value);
  if($('group-compare-mode').value==='formation'&&refCount>1&&students>refCount)
   return toast(`Video mẫu có ${refCount} người nhưng nhóm học sinh có ${students} người: không thể ghép theo đội hình. Hãy chọn “Cả nhóm theo một người mẫu dẫn”.`,true);}
 groupAnalysing=true;
 const max=Number($('group-duration').value),model=groupQualitySelect.value,
  mode=groupPipelineSelect.value,expectedCount=Number($('group-expected').value),
  referenceSetting=$('group-reference-count').value,
  referenceCount=referenceSetting==='same'?expectedCount:Number(referenceSetting),
  compareMode=$('group-compare-mode').value,leaderRule=$('group-leader').value,mirror=$('group-mirror').checked,
  progress=$('group-progress'),btn=$('group-submit');btn.disabled=true;
 let video=null,url=null,engine=null;
 try{
  progress.textContent='Đang tải mô hình và phân tích video mẫu…';
  if(mode==='hybrid'){
   progress.textContent='Đang tải bộ phát hiện người và mô hình khung xương '+model.toUpperCase()+'…';
   engine=new BrowserPersonPose({modelURL:MODEL_URLS[model],expected:expectedCount});await engine.init();
  }
  progress.textContent='Đang so khớp âm nhạc để tự căn chỉnh thời gian…';
  const referenceBlob=await sampleBlob(sampleId);
  let sync=await alignVideoMusic(referenceBlob,file);
  const identicalTest=sync.method==='identical-file';
  // Tệp video giống hệt nhau: dùng cùng một lần nhận diện làm phép thử đối chứng.
  // Tránh hai lượt suy luận chọn người/khung khác nhau rồi báo sai lệch giả.
  // Video mẫu đọc theo SỐ NGƯỜI CỦA VIDEO MẪU, không ép tìm đủ số học sinh (tránh bắt nhầm hình người trên phông).
  let refs=identicalTest?null:await referenceFrames(sampleId,max,p=>progress.textContent='Video mẫu '+Math.round(p*100)+'%',model,engine,referenceCount);
  // Không mang ID/trạng thái từ video mẫu sang video học sinh.
  if(engine)engine.reset();else await freshPoseForVideo(model);
  video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='auto';
  url=URL.createObjectURL(file);video.src=url;busy=true;updatePracticeButton();
  const frames=await readFrames(video,max,max<=60?2:1,p=>progress.textContent='Video nhóm '+Math.round(p*100)+'%',engine,expectedCount);
  if(identicalTest){
   refs=frames.filter(f=>f.poses?.length).map(f=>({t:f.t,pts:f.poses[0],poses:f.poses.slice(0,4),
    ...(Array.isArray(f.trackIds)?{trackIds:f.trackIds.slice(0,4)}:{})}));
  }
  // Chọn người mẫu dẫn / đối xứng gương. Tạo bản mới, không sửa khung mẫu trong bộ nhớ đệm.
  const prepared=prepareReference(refs,{mode:referenceCount>1?compareMode:'formation',leader:leaderRule,mirror});
  refs=prepared.frames;
  if(refs.length<4)throw Error('Không giữ được người mẫu dẫn đủ lâu trong video mẫu. Thử chọn người dẫn theo vị trí khác hoặc kiểm tra số người trong video mẫu.');
  const sourceVideoDurationSec=video.duration;
  const analyzedDurationSec=Math.min(max,video.duration);
  // Khi không có mốc nhạc đủ chắc chắn, chỉ đề xuất mốc chuyển động, KHÔNG tự áp dụng.
  if(sync.mode!=='auto'){
   const suggestion=suggestMotionOffset(frames,refs,{expectedCount});
   if(suggestion?.confident)sync={...sync,suggestedOffsetSec:suggestion.offsetSec,
    details:sync.details+' Có gợi ý thời gian từ chuyển động (cần xác nhận).'};
  }
  const summary=analyseGroup(frames,refs,{threshold:REVIEW_THRESHOLD,expectedCount,sync,analyzedDurationSec,sourceVideoDurationSec,alignment:'dtw'});
  if(!summary.group.totalFrames||!summary.group.maxDetected)throw Error('AI chưa nhận diện được tư thế nào trong video.');
  const sample=library.find(x=>x.id===sampleId);
  const report={reportId:uuid(),title:groupName,sampleTitle:sample?.title||'',sampleId,kind:'Phân tích nhóm',date:freshTime(),
   group:{...summary.group,model,mode,method:mode==='hybrid'?'EfficientDet-Lite0 + cropped Pose 33':'Pose toàn cảnh',
    referenceSetting,...prepared.info,
    rawExtraFrames:frames.filter(f=>(f.rawDetectedCount??f.poses.length)>expectedCount).length,
    recoveredFrames:frames.filter(f=>(f.recoveredPeople||0)>0).length,
    discardedFrames:frames.filter(f=>(f.discardedBoxes||0)>0).length,
    ambiguousTrackFrames:frames.filter(f=>(f.ambiguousMatches||0)>0).length},
   flags:summary.flags,events:summary.events,timeline:summary.timeline,sync,selfTest:identicalTest,
   frames:compactFrames(frames),referenceFrames:compactRefs(refs),videoExt:null};
  report.advice=makeAdvice(report);pendingVideo=file;setReport(report,file);progress.textContent='Đã phân tích xong. Xem Báo cáo kết quả.';
  showPage('report');showReportTab('current');toast('Đã có kết quả phân tích nhóm.');
 }catch(e){progress.textContent='Lỗi: '+e.message;toast(e.message,true);}
 finally{
  engine?.close();busy=false;groupAnalysing=false;btn.disabled=false;updatePracticeButton();
  if(video){video.removeAttribute('src');video.load();}if(url)URL.revokeObjectURL(url);
 }
});

function cellDisplay(v){return v===null||v===undefined?'—':String(v);}
function addMetric(container,label,value){const box=document.createElement('div'),small=document.createElement('small'),strong=document.createElement('strong');
 small.textContent=label;strong.textContent=cellDisplay(value);box.append(small,strong);container.append(box);}
function movementEvents(report){return report.kind==='Phân tích nhóm'&&report.sync?.mode==='unverified'?[]:(report.events||[]).filter(event=>event.code==='pose'||event.code==='timing');}
function renderSyncStatus(report){
 const tools=$('sync-tools');if(!tools)return;
 const isGroup=report.kind==='Phân tích nhóm';tools.hidden=!isGroup;
 if(!isGroup)return;
 const sync=report.sync||{mode:'unverified',offsetSec:0,details:'Báo cáo cũ chưa có đồng bộ âm nhạc.'};
 const status=$('sync-status'),offset=Number(sync.offsetSec)||0;
 if(sync.method==='camera')status.textContent='Luyện tập trực tiếp bằng camera: video mẫu và camera chạy cùng lúc (lệch 0,0 giây). Có thể chỉnh mốc nếu học sinh phản ứng chậm.';
 else if(sync.method==='identical-file')status.textContent='Hai tệp video giống hệt từng byte · mốc lệch 0,0 giây. Đây là phép thử đối chứng bộ AI, không phải đánh giá học sinh.';
 else if(sync.mode==='auto')status.textContent=`Đã tự đồng bộ theo nhạc · lệch ${offset>=0?'+':''}${offset.toFixed(1)} giây (độ tin cậy ước lượng ${Math.round((sync.confidence||0)*100)}%).`;
 else if(sync.mode==='manual')status.textContent=`Đã dùng mốc thời gian do giáo viên xác nhận · lệch ${offset>=0?'+':''}${offset.toFixed(1)} giây.`;
 else status.textContent=`Chưa tự đồng bộ được nhạc. Điểm và mốc sai lệch cần được kiểm tra thủ công. ${sync.details||''}`;
 $('sync-offset').value=String(sync.mode==='unverified'?(sync.suggestedOffsetSec??0):offset);
}
function refreshReportSummary(report){
 const g=report.group||{},tracking=$('tracking-info');
 $('metric-score').textContent=g.score==null?'—':g.score+'/100';
 $('metric-coverage').textContent=cellDisplay(g.coverage)+'%';
 $('metric-flags').textContent=String(movementEvents(report).length);
 $('metric-accuracy').textContent=cellDisplay(g.accuracy);
 $('metric-stability').textContent=cellDisplay(g.stability);
 $('metric-synchrony').textContent=cellDisplay(g.synchrony);
 if($('metric-timing'))$('metric-timing').textContent=cellDisplay(g.timing);
 tracking.replaceChildren();
 addMetric(tracking,'Khung đủ dữ liệu',`${g.validFrames??0}/${g.totalFrames??0}`);
 // Không hiển thị detectionCoverage cũ dưới tên “Tỷ lệ tracking”:
 // detectionCoverage chỉ đo đúng số người, không đo thời lượng có khung xương.
 const trackingValue=Number.isFinite(g.trackingCoveragePct)?`${g.trackingCoveragePct}%`:'—';
 addMetric(tracking,'Tỷ lệ tracking',trackingValue);
 if(g.compareMode)addMetric(tracking,'So sánh với mẫu',describeComparison(g));
 if(g.excluded&&Object.values(g.excluded).some(n=>n>0)){
  const x=g.excluded,parts=[['thiếu người',x.count],['chưa chắc đúng người',x.uncertain],['thiếu khớp để so',x.joints],['thiếu khung mẫu',x.reference]].filter(p=>p[1]>0);
  addMetric(tracking,'Khung không chấm được',parts.map(p=>`${p[0]} ${p[1]}`).join(' · '));
  tracking.lastElementChild.querySelector('strong').className='smaller';
 }
 if(Number.isFinite(g.recoveredFrames)&&g.recoveredFrames>0)addMetric(tracking,'Khung AI tìm lại người bị bỏ sót',g.recoveredFrames);
 if(g.alignment==='dtw'){
  addMetric(tracking,'Lệch nhịp trung bình',Number.isFinite(g.meanLagSec)?lagText(g.meanLagSec):'—');
  addMetric(tracking,'Chính xác nếu không bù nhịp',g.strictAccuracy);
 }
 renderScoreTimeline($('score-timeline'),{timeline:report.timeline,events:report.kind==='Phân tích nhóm'&&report.sync?.mode==='unverified'?[]:report.events,
  threshold:REVIEW_THRESHOLD,onSeek:seekReviewTo});
 const trackingCard=tracking.lastElementChild;
 if(g.fullVideoAnalyzed===false&&trackingCard?.firstElementChild)
  trackingCard.firstElementChild.textContent='Tỷ lệ tracking (đoạn đã phân tích)';
 if(trackingCard&&Number.isFinite(g.trackingDurationSec)){
  const analyzed=g.analyzedDurationSec??0,source=g.sourceVideoDurationSec??analyzed;
  trackingCard.title=`AI theo dõi ${g.trackingDurationSec}/${analyzed} giây đã phân tích`+
    (g.fullVideoAnalyzed===false?`; video gốc ${source} giây (chưa phân tích toàn bộ)`:'.')+
    ' Khớp xám được tính nếu vẫn có khung xương đo được; không đồng nghĩa đủ tin cậy chấm điểm.';
 }
 renderAdvice(report);renderEvents(report);renderSyncStatus(report);
}
let reviewPlaybackLinked=false;
function updateReviewSyncButton(){
 const btn=$('review-sync');if(btn)btn.textContent=reviewPlaybackLinked?'Tắt đồng bộ phát lại':'Bật đồng bộ phát lại';
}
function setReport(report,file){latestReport=report;
 // Báo cáo cũ (chưa có dữ liệu biểu đồ): dựng lại từ khung xương đã lưu, chỉ để hiển thị.
 if((!Array.isArray(report.timeline)||!report.group?.excluded)&&report.kind==='Phân tích nhóm'&&Array.isArray(report.frames)&&Array.isArray(report.referenceFrames)){
  try{const re=analyseGroup(report.frames,report.referenceFrames,{expectedCount:report.group?.expectedCount,threshold:REVIEW_THRESHOLD,
   sync:report.sync,alignment:report.group?.alignment==='dtw'?'dtw':'time'});
   if(!Array.isArray(report.timeline))report.timeline=re.timeline;
   if(report.group&&!report.group.excluded){report.group.excluded=re.group.excluded;report.advice=makeAdvice(report);}
  }catch{if(!Array.isArray(report.timeline))report.timeline=[];}
 }
 reviewPlaybackLinked=report.kind==='Phân tích nhóm'&&['auto','manual'].includes(report.sync?.mode);
 updateReviewSyncButton();
 if(file)pendingVideo=file;
 $('report-empty').hidden=true;$('report-area').hidden=false;
 $('report-title').textContent=report.title;$('report-time').textContent=new Date(report.date).toLocaleString('vi-VN');
 refreshReportSummary(report);
 setReviewReference(report.sampleId);
 $('save-session-status').textContent=report.saved?'Buổi tập đã lưu trong R2.':recordFinalizing?'Đang hoàn tất ghi video camera…':'Chưa lưu buổi tập này vào R2.';
 $('save-session').disabled=!!report.saved||recordFinalizing;$('session-rights').checked=false;
 if(file){openReviewBlob(file);}else{closeReviewBlob();$('review-empty').hidden=false;$('review-status').textContent='CHƯA CÓ VIDEO';}
}
$('sync-apply').onclick=()=>{
 const report=latestReport;if(!report||report.kind!=='Phân tích nhóm')return;
 const offset=Number($('sync-offset').value);
 if(!Number.isFinite(offset)||Math.abs(offset)>120)return toast('Mốc lệch phải trong khoảng -120 đến +120 giây.',true);
 if(!Array.isArray(report.frames)||!Array.isArray(report.referenceFrames)||report.frames.length<2)
  return toast('Báo cáo thiếu dữ liệu khung xương để tính lại.',true);
 const sync={mode:'manual',method:'teacher',offsetSec:offset,confidence:1,details:'Mốc được giáo viên xác nhận.'};
 const previous=report.group||{};
 const summary=analyseGroup(report.frames,report.referenceFrames,{expectedCount:previous.expectedCount,
  threshold:REVIEW_THRESHOLD,sync,analyzedDurationSec:previous.analyzedDurationSec,
  sourceVideoDurationSec:previous.sourceVideoDurationSec,alignment:'dtw'});
 report.group={...previous,...summary.group};
 report.events=summary.events;report.timeline=summary.timeline;report.flags=summary.flags;report.sync=sync;
 report.advice=makeAdvice(report);
 reviewPlaybackLinked=true;updateReviewSyncButton();
 refreshReportSummary(report);
 syncReviewPlayback(true);
 if(report.saved)toast('Đã tính lại để xem; báo cáo đã lưu trong R2 chưa được thay đổi.');
 else toast('Đã áp dụng mốc thời gian và tính lại điểm nhóm.');
};

// Nhận xét theo văn phong "chuyên gia": kết quả tổng hợp + nhận xét chi tiết + hướng dẫn cải thiện + thang điểm.
// Văn bản được tạo từ số liệu đo được (không gọi AI bên ngoài); mọi chữ hiển thị bằng textContent.
function renderAdvice(report){const root=$('advice-items');root.replaceChildren();
 if(!report.adviceMeta)makeAdvice(report);
 const fb=richFeedback(report,report.adviceMeta||{});
 const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
 let summary=$('ai-grade-summary');
 if(!summary){summary=make('section','ai-grade-summary');summary.id='ai-grade-summary';root.before(summary);}
 summary.replaceChildren();
 const g=report.group||{};
 // 0) Báo cáo phân tích hiệu suất: điểm tổng thể + thẻ chỉ số
 const perf=make('div','ai-perf');
 perf.append(make('h3','ai-perf-title','🎯 Báo Cáo Phân Tích Hiệu Suất'));
 const hero=make('div','ai-perf-hero');
 const ring=make('div','ai-perf-ring');ring.append(make('strong','',fb.score??'—'),make('span','','ĐIỂM TỔNG THỂ'));
 hero.append(ring,make('span','ai-perf-pill tone-'+(fb.tier?.tone||'none'),fb.grade?fb.grade.label:'Chưa đủ dữ liệu'));
 perf.append(hero);
 const cards=make('div','ai-perf-cards');
 const num=v=>typeof v==='number'&&Number.isFinite(v);
 const metricCards=[['⏱️','ĐỘ KHỚP NHỊP','(TIMING)',g.timing],['🎯','ĐỘ CHÍNH XÁC','(ACCURACY)',g.accuracy],
  ['📊','ĐỘ ỔN ĐỊNH','(CONSISTENCY)',g.stability],...((g.expectedCount||1)>1?[['👥','ĐỘ ĐỒNG ĐỀU','(SYNCHRONY)',g.synchrony]]:[])].filter(m=>num(m[3]));
 for(const [icon,name,en,v] of metricCards){const c=make('div','ai-perf-card');
  c.append(make('small','',`${icon} ${name}`),make('small','ai-perf-en',en),make('strong','',Number(v).toFixed(1).replace(/\.0$/,'')));
  const bar=make('div','ai-perf-bar');const fill=make('i');fill.style.width=Math.max(0,Math.min(100,v))+'%';bar.append(fill);c.append(bar);cards.append(c);}
 if(metricCards.length)perf.append(cards);
 summary.append(perf);
 // 1) Kết quả tổng hợp
 const resultBox=make('div','ai-result-box');
 resultBox.append(make('h3','ai-result-title','🎯 Kết quả tổng hợp'));
 const top=make('div','ai-result');
 const left=make('div','ai-result-left');
 const disc=make('div','ai-grade-disc tone-'+(fb.tier?.tone||'none'));
 disc.append(make('span','ai-grade-icon',fb.tier?.icon||'📊'),make('strong','',fb.score??'—'));
 const discWrap=make('div','ai-disc-wrap');discWrap.append(disc,make('span','ai-grade-label',fb.discLabel||(fb.grade?fb.grade.label:'Chưa đủ dữ liệu')));
 const formula=make('div','ai-formula');formula.append(make('strong','','Công thức tính điểm'));
 for(const line of fb.formula)formula.append(make('span','',line));
 left.append(discWrap,formula);
 const expert=make('div','ai-expert');expert.append(make('h4','','Nhận xét từ chuyên gia AI'));
 const bubble=make('div','ai-expert-text');
 bubble.append(make('p','',fb.greeting),make('p','',fb.intro));
 if(fb.bullets.length){const ul=make('ul');for(const b of fb.bullets){const li=make('li');li.append(document.createTextNode(`${b.label}${b.value?': '+b.value+'/100':''} - ${b.text}`));ul.append(li);}bubble.append(ul);}
 if(fb.overview)bubble.append(make('p','',fb.overview));else bubble.append(make('p','',fb.closing));
 if(fb.tips?.length){bubble.append(make('p','',fb.tipsIntro));const ol=make('ol');for(const t of fb.tips)ol.append(make('li','',t));bubble.append(ol);}
 if(fb.coverageNote)bubble.append(make('p','ai-expert-note',fb.coverageNote));
 if(fb.signoff)bubble.append(make('p','',fb.signoff));
 expert.append(bubble);top.append(left,expert);resultBox.append(top);summary.append(resultBox);
 // 2) Nhận xét & hướng dẫn cải thiện
 const improve=make('div','ai-improve');improve.append(make('h3','ai-improve-title','💡 Nhận xét & hướng dẫn cải thiện'));
 improve.append(make('p','ai-improve-headline',`${fb.improvement.icon} ${fb.improvement.headline}`));
 for(const line of fb.improvement.lines)improve.append(make('p','ai-improve-line',line));
 if(!fb.tips?.length&&fb.improvement.steps.length){const ol=make('ol','ai-steps');for(const st of fb.improvement.steps)ol.append(make('li','',st));improve.append(make('strong','ai-steps-title','Bài tập gợi ý cho buổi sau:'),ol);}
 summary.append(improve);
 // 3) Thang điểm đánh giá
 const scale=make('div','ai-scale');scale.append(make('h3','ai-scale-title','Thang điểm đánh giá'));
 for(const t of SCALE){const card=make('div','ai-scale-item tone-'+t.tone+(fb.grade?.label===t.label?' active':''));
  const head=make('div','ai-scale-head');head.append(make('span','ai-scale-icon',t.icon),make('strong','',t.label),make('small','',t.range));
  card.append(head,make('p','',t.desc));scale.append(card);}
 summary.append(scale);
 summary.append(make('p','hint ai-note','Nhận xét được tạo tự động từ số liệu khung xương đo được; đây là gợi ý tham khảo, giáo viên vẫn là người đánh giá cuối cùng về kỹ thuật và biểu cảm.'));
 // 4) Lưu ý thêm về dữ liệu (giữ các lời khuyên kỹ thuật hiện có)
 const prior=Array.isArray(report.advice)?report.advice:makeAdvice(report);
 const notes=prior.filter(x=>!['Nhận xét tổng quan','Chưa đủ dữ liệu để kết luận','Bài tập đề xuất'].includes(x.title)&&!String(x.title).startsWith('Vùng tư thế cần tập thêm'));
 if(notes.length)root.append(make('h3','ai-section-title ai-notes-title','📝 Lưu ý thêm'));
 for(const item of notes){const box=make('div','advice-item');
  const details=make('div');details.append(make('strong','',item.title),make('p','',item.text));box.append(make('span','emoji','✦'),details);root.append(box);}
}
function seekReviewTo(t){
 const v=$('review-video');if(!v.src)return toast('Cần tải video buổi tập để tua tới thời điểm này.',true);
 v.currentTime=Math.max(0,Number(t)||0);v.pause();
 if(latestReport)$('review-reference').currentTime=Math.max(0,referenceTime(Number(t)||0,latestReport.sync));
}
function renderEvents(report){const root=$('review-events');root.replaceChildren();
 const events=movementEvents(report).slice(0,70);
 if(!events.length){const p=document.createElement('p');p.className='hint';p.textContent=report.sync?.mode==='unverified'?'Chưa xác minh được thời điểm nhạc. Hãy điều chỉnh mốc thời gian để xem động tác cần luyện lại.':'Chưa tìm thấy đoạn sai lệch động tác liên tiếp đủ tin cậy; không có nghĩa mọi động tác đều đúng.';root.append(p);return;}
 for(const event of events){const btn=document.createElement('button');btn.className='event-item';
  const text=document.createElement('span');text.textContent=event.label;
  const time=document.createElement('small');time.textContent=event.time||Number(event.start||0).toFixed(1)+' giây';
  btn.append(text,time);btn.onclick=()=>{const v=$('review-video');if(!v.src)return toast('Cần tải video buổi tập để tua tới thời điểm này.',true);
   v.currentTime=Math.max(0,Number(event.start)||0);v.pause();$('review-reference').currentTime=Math.max(0,referenceTime(Number(event.start)||0,report.sync));};root.append(btn);}
}
function closeReviewBlob(){if(reviewUrl){URL.revokeObjectURL(reviewUrl);reviewUrl=null;}
 $('review-video').pause();$('review-video').removeAttribute('src');$('review-video').load();lastFrameIndex=-1;}
function openReviewBlob(blob){closeReviewBlob();reviewUrl=URL.createObjectURL(blob);$('review-video').src=reviewUrl;
 $('review-empty').hidden=true;$('review-status').textContent='SẴN SÀNG XEM LẠI';}
function setReviewReference(sampleId){const v=$('review-reference');v.pause();v.removeAttribute('src');v.load();
 const sample=library.find(x=>x.id===sampleId);if(sample){v.src=videoURL(sample);v.muted=true;$('review-reference-empty').hidden=true;}
 else $('review-reference-empty').hidden=false;}
function nearestFrame(frames,t){if(!frames?.length)return null;
 let lo=0,hi=frames.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(frames[mid].t<t)lo=mid+1;else hi=mid;}
 const a=frames[lo],b=frames[Math.max(0,lo-1)];const out=Math.abs(a.t-t)<Math.abs(b.t-t)?a:b;
 return Math.abs(out.t-t)>.65?null:out;}
let referencePlayPending=false;
/** Keep reference video following the student video's clock; do not chase uncertain offsets. */
function syncReviewPlayback(force=false){
 const student=$('review-video'),reference=$('review-reference'),report=latestReport;
 if(!reviewPlaybackLinked||!report||report.kind!=='Phân tích nhóm'||!student.src||!reference.src||reference.readyState<1)return;
 const plan=playbackTarget(student.currentTime,report.sync,reference.duration,!student.paused&&!student.ended);
 if(!plan.verified){reference.pause();return;}
 const adjust=playbackAdjustment(reference.currentTime,plan.target,{playing:plan.shouldPlay,force});
 if(adjust.seek&&!reference.seeking){try{reference.currentTime=adjust.to;}catch{}}
 try{reference.playbackRate=adjust.rate;}catch{}
 if(!plan.shouldPlay){reference.pause();return;}
 if(reference.paused&&reference.readyState>=2&&!referencePlayPending){
  reference.muted=true; // Student sound is the only audio; avoid an echo of the same music.
  referencePlayPending=true;
  reference.play().catch(()=>{}).finally(()=>{referencePlayPending=false;});
 }
}
for(const name of ['play','pause','seeked','loadedmetadata'])
 $('review-video').addEventListener(name,()=>syncReviewPlayback(name!=='play'));
$('review-reference').addEventListener('loadedmetadata',()=>{ $('review-reference').muted=true;syncReviewPlayback(true);});
function reviewLoop(){requestAnimationFrame(reviewLoop);
 syncReviewPlayback();
 const report=latestReport,v=$('review-video');if(!report||!showSkeleton||!v.videoWidth||!v.src)return;
 const ready=prepCanvas($('review-canvas'));if(!ready)return;
 const frame=nearestFrame(report.frames,v.currentTime);if(!frame)return;
 const reference=referenceFor(report,v.currentTime);const rect=fit(ready.w,ready.h,v.videoWidth,v.videoHeight);
 const g=report.group||{},countOk=g.expectedCount&&frame.poses.length===g.expectedCount;
 const matches=matchGroupPoses(reference?.poses?.length?reference.poses:(reference?.pts?[reference.pts]:[]),frame.poses);
 for(let k=0;k<frame.poses.length;k++){
  const pose=frame.poses[k],refIndex=matches[k]?.referenceIndex??0;
  const referencePose=reference?.poses?.[refIndex]||reference?.pts;
  const eligible=!!referencePose&&!!countOk&&visibilityRatio(pose)>=.50;
  // Hình hiển thị có thể giữ điểm mất dấu ngắn; điểm số vẫn dựa trên dữ liệu THÔ trong báo cáo.
  const display=displayPoseForFrame(report.frames,frame,k,1.15);
  drawPose(ready.ctx,display,rect,referencePose,eligible,pose);
  // Track ID is a temporary technical label, not a student's identity.
  const box=frame.trackBoxes?.[k];
  if(box&&Number.isFinite(box.x)&&Number.isFinite(box.w)){
   ready.ctx.save();ready.ctx.strokeStyle='rgba(90,195,222,.82)';ready.ctx.lineWidth=1.5;
   ready.ctx.strokeRect(rect.x+box.x*rect.w,rect.y+box.y*rect.h,box.w*rect.w,box.h*rect.h);
   if(frame.trackIds?.[k]!==undefined){
    ready.ctx.font='12px sans-serif';ready.ctx.fillStyle='#c4f2ff';
    ready.ctx.fillText('T'+frame.trackIds[k],rect.x+box.x*rect.w+3,Math.max(13,rect.y+box.y*rect.h-5));
   }
   ready.ctx.restore();
  }
 }
}
requestAnimationFrame(reviewLoop);
$('review-clear').onclick=()=>{showSkeleton=!showSkeleton;$('review-clear').textContent=showSkeleton?'Ẩn đường khung xương':'Hiện đường khung xương';
 if(!showSkeleton){const view=prepCanvas($('review-canvas'));if(view)view.ctx.clearRect(0,0,view.w,view.h);}};
$('review-sync').onclick=()=>{const v=$('review-video'),ref=$('review-reference');if(!v.src||!ref.src)return;
 if(!latestReport?.sync||latestReport.sync.mode==='unverified')
  return toast('Chưa có mốc đồng bộ đáng tin cậy. Vui lòng xác nhận mốc thủ công.',true);
 reviewPlaybackLinked=!reviewPlaybackLinked;updateReviewSyncButton();
 if(reviewPlaybackLinked){syncReviewPlayback(true);toast('Hai video đang phát, tạm dừng và tua đồng bộ.');}
 else {ref.pause();ref.playbackRate=1;toast('Đã tắt liên kết. Có thể phát/tua riêng video mẫu.');}
};

function exportBlob(data,name,type){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');
 a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),6000);}
function csv(value){const txt=String(value??''),safe=/^[\s]*[=+@-]/.test(txt)?"'"+txt:txt;return '"'+safe.replaceAll('"','""')+'"';}
$('export-json').onclick=()=>{if(latestReport)exportBlob(JSON.stringify(latestReport,null,2),'vudieudisan-bao-cao.json','application/json');};
$('export-csv').onclick=()=>{
 if(!latestReport)return;const g=latestReport.group||{},fields=[
  ['Tên nhóm','Ngày','Bài mẫu','Điểm nhóm','Độ chính xác','Ổn định','Đồng đều','Bao phủ','Cảnh báo','Tin cậy','Lệch nhạc (giây)','Đồng bộ'],
  [latestReport.title,latestReport.date,latestReport.sampleTitle,g.score,g.accuracy,g.stability,g.synchrony,g.coverage,movementEvents(latestReport).length,g.reliability,latestReport.sync?.offsetSec??'',latestReport.sync?.mode||'cũ']];
 exportBlob('\uFEFF'+fields.map(row=>row.map(csv).join(',')).join('\r\n'),'vudieudisan-bao-cao.csv','text/csv;charset=utf-8');
};
$('print-report').onclick=()=>window.print();

$('save-session').onclick=async()=>{
 if(!latestReport)return;
 if(recordFinalizing)return toast('Đang hoàn tất ghi video camera, chưa thể lưu.',true);
 if(!adminKey)return toast('Đăng nhập Quyền giáo viên trước khi lưu.',true);
 if(!$('session-rights').checked)return toast('Bạn cần xác nhận quyền lưu video buổi tập.',true);
 if(latestReport.saved)return toast('Báo cáo này đã lưu rồi.');
 const button=$('save-session'),status=$('save-session-status');button.disabled=true;
 let uploaded=false;
 try{
  if(pendingVideo){
   if(pendingVideo.size>VIDEO_LIMIT)throw Error('Video vượt giới hạn 500 MB mỗi file.');
   if(!['video/mp4','video/webm'].includes(pendingVideo.type))throw Error('Video cần là MP4 hoặc WebM.');
   await uploadR2InParts(pendingVideo,{kind:'session',reportId:latestReport.reportId},text=>status.textContent=text);
   uploaded=true;
  }
  status.textContent='Đang lưu dữ liệu khung xương và báo cáo…';
  const stored={...latestReport,videoExt:pendingVideo?(pendingVideo.type==='video/mp4'?'mp4':'webm'):null};
  await api('/api/sessions',{method:'POST',headers:authHeaders({'Content-Type':'application/json'}),body:JSON.stringify(stored)});
  latestReport={...stored,saved:true};status.textContent=pendingVideo?'Đã lưu video và báo cáo online trong R2.':'Đã lưu báo cáo online vào R2 (không có video).';
  toast('Đã lưu buổi tập vào lịch sử R2.');
 }catch(e){status.textContent='Không lưu được: '+e.message;toast(e.message,true);
  // Best-effort cleanup avoids orphaned recordings if report write failed.
  if(uploaded)try{await api('/api/sessions/video/'+latestReport.reportId,{method:'DELETE',headers:authHeaders()});}catch{}
 }finally{button.disabled=!!latestReport?.saved;}
};

function renderHistory(){const root=$('history-list');root.replaceChildren();
 if(!adminKey){$('history-status').textContent='Mở Quyền giáo viên ở góc trên để xem video và lịch sử riêng tư.';return;}
 $('history-status').textContent=`Đã tìm thấy ${history.length} báo cáo trên R2.`;
 if(!history.length){const p=document.createElement('p');p.className='hint';p.textContent='Chưa có buổi tập nào được lưu vào R2.';root.append(p);return;}
 for(const item of history){
  const row=document.createElement('div');row.className='history-row';
  const details=document.createElement('div');details.className='details';
  const name=document.createElement('strong');name.textContent=item.title;
  const note=document.createElement('p');note.textContent=[item.sampleTitle,new Date(item.date).toLocaleString('vi-VN'),item.hasVideo?'Có video':'Chỉ báo cáo'].filter(Boolean).join(' · ');
  details.append(name,note);
  const score=document.createElement('div');score.className='score';score.textContent=item.score===null?'—':item.score+'/100';
  const open=document.createElement('button');open.className='mini';open.textContent='Xem lại';
  open.onclick=()=>openHistory(item.reportId);
  const del=document.createElement('button');del.className='mini remove';del.textContent='Xóa';
  del.onclick=async()=>{
   if(!confirm('Xóa vĩnh viễn video và báo cáo buổi tập này trên R2?'))return;
   try{await api('/api/sessions/'+item.reportId,{method:'DELETE',headers:authHeaders()});await loadHistory();toast('Đã xóa buổi tập.');}
   catch(e){toast(e.message,true);}
  };
  row.append(details,score,open,del);root.append(row);
 }
}
async function loadHistory(){if(!adminKey){renderHistory();return;}
 $('history-status').textContent='Đang đọc lịch sử từ R2…';
 try{const out=await api('/api/sessions',{headers:authHeaders()});history=out.sessions||[];renderHistory();}
 catch(e){$('history-status').textContent='Lỗi: '+e.message;toast(e.message,true);}
}
$('history-refresh').onclick=loadHistory;
async function openHistory(id){
 if(!adminKey)return toast('Cần quyền giáo viên để xem video này.',true);
 toast('Đang tải báo cáo buổi tập…');
 try{
  const report=await api('/api/sessions/'+id,{headers:authHeaders()});
  // A saved R2 report contains the exact sampled skeletons; no need to rerun a model on opening.
  pendingVideo=null;report.saved=true;setReport(report,null);
  if(report.videoExt){$('review-status').textContent='ĐANG TẢI VIDEO RIÊNG TƯ';
   const r=await fetch('/api/sessions/video/'+id,{headers:authHeaders(),cache:'no-store'});
   if(!r.ok){let reason='HTTP '+r.status;try{reason=(await r.json()).error||reason;}catch{}throw Error(reason);}
   const blob=await r.blob();openReviewBlob(blob);}
  showPage('report');showReportTab('current');toast('Đã mở báo cáo từ lịch sử online.');
 }catch(e){toast('Không thể mở lịch sử: '+e.message,true);}
}
$('history-export').onclick=()=>{
 if(!history.length)return toast('Chưa có danh sách lịch sử.',true);
 const data=[['Ngày','Buổi tập','Bài múa mẫu','Điểm','Độ bao phủ','Có video'],
  ...history.map(x=>[x.date,x.title,x.sampleTitle,x.score,x.coverage,x.hasVideo?'Có':'Không'])];
 exportBlob('\uFEFF'+data.map(r=>r.map(csv).join(',')).join('\r\n'),'vudieudisan-lich-su.csv','text/csv;charset=utf-8');
};
loadLibrary();renderHistory();news.load();


// Video biểu diễn công khai trong trang Giới thiệu, lưu độc lập dưới intro/ trên R2.
// Không sử dụng API sessions/ để tránh lộ video luyện tập riêng tư của học sinh.
const INTRO_VIDEO_LIMIT=80*1024*1024;
async function loadIntroVideo(){
  const video=$('intro-mv-video'),placeholder=$('intro-mv-placeholder'),status=$('intro-mv-status');
  if(!video||!placeholder)return;
  try{
    const response=await fetch('/api/intro/video',{method:'HEAD',cache:'no-store'});
    if(response.ok){
      video.src='/api/intro/video?v='+Date.now();
      video.hidden=false;placeholder.hidden=true;
      if(status)status.textContent='Video đã được lưu trên R2 và đang hiển thị công khai.';
    }else{
      video.pause();video.removeAttribute('src');video.load();video.hidden=true;placeholder.hidden=false;
      placeholder.textContent=response.status===404?'Video biểu diễn sẽ xuất hiện ở đây sau khi được tải lên hệ thống.':`Chưa thể tải video từ R2 (HTTP ${response.status}).`;
    }
  }catch(e){video.hidden=true;placeholder.hidden=false;placeholder.textContent='Chưa thể kết nối kho video giới thiệu.';}
}
$('intro-mv-form')?.addEventListener('submit',async event=>{
  event.preventDefault();
  const file=$('intro-mv-file').files?.[0],status=$('intro-mv-status'),button=$('intro-mv-submit');
  if(!file)return;
  if(!/\.mp4$/i.test(file.name)||!file.size||file.size>INTRO_VIDEO_LIMIT){
    status.textContent='Hãy chọn video .mp4 không quá 80 MB.';return;
  }
  if(!adminKey){status.textContent='Hãy xác minh trong mục Quyền giáo viên ở góc trên trước khi tải video.';return;}
  if(!confirm('Video này sẽ hiển thị công khai cho mọi người truy cập trang Giới thiệu. Bạn xác nhận tiếp tục?'))return;
  button.disabled=true;status.textContent='Đang tải MV lên R2…';
  try{
    await api('/api/intro/video',{method:'POST',headers:authHeaders({'Content-Type':'video/mp4'}),body:file});
    status.textContent='Đã tải video lên R2 thành công.';event.target.reset();
    await loadIntroVideo();toast('Đã cập nhật video giới thiệu.');
    $('intro-mv-admin').open=false;
  }catch(e){status.textContent='Không thể tải video: '+e.message;toast(e.message,true);}
  finally{button.disabled=false;}
});
loadIntroVideo();
