// Chỉ xếp loại theo điểm số đã tính; KHÔNG kết luận khi hệ thống thiếu dữ liệu.
import {lagText} from './score-timeline.mjs';
export const TIERS=Object.freeze([
 {min:85,label:'Xuất sắc',desc:'Tư thế, độ ổn định và mức đồng đều được đánh giá tốt trên những đoạn đủ dữ liệu.'},
 {min:75,label:'Tốt',desc:'Bài múa có nhiều điểm thực hiện tốt, vẫn có các chi tiết cần điều chỉnh.'},
 {min:65,label:'Khá',desc:'Nhóm đã nắm được phần lớn động tác cơ bản, cần tăng tính chính xác và nhất quán.'},
 {min:50,label:'Đang phát triển',desc:'Nhóm đang hình thành kỹ năng; nên tách bài múa thành các đoạn ngắn để luyện.'},
 {min:0,label:'Cần cải thiện',desc:'Nên luyện kỹ lại tư thế, nhịp chuyển động và đối chiếu với video mẫu.'}
]);
const fmt=v=>Number(v).toFixed(1).replace(/\.0$/,'');
const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;
export function gradeFor(score){return valid(score)?TIERS.find(t=>score>=t.min):null;}
function metricStatement(label,value){
 if(!valid(value))return `${label}: chưa có đủ dữ liệu để đánh giá riêng chỉ số này.`;
 const x=fmt(value);
 if(value>=85)return `${label}: ${x}/100. Đây là điểm mạnh của buổi tập trên các khung hợp lệ; hãy duy trì kết quả và đối chiếu các đoạn bị cảnh báo.`;
 if(value>=75)return `${label}: ${x}/100. Nhóm đã thể hiện tương đối tốt; nên xem lại một số đoạn có sai lệch để tăng độ nhất quán.`;
 if(value>=65)return `${label}: ${x}/100. Nhóm đã thực hiện được phần cơ bản; nên luyện chậm các đoạn khó rồi tăng dần tốc độ.`;
 if(value>=50)return `${label}: ${x}/100. Cần luyện từng đoạn ngắn, chú ý kiểm soát góc và hướng chuyển động theo video mẫu.`;
 return `${label}: ${x}/100. Nên quay lại các động tác cơ bản, tập lần lượt từng bước trước khi ghép cả nhóm.`;
}
export function detailedFeedback(report){
 const g=report?.group||{},coverage=valid(g.coverage)?g.coverage:null;
 const grade=coverage===null||coverage<60?null:gradeFor(g.score);
 if(!grade)return {grade:null,sections:[
  {title:'Nhận xét tổng hợp — chưa thể xếp loại',text:'Hệ thống chưa có đủ dữ liệu đáng tin cậy để chấm điểm chung. Không nên kết luận nhóm múa tốt hay kém từ báo cáo này.'},
  {title:'Cách cải thiện dữ liệu phân tích',text:'Kiểm tra video mẫu và video học sinh có cùng đoạn động tác; giữ đủ cơ thể các thành viên trong khung, hạn chế che khuất, tăng ánh sáng và thiết lập đúng số người.'}
 ]};
 const sections=[
  {title:`Nhận xét tổng hợp — ${grade.label} (${fmt(g.score)}/100)`,text:`Nhóm được xếp mức ${grade.label.toLowerCase()} theo thang điểm tham khảo. ${grade.desc} ${coverage===null?'Chưa có tỷ lệ khung hình hợp lệ.':`AI chỉ đánh giá trên ${fmt(coverage)}% số khung hình đã lấy mẫu; kết quả không đại diện cho các đoạn thiếu dữ liệu.`}`},
  {title:'Độ chính xác tư thế',text:metricStatement('Độ chính xác',g.accuracy)},
  {title:'Độ ổn định chuyển động',text:metricStatement('Độ ổn định tham khảo',g.stability)},
  {title:'Mức độ đồng đều của nhóm',text:metricStatement('Độ đồng đều giữa các tư thế',g.synchrony)},
  ...(valid(g.timing)?[{title:'Độ khớp nhịp với video mẫu',text:metricStatement('Độ khớp nhịp',g.timing)+
   (Number.isFinite(g.meanLagSec)?` Trung bình nhóm ${lagText(g.meanLagSec)} so với mẫu.`:'')+
   (valid(g.strictAccuracy)&&valid(g.accuracy)&&g.accuracy-g.strictAccuracy>=5?` Nếu so đúng từng mốc thời gian (không bù nhịp), độ chính xác chỉ còn ${fmt(g.strictAccuracy)}/100: động tác phần lớn đúng nhưng thời điểm thực hiện còn lệch.`:'')}]:[])
 ];
 const metrics=[['độ chính xác tư thế',g.accuracy,'Đối chiếu độ cao tay, hướng vai, độ gập gối ở các mốc được đánh dấu; tập riêng đoạn lệch trước khi luyện cả bài.'],
  ['độ ổn định chuyển động',g.stability,'Luyện từng tổ hợp 4–8 nhịp ở tốc độ chậm, giữ tư thế kết thúc ổn định rồi ghép nối chuyển động.'],
  ['độ khớp nhịp với video mẫu',g.timing,'Tập cùng nhạc ở tốc độ chậm (khoảng 0,75×) rồi tăng dần; đếm nhịp to và chú ý thời điểm BẮT ĐẦU mỗi động tác theo mẫu.'],
  ['độ đồng đều giữa các thành viên',g.synchrony,'Cho nhóm tập cùng một đoạn ngắn, quan sát thời điểm nâng/hạ tay và chuyển trọng tâm; sau đó tăng tốc độ dần.']].filter(x=>valid(x[1]));
 if(metrics.length){const weakest=metrics.sort((a,b)=>a[1]-b[1])[0];sections.push({title:'Ưu tiên cải thiện trong buổi tập tiếp theo',text:`Chỉ số thấp nhất hiện là ${weakest[0]} (${fmt(weakest[1])}/100). ${weakest[2]}`});}
 if(coverage!==null&&coverage<85)sections.push({title:'Độ tin cậy của báo cáo',text:`Độ bao phủ chỉ ${fmt(coverage)}%. Cần xem lại các đoạn bị che khuất/mất khớp và kiểm tra thời lượng tương ứng của hai video. Không được coi những đoạn thiếu dữ liệu là động tác sai.`});
 sections.push({title:'Lời khuyên thực hành',text:'Giáo viên nên chọn 1–2 mốc sai lệch cụ thể trong phần phát lại khung xương xanh–đỏ, cho nhóm tập lặp lại từ 3–5 lần cùng góc quay, rồi phân tích lại để so sánh kết quả. Đánh giá về kỹ thuật múa, biểu cảm và giá trị nghệ thuật vẫn cần giáo viên xác nhận.'});
 return {grade,sections};
}

