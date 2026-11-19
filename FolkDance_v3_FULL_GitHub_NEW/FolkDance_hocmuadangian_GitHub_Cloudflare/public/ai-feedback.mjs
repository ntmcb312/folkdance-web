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
