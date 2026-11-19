/**
 * So khớp chuỗi động tác học sinh ↔ video mẫu bằng Dynamic Time Warping (DTW) có giới hạn dải.
 *
 * Vì sao: so theo đúng từng mốc thời gian sẽ trừ điểm oan khi học sinh làm đúng động tác nhưng chậm/nhanh
 * nửa nhịp. DTW tìm, cho mỗi khung học sinh, khung mẫu tương ứng nhất trong một dải thời gian giới hạn
 * quanh mốc nhạc đã đồng bộ (mặc định ±2 giây), với điều kiện thứ tự động tác không đảo ngược.
 * Nhờ vậy tách được hai việc: ĐÚNG ĐỘNG TÁC (độ chính xác sau bù nhịp) và ĐÚNG NHỊP (độ lệch thời gian).
 *
 * Giới hạn dải để DTW không "kéo giãn" tùy ý, che mất lỗi chậm nhịp lớn; độ lệch vẫn được báo cáo riêng.
 * Hàm thuần, không đụng DOM.
 */

export const DTW_BAND_SEC = 2;
const STEP_PENALTY = 4;      // phạt nhẹ bước không chéo: ưu tiên đi cùng tốc độ với mẫu khi giống nhau như nhau
const NEUTRAL_COST = 50;     // khung không chấm được (thiếu người/khớp) không kéo đường khớp về phía nào

/**
 * @param {number[]} studentRefTimes  thời điểm của từng khung học sinh, đã quy đổi sang đồng hồ video mẫu (sau đồng bộ nhạc)
 * @param {number[]} refTimes         thời điểm các khung mẫu (tăng dần)
 * @param {(i:number,j:number)=>number|null} similarity  điểm giống nhau 0–100, hoặc null nếu không đo được
 * @returns {{match:number[], score:(number|null)[], lag:(number|null)[]}}
 *   match[i]: chỉ số khung mẫu khớp với khung học sinh i (-1 nếu không có mẫu nào trong dải);
 *   lag[i] > 0 nghĩa là học sinh đang làm động tác mà mẫu đã làm TRƯỚC đó (chậm nhịp).
 */
export function alignSequences(studentRefTimes, refTimes, similarity, {bandSec = DTW_BAND_SEC} = {}) {
  const n = studentRefTimes.length, m = refTimes.length;
  const match = new Array(n).fill(-1), score = new Array(n).fill(null), lag = new Array(n).fill(null);
  if (!n || !m) return {match, score, lag};
  // Dải [lo_i, hi_i]: các khung mẫu nằm trong ±bandSec quanh mốc kỳ vọng của khung học sinh i.
  const lo = new Array(n), hi = new Array(n);
  for (let i = 0, a = 0; i < n; i++) {
    const t = studentRefTimes[i];
    while (a < m && refTimes[a] < t - bandSec - 1e-9) a++;
    let b = a;
    while (b < m && refTimes[b] <= t + bandSec + 1e-9) b++;
    lo[i] = a; hi[i] = b - 1;
  }
  // Chạy DTW riêng cho từng đoạn liên tục có mẫu trong dải (bỏ qua khoảng video mẫu không nhận diện được).
  for (let start = 0; start < n;) {
    if (lo[start] > hi[start]) { start++; continue; }
    let end = start;
    while (end + 1 < n && lo[end + 1] <= hi[end + 1]) end++;
    alignSegment(start, end);
    start = end + 1;
  }
  return {match, score, lag};

  function alignSegment(s, e) {
    const rows = [];  // rows[k] = {lo, hi, cost:Float64Array, D:Float64Array, from:Int8Array, sim:Array}
    for (let i = s; i <= e; i++) {
      const w = hi[i] - lo[i] + 1, row = {lo: lo[i], hi: hi[i], cost: new Float64Array(w), D: new Float64Array(w).fill(Infinity), from: new Int8Array(w), sim: new Array(w)};
      for (let j = row.lo; j <= row.hi; j++) {
        const v = similarity(i, j), ok = Number.isFinite(v);
        row.sim[j - row.lo] = ok ? v : null;
        row.cost[j - row.lo] = ok ? 100 - Math.max(0, Math.min(100, v)) : NEUTRAL_COST;
      }
      rows.push(row);
    }
    const at = (row, j) => (row && j >= row.lo && j <= row.hi) ? row.D[j - row.lo] : Infinity;
    for (let k = 0; k < rows.length; k++) {
      const row = rows[k], prev = rows[k - 1];
      for (let j = row.lo; j <= row.hi; j++) {
        const c = row.cost[j - row.lo];
        if (!prev) { row.D[j - row.lo] = c; row.from[j - row.lo] = 0; continue; } // bắt đầu tự do
        const diag = at(prev, j - 1), up = at(prev, j) + STEP_PENALTY, left = at(row, j - 1) + STEP_PENALTY;
        const best = Math.min(diag, up, left);
        row.D[j - row.lo] = c + best;
        row.from[j - row.lo] = best === diag ? 1 : best === up ? 2 : 3;
      }
    }
    // Kết thúc tự do ở khung cuối của đoạn.
    let k = rows.length - 1, last = rows[k], j = last.lo;
    for (let x = last.lo; x <= last.hi; x++) if (last.D[x - last.lo] < last.D[j - last.lo]) j = x;
    while (k >= 0) {
      const row = rows[k], idx = j - row.lo, i = s + k;
      if (match[i] < 0 || row.cost[idx] < rows[k].cost[match[i] - row.lo]) match[i] = j;
      const step = row.from[idx];
      if (step === 0 || !Number.isFinite(row.D[idx])) break;
      if (step === 1) { k--; j--; } else if (step === 2) { k--; } else { j--; }
    }
    for (let k2 = 0; k2 < rows.length; k2++) {
      const i = s + k2, jj = match[i];
      if (jj < 0) continue;
      score[i] = rows[k2].sim[jj - rows[k2].lo];
      lag[i] = Math.round((studentRefTimes[i] - refTimes[jj]) * 100) / 100;
    }
  }
}

/** Điểm đúng nhịp 0–100 từ độ lệch trung bình (giây). Lệch dưới 0,15 giây coi như đúng nhịp. Chỉ là ước lượng. */
export function timingScore(lags) {
  const xs = (lags || []).filter(Number.isFinite).map(Math.abs);
  if (xs.length < 4) return null;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.round(Math.max(0, Math.min(100, 100 - Math.max(0, mean - .15) * 80)) * 10) / 10;
}