// ======================= Nhận xét chi tiết theo văn phong "chuyên gia" =======================
// Hoàn toàn dựa trên số liệu đã đo (không gọi AI bên ngoài). Chỉ nói những gì số liệu cho phép:
// không kết luận về biểu cảm, cảm xúc hay trang phục mà AI không đo được.
export const SCALE = Object.freeze([
 {label:'Xuất sắc',range:'85–100 điểm',icon:'🏆',tone:'excellent',desc:'Thực hiện động tác chuẩn xác, mượt mà và đồng bộ xuất sắc.'},
 {label:'Tốt',range:'75–84 điểm',icon:'⭐',tone:'good',desc:'Động tác chính xác, có một số điểm cần tinh chỉnh nhỏ.'},
 {label:'Khá',range:'65–74 điểm',icon:'👍',tone:'fair',desc:'Nắm được cơ bản, cần luyện tập thêm để hoàn thiện.'},
 {label:'Đang phát triển',range:'50–64 điểm',icon:'📈',tone:'growing',desc:'Đã bắt đầu làm quen, cần tập trung cải thiện kỹ thuật.'},
 {label:'Cần cải thiện',range:'Dưới 50 điểm',icon:'💪',tone:'weak',desc:'Cần học lại các động tác cơ bản và luyện tập nhiều hơn.'}
]);
const HEADLINES = {
 'Xuất sắc':'XUẤT SẮC – MÀN TRÌNH DIỄN RẤT ẤN TƯỢNG!',
 'Tốt':'TỐT – NỀN TẢNG ĐÃ VỮNG VÀNG!',
 'Khá':'KHÁ – BƯỚC ĐẦU RẤT KHÁ!',
 'Đang phát triển':'ĐANG PHÁT TRIỂN – ĐÃ CÓ TIẾN BỘ!',
 'Cần cải thiện':'CẦN CẢI THIỆN – ĐỪNG NẢN LÒNG!'
};
const DISC_LABEL = {'Xuất sắc':'Xuất sắc','Tốt':'Tốt','Khá':'Khá','Đang phát triển':'Cần luyện tập','Cần cải thiện':'Cần cố gắng'};
const band = v => v >= 85 ? 4 : v >= 75 ? 3 : v >= 65 ? 2 : v >= 50 ? 1 : 0;
const lagWords = s => !Number.isFinite(s) || Math.abs(s) < .15 ? 'gần như đúng nhịp' :
 (s > 0 ? 'chậm khoảng ' : 'nhanh khoảng ') + Math.abs(s).toFixed(1).replace('.', ',') + ' giây';
