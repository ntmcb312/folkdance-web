/**
 * Chuẩn bị khung xương VIDEO MẪU trước khi so với học sinh.
 *  - mode 'formation': giữ mọi người mẫu, mỗi học sinh được ghép với một người mẫu (đội hình).
 *  - mode 'leader'   : cả nhóm theo MỘT người mẫu dẫn, chọn theo vị trí (trái / giữa / phải / to nhất)
 *                      và giữ đúng người đó theo thời gian bằng mã bám người (track ID).
 *  - mirror          : lật trái/phải tư thế mẫu khi học sinh tập đối xứng như soi gương.
 * Hàm thuần, không đụng DOM; không bịa thêm khớp hay người.
 */

// Cặp điểm trái ↔ phải của MediaPipe Pose 33.
const MIRROR_PAIRS = [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 20],
  [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32]];
const SWAP = (() => {
  const map = Array.from({length: 33}, (_, i) => i);
  for (const [a, b] of MIRROR_PAIRS) { map[a] = b; map[b] = a; }
  return map;
})();

export const LEADER_RULES = ['left', 'center', 'right', 'largest'];
export const LEADER_LABELS = {left: 'bên trái màn hình', center: 'ở giữa nhóm', right: 'bên phải màn hình', largest: 'to/gần camera nhất'};
// Người dẫn mất dấu liên tục quá lâu thì mới chọn lại theo vị trí (tránh nhảy sang người khác vì một khung lỗi).
const REACQUIRE_AFTER_SEC = 1.5;

const finite = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);

/** Lật ảnh theo chiều ngang và đổi nhãn trái/phải, để "tay phải" của mẫu ứng với "tay trái" của học sinh. */
export function mirrorPose(pose) {
  if (!Array.isArray(pose) || pose.length < 33) return pose;
  return SWAP.map(from => {
    const p = pose[from];
    return finite(p) ? {...p, x: 1 - p.x} : p;
  });
}

function visiblePoints(pose, min = .3) {
  return (pose || []).filter(p => finite(p) && (p.visibility === undefined || p.visibility >= min));
}
/** Tâm ngang của người (ưu tiên vai và hông) và chiều cao khung xương nhìn thấy. */
export function poseMetrics(pose) {
  if (!Array.isArray(pose) || pose.length < 33) return null;
  let core = [11, 12, 23, 24].map(i => pose[i]).filter(p => finite(p) && (p.visibility ?? 1) >= .25);
  if (core.length < 2) core = visiblePoints(pose);
  if (!core.length) return null;
  const all = visiblePoints(pose);
  const ys = (all.length ? all : core).map(p => p.y);
  return {cx: core.reduce((n, p) => n + p.x, 0) / core.length, height: Math.max(...ys) - Math.min(...ys)};
}