const lower = t => String(t || '').charAt(0).toLowerCase() + String(t || '').slice(1);

/** Công thức tính điểm đúng với cách báo cáo đã được chấm. */
export function scoreFormula(group = {}, individual = false) {
 if (individual) return ['Điểm = trung bình độ tương đồng tư thế', 'trên các khung đủ dữ liệu'];
 if (group.alignment === 'dtw' && valid(group.timing)) return ['Chính xác × 35%', 'Khớp nhịp × 15%', 'Ổn định × 25%', 'Đồng đều × 25%'];
 return ['Chính xác × 40%', 'Ổn định × 30%', 'Đồng đều × 30%'];
}

const METRIC_TEXT = {
 accuracy: [
  'Đây là điểm số còn thấp: nhiều tư thế (độ cao tay, hướng vai, độ gập gối) còn khác video mẫu khá rõ. Hãy quay lại từng động tác cơ bản, tập chậm và đối chiếu từng tư thế với mẫu.',
  '{You} đã làm quen với các động tác nhưng góc tay, vai và chân ở nhiều thời điểm còn lệch so với mẫu. Nên tách bài thành từng đoạn ngắn để sửa dần từng tư thế.',
  '{You} đã nắm được phần lớn hình dáng động tác. Một số tư thế vẫn chưa đúng hẳn với mẫu, đặc biệt ở các đoạn chuyển động nhanh.',
  'Đây là một điểm số khá tốt, cho thấy {you} đã hiểu và thực hiện tốt các động tác cơ bản. Tuy nhiên, vẫn còn một số chi tiết nhỏ cần điều chỉnh để đạt đến sự hoàn hảo.',
  'Rất ấn tượng! Tư thế tay, vai, hông và chân bám rất sát video mẫu. Hãy giữ vững độ chuẩn xác này ở cả những đoạn khó.'
 ],
 timing: [
  'Thời điểm thực hiện động tác còn lệch nhiều so với nhạc và video mẫu. Hãy đếm nhịp thành tiếng và tập cùng nhạc ở tốc độ chậm trước khi tăng dần.',
  '{You} thường bắt đầu động tác chưa đúng lúc so với mẫu. Nên nghe kỹ phần nhạc dạo và tập theo từng câu nhạc 8 nhịp.',
  'Nhịp độ đã tương đối ổn, nhưng một số đoạn còn hơi sớm hoặc hơi muộn so với mẫu. Chú ý thời điểm bắt đầu mỗi động tác.',
  '{You} theo nhạc khá tốt, chỉ còn lệch nhẹ ở một vài đoạn chuyển tiếp.',
  'Rất đúng nhịp! Động tác khớp với thời điểm của video mẫu.'
 ],
 stability: [
  'Đây là một điểm số cần cải thiện. Độ ổn định thể hiện sự đều đặn khi thực hiện các động tác: chất lượng động tác {your} còn lúc tốt lúc chưa tốt. Hãy tập chậm, giữ trọng tâm và kết thúc mỗi động tác thật dứt khoát trước khi chuyển sang động tác tiếp theo.',
  'Động tác {your} chưa thật đều tay: có đoạn rất tốt nhưng có đoạn bị chùng xuống. Nên luyện từng tổ hợp 4–8 nhịp cho đến khi thực hiện đều trước khi ghép cả bài.',
  '{You} giữ được sự ổn định ở phần lớn bài múa, nhưng vẫn còn vài đoạn chuyển động bị gấp hoặc chưa liền mạch.',
  'Động tác khá mượt mà và đều đặn, chỉ còn một vài chỗ chuyển tiếp cần nối liền hơn.',
  'Động tác rất mượt mà và ổn định suốt bài, chất lượng giữ đều từ đầu đến cuối.'
 ],
 synchrony: [
  'Các thành viên trong nhóm còn thực hiện rất khác nhau ở cùng một thời điểm. Nhóm nên tập chậm cùng nhau, cử một bạn đếm nhịp và quan sát nhau khi nâng/hạ tay.',
  'Mức đồng đều của nhóm chưa cao: có bạn làm đúng, có bạn còn lệch. Nên tập theo cặp để các bạn sửa cho nhau.',
  'Nhóm đã có sự phối hợp, nhưng một số thời điểm các bạn chưa cùng một tư thế. Chú ý các động tác chuyển hướng và nâng/hạ tay.',
  'Nhóm phối hợp khá đều, chỉ còn vài khoảnh khắc lệch nhỏ giữa các thành viên.',
  'Cả nhóm phối hợp rất đồng đều, các thành viên thực hiện gần như giống nhau ở mọi thời điểm.'
 ]
};

// Giải thích ý nghĩa chỉ số + gợi ý cụ thể, nối sau nhận xét để lời đánh giá đầy đủ như chuyên gia.
const METRIC_MEANING = {
 accuracy: 'Chỉ số này cho biết tư thế tay, vai, hông và chân {your} giống video mẫu đến mức nào ở cùng một thời điểm.',
 timing: 'Chỉ số này đo việc {you} bắt đầu và kết thúc mỗi động tác có đúng lúc so với nhạc và video mẫu hay không.',
 stability: 'Độ ổn định phản ánh chất lượng động tác có được giữ đều từ đầu đến cuối bài hay lúc tốt lúc chưa tốt.',
 synchrony: 'Độ đồng đều cho biết các thành viên có cùng một tư thế ở cùng một thời điểm hay không — yếu tố tạo nên vẻ đẹp của múa tập thể.'
};
const METRIC_TIP = {
 accuracy: ['Gợi ý: hãy đứng trước gương, tập từng động tác thật chậm và so sánh với hình ảnh dừng của video mẫu.',
  'Gợi ý: chú ý độ cao của tay so với vai, hướng của bàn tay và độ khuỵu gối — đây là những chi tiết tạo nên nét riêng của điệu múa.'],
 timing: ['Gợi ý: hãy nghe nhạc nhiều lần, vỗ tay theo nhịp trước khi múa, rồi tập cùng nhạc ở tốc độ chậm.',
  'Gợi ý: đánh dấu những câu nhạc chuyển động tác và tập riêng các điểm chuyển này cho thật nhuần nhuyễn.'],
 stability: ['Gợi ý: luyện từng tổ hợp ngắn 4–8 nhịp, giữ tư thế kết thúc 1–2 giây rồi mới chuyển động tác tiếp theo.',
  'Gợi ý: giữ hơi thở đều và trọng tâm vững để các động tác nối với nhau thật liền mạch.'],
 synchrony: ['Gợi ý: cả nhóm nên đếm nhịp to cùng nhau, tập chậm và nhìn nhau khi nâng/hạ tay, xoay người.',
  'Gợi ý: cử một bạn làm "trưởng nhóm" để các thành viên còn lại bám theo ở những đoạn khó.']
};