/** Chỉ số người được chọn trong MỘT khung theo quy tắc vị trí; -1 nếu không có ai. */
export function pickByRule(poses, rule = 'center') {
  const items = (poses || []).map((pose, index) => ({index, m: poseMetrics(pose)})).filter(x => x.m);
  if (!items.length) return -1;
  if (items.length === 1) return items[0].index;
  if (rule === 'left') return items.reduce((a, b) => b.m.cx < a.m.cx ? b : a).index;
  if (rule === 'right') return items.reduce((a, b) => b.m.cx > a.m.cx ? b : a).index;
  if (rule === 'largest') return items.reduce((a, b) => b.m.height > a.m.height ? b : a).index;
  // 'center': người đứng giữa nhóm (theo trung vị vị trí ngang); hòa thì lấy người gần giữa khung hình hơn.
  const xs = items.map(x => x.m.cx).sort((a, b) => a - b);
  const mid = xs.length % 2 ? xs[(xs.length - 1) / 2] : (xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2;
  return items.reduce((a, b) => {
    const da = Math.abs(a.m.cx - mid), db = Math.abs(b.m.cx - mid);
    if (Math.abs(da - db) > 1e-6) return db < da ? b : a;
    return Math.abs(b.m.cx - .5) < Math.abs(a.m.cx - .5) ? b : a;
  }).index;
}

/**
 * Chọn người dẫn suốt video mẫu.
 * Có track ID: người thắng quy tắc vị trí ở nhiều khung nhất được chọn và bám theo mã đó;
 * chỉ chọn lại khi người đó mất dấu liên tục > 1,5 giây. Khung mà người dẫn tạm mất dấu bị bỏ
 * (không lấy tư thế của người khác thế vào). Không có track ID: chọn theo vị trí ở từng khung.
 */
export function selectLeaderFrames(frames, rule = 'center') {
  const list = (Array.isArray(frames) ? frames : []).filter(f => Number.isFinite(f?.t)).sort((a, b) => a.t - b.t);
  const posesOf = f => Array.isArray(f.poses) && f.poses.length ? f.poses : (f.pts ? [f.pts] : []);
  const hasTracks = list.some(f => Array.isArray(f.trackIds) && f.trackIds.length === posesOf(f).length && f.trackIds.length > 0);
  const out = [];
  let reacquired = 0, skipped = 0, leaderId = null, lastSeen = -Infinity;
  if (hasTracks) {
    const votes = new Map();
    for (const f of list) {
      const poses = posesOf(f), i = pickByRule(poses, rule);
      if (i >= 0 && f.trackIds?.[i] !== undefined) votes.set(f.trackIds[i], (votes.get(f.trackIds[i]) || 0) + 1);
    }
    leaderId = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }
  for (const f of list) {
    const poses = posesOf(f);
    let index = -1;
    if (hasTracks && Array.isArray(f.trackIds)) {
      index = leaderId === null ? -1 : f.trackIds.indexOf(leaderId);
      if (index < 0 && f.t - lastSeen > REACQUIRE_AFTER_SEC) {
        index = pickByRule(poses, rule);
        if (index >= 0 && f.trackIds[index] !== undefined && f.trackIds[index] !== leaderId) {
          if (lastSeen > -Infinity) reacquired++;
          leaderId = f.trackIds[index];
        }
      }
    } else index = pickByRule(poses, rule);
    if (index < 0 || !poses[index]) { if (poses.length) skipped++; continue; }
    if (hasTracks) lastSeen = f.t;
    out.push({t: f.t, pts: poses[index], poses: [poses[index]]});
  }
  return {frames: out, reacquired, skipped, usedTracks: hasTracks};
}

/**
 * Chuẩn bị khung mẫu theo lựa chọn của giáo viên. Trả về khung mới (không sửa mảng gốc trong bộ nhớ đệm)
 * và thông tin để ghi vào báo cáo.
 */
export function prepareReference(frames, {mode = 'formation', leader = 'center', mirror = false} = {}) {
  const source = Array.isArray(frames) ? frames : [];
  let prepared, info = {compareMode: mode === 'leader' ? 'leader' : 'formation', mirror: !!mirror};
  if (info.compareMode === 'leader') {
    const rule = LEADER_RULES.includes(leader) ? leader : 'center';
    const picked = selectLeaderFrames(source, rule);
    prepared = picked.frames;
    Object.assign(info, {leaderRule: rule, leaderReacquired: picked.reacquired, leaderSkippedFrames: picked.skipped, leaderTracked: picked.usedTracks});
  } else {
    prepared = source.map(f => ({...f, ...(Array.isArray(f.poses) ? {poses: f.poses.slice()} : {})}));
  }
  if (info.mirror) prepared = prepared.map(f => ({
    ...f, pts: mirrorPose(f.pts), ...(Array.isArray(f.poses) ? {poses: f.poses.map(mirrorPose)} : {})
  }));
  info.referencePeople = prepared.reduce((n, f) => Math.max(n, Array.isArray(f.poses) && f.poses.length ? f.poses.length : (f.pts ? 1 : 0)), 0);
  return {frames: prepared, info};
}

/** Mô tả ngắn cách so sánh để hiện trong báo cáo. */
export function describeComparison(group = {}) {
  const parts = [];
  if (group.compareMode === 'leader') parts.push((group.expectedCount === 1 ? 'Theo người mẫu ' : 'Cả nhóm theo người mẫu ') + (LEADER_LABELS[group.leaderRule] || 'dẫn'));
  else if (group.compareMode === 'formation') parts.push(group.referencePeople > 1 ? 'Theo đội hình (mỗi học sinh ↔ một người mẫu)' : 'Theo một người mẫu');
  if (group.mirror) parts.push('đối xứng gương');
  return parts.join(' · ');
}