/**
 * @param report  báo cáo (group, sampleTitle, kind…)
 * @param extra   {weakPart, weakPartTip, badTime} lấy từ phân tích bộ phận cơ thể
 */
export function richFeedback(report, extra = {}) {
 const g = report?.group || {}, individual = (g.expectedCount || 1) === 1;
 const coverage = valid(g.coverage) ? g.coverage : null;
 const grade = coverage === null || coverage < 60 ? null : gradeFor(g.score);
 const tier = grade ? SCALE.find(s => s.label === grade.label) : null;
 const title = String(report?.sampleTitle || '').trim();
 const dance = title ? (/^(múa|điệu)/i.test(title) ? lower(title) : `bài múa ${title}`) : 'bài múa';
 const you = individual ? 'bạn' : 'nhóm của bạn', You = individual ? 'Bạn' : 'Nhóm của bạn';
 const formula = scoreFormula(g, individual);

 if (!grade) {
  const x = g.excluded || {};
  const reasons = [['AI không thấy đủ số người', x.count], ['AI chưa chắc đang bám đúng người', x.uncertain],
   ['tay/chân bị che nên thiếu khớp để so', x.joints], ['thiếu khung hình mẫu để đối chiếu', x.reference]].filter(r => r[1] > 0);
  return {grade: null, tier: null, score: null, formula, scale: SCALE,
   greeting: `Chào bạn! Tôi đã xem kỹ video ${you} luyện tập ${dance}, nhưng lần này chưa thể chấm điểm một cách công bằng.`,
   intro: coverage === null ? 'Hệ thống chưa thu được đủ dữ liệu khung xương để đánh giá.' :
    `AI chỉ đánh giá được ${fmt(coverage)}% số khung hình, trong khi cần ít nhất 60% để kết quả đáng tin cậy. Tôi không muốn đưa ra một con số có thể làm ${you} hiểu sai về bài múa của mình.`,
   bullets: reasons.map(([label, n]) => ({label: `${n} khung`, text: label + '.'})),
   closing: 'Đừng lo, đây là vấn đề về cách quay video chứ chưa phải về kỹ năng múa. Hãy quay lại với toàn thân mọi người trong khung hình, đủ ánh sáng, không đứng che nhau, rồi phân tích lại nhé!',
   improvement: {icon: '🎥', headline: 'CHƯA ĐỦ DỮ LIỆU – HÃY QUAY LẠI VIDEO NHÉ!',
    lines: ['Đặt máy ngang tầm ngực, cách đủ xa để thấy từ đầu đến chân của tất cả mọi người.', 'Tránh ngược sáng, tránh nền có hình người (tranh, áp phích) phía sau.', 'Chọn đúng số người trong video và số người trong video mẫu trước khi phân tích.'],
    steps: []}};
 }

 const metrics = [
  ['accuracy', 'Độ chính xác', g.accuracy],
  ...(valid(g.timing) ? [['timing', 'Độ khớp nhịp', g.timing]] : []),
  ['stability', 'Độ ổn định', g.stability],
  ...(!individual ? [['synchrony', 'Độ đồng đều', g.synchrony]] : [])
 ].filter(m => valid(m[2]));
 const bullets = metrics.map(([key, label, value]) => {
  const fill = t => t.replaceAll('{you}', you).replaceAll('{You}', You).replaceAll('{your}', individual ? 'của bạn' : 'của cả nhóm');
  let text = fill(METRIC_TEXT[key][band(value)]);
  if (!(key === 'stability' && band(value) === 0)) text += ' ' + fill(METRIC_MEANING[key]);
  if (key === 'timing' && Number.isFinite(g.meanLagSec)) text += ` Trung bình ${you} ${lagWords(g.meanLagSec)} so với mẫu.`;
  if (key === 'accuracy' && extra.weakPart && value < 85) text += ` Bộ phận lệch nhiều nhất: ${lower(extra.weakPart)}.`;
  if (key === 'accuracy' && valid(g.strictAccuracy) && g.accuracy - g.strictAccuracy >= 5)
   text += ` Nếu không bù độ lệch nhịp, độ chính xác chỉ còn ${fmt(g.strictAccuracy)}/100 — động tác phần lớn đúng nhưng thời điểm thực hiện còn lệch.`;
  if (value < 85) text += ' ' + METRIC_TIP[key][value < 65 ? 0 : 1];
  return {key, label, value: fmt(value), text};
 });
 const sorted = [...metrics].sort((a, b) => a[2] - b[2]);
 const weakest = sorted[0], strongest = sorted.at(-1);
 const praise = grade.label === 'Xuất sắc' ? `${You} đã thể hiện ${dance} rất chuẩn và cuốn hút.` :
  grade.label === 'Tốt' ? `${You} đã thực hiện ${dance} chắc chắn, các động tác chính đều đúng.` :
  grade.label === 'Khá' ? `${You} đã hiểu được cấu trúc của ${dance}, các bước cơ bản đã đúng.` :
  grade.label === 'Đang phát triển' ? `${You} đã làm quen được với ${dance} và thuộc được trình tự động tác.` :
  `${You} đã dũng cảm bắt đầu với ${dance} — mọi người đều đi lên từ những buổi tập đầu tiên.`;
 const polish = weakest[2] >= 85 ? 'Hãy duy trì phong độ và trau chuốt thêm từng chi tiết nhỏ' :
  weakest[2] >= 75 ? `Có thể trau chuốt thêm ${lower(weakest[1])} (${fmt(weakest[2])}/100)` : null;
 const fix = polish ? polish : weakest[0] === 'timing' ? 'Cần chỉnh lại nhịp: chú ý thời điểm bắt đầu và kết thúc mỗi động tác theo nhạc' :
  weakest[0] === 'stability' ? 'Cần giữ động tác đều đặn và liền mạch hơn, tránh lúc nhanh lúc chậm' :
  weakest[0] === 'synchrony' ? 'Cần tập cùng nhau nhiều hơn để cả nhóm cùng một tư thế ở cùng một thời điểm' :
  'Cần chỉnh lại độ cao tay, góc chân hoặc hướng vai cho đúng mẫu';
 const steps = [
  ...(Number.isFinite(extra.badTime) ? [`Xem lại đoạn quanh giây ${fmt(extra.badTime)} trên biểu đồ điểm và đối chiếu với video mẫu.`] : []),
  ...(extra.weakPartTip ? [extra.weakPartTip] : []),
  weakest[0] === 'timing' ? 'Tập cùng nhạc ở tốc độ chậm (khoảng 0,75×), đếm nhịp thành tiếng rồi tăng dần tốc độ.' :
   'Tập chậm từng tổ hợp 4–8 nhịp, giữ tư thế kết thúc 1–2 giây trước khi chuyển động tiếp theo.',
  'Quay lại cùng góc máy và phân tích lại để so sánh tiến bộ giữa các buổi tập.'
 ];
 const tips = [
  weakest[0] === 'timing' ? `Luyện nhịp: nghe nhạc ${dance} nhiều lần, đếm nhịp thành tiếng, tập ở tốc độ chậm (khoảng 0,75×) rồi tăng dần.` :
  weakest[0] === 'stability' ? 'Luyện độ ổn định: chia bài thành các đoạn 4–8 nhịp, tập mỗi đoạn 3–5 lần cho đến khi thực hiện đều rồi mới ghép.' :
  weakest[0] === 'synchrony' ? 'Luyện đồng đều: cả nhóm tập chậm cùng nhau, đếm nhịp to và sửa cho nhau theo từng cặp.' :
  'Luyện tư thế: tập trước gương, dừng video mẫu ở từng tư thế quan trọng để so sánh độ cao tay, hướng vai và độ khuỵu gối.',
  ...(extra.weakPart ? [`Chú ý đặc biệt tới ${lower(extra.weakPart)} — đây là bộ phận lệch so với mẫu nhiều nhất.`] : []),
  ...(Number.isFinite(extra.badTime) ? [`Xem lại đoạn quanh giây ${fmt(extra.badTime)} trên biểu đồ điểm — đây là đoạn điểm thấp nhất.`] : []),
  'Quay lại video với cùng góc máy sau mỗi buổi tập và phân tích lại để theo dõi sự tiến bộ của mình.'
 ];
 const overview = `Điểm tổng thể của ${you} là ${fmt(g.score)}/100, xếp loại “${grade.label}”. ${tier.desc} ` +
  `Điểm mạnh nhất hiện là ${lower(strongest[1])} (${fmt(strongest[2])}/100)` +
  (strongest !== weakest ? `, còn ${lower(weakest[1])} (${fmt(weakest[2])}/100) là phần cần ưu tiên cải thiện.` : '.');
 const signoff = g.score >= 85 ? `Thật tuyệt vời! Hãy tiếp tục giữ vững phong độ và lan tỏa vẻ đẹp của ${dance} nhé. Chúc ${you} luôn thành công!` :
  g.score >= 65 ? `${You} đang đi đúng hướng. Chỉ cần kiên trì luyện tập thêm, tôi tin rằng ${you} sẽ sớm đạt kết quả cao hơn. Chúc ${you} thành công!` :
  `Đừng nản lòng nhé! Mỗi buổi tập đều giúp ${you} tiến bộ hơn. Hãy kiên trì luyện tập từng động tác, tôi tin ${you} sẽ làm được. Chúc ${you} thành công!`;
 return {grade, tier, score: fmt(g.score), formula, scale: SCALE, discLabel: DISC_LABEL[grade.label],
  greeting: `Chào bạn, tôi rất vui được đánh giá và hướng dẫn ${you} cải thiện kỹ năng ${dance}!`,
  intro: 'Trước hết, hãy cùng nhìn vào các chỉ số đánh giá:',
  overview, tipsIntro: 'Để cải thiện, tôi có một số gợi ý sau:', tips, signoff,
  coverageNote: coverage < 85 ? `Lưu ý: AI mới đánh giá được ${fmt(coverage)}% số khung hình (những đoạn bị che hoặc thiếu người không được chấm), nên hãy xem kết quả như một gợi ý tham khảo.` : '',
  bullets,
  closing: `Tổng kết: ${you} đạt ${fmt(g.score)}/100 — mức ${grade.label.toLowerCase()}. ${grade.desc} Điểm mạnh nhất hiện là ${lower(strongest[1])} (${fmt(strongest[2])}/100), còn ${lower(weakest[1])} (${fmt(weakest[2])}/100) là phần nên ưu tiên luyện tập ở buổi sau.` +
   (coverage < 85 ? ` Lưu ý: AI mới đánh giá được ${fmt(coverage)}% số khung hình, nên hãy xem kết quả như một gợi ý tham khảo.` : ''),
  improvement: {icon: tier.icon, headline: HEADLINES[grade.label],
   lines: [praise, fix + (!polish && extra.weakPart && weakest[0] === 'accuracy' ? ` (đặc biệt là ${lower(extra.weakPart)})` : '') + ' để động tác chuẩn và đẹp hơn.',
    g.score >= 85 ? 'Hãy tiếp tục giữ vững phong độ này nhé!' : 'Hãy xem lại video mẫu và tập chậm từng động tác!'],
   steps}};
}
