/**
 * Biểu đồ "Diễn biến điểm theo thời gian" (SVG thuần, không thư viện ngoài).
 * - Đường điểm 0–100 theo thời gian video học sinh; đứt đoạn ở chỗ không chấm được (không vẽ nối qua).
 * - Vạch ngưỡng cần xem lại; chấm đỏ ở khung dưới ngưỡng; vạch nhỏ dưới trục cho các mốc cảnh báo.
 * - Di chuột / chạm để xem giây, điểm, độ lệch nhịp; bấm để tua video.
 * Mọi chữ hiển thị bằng textContent.
 */
const NS = 'http://www.w3.org/2000/svg';
let W = 820, H = 200;
const PAD = {l: 36, r: 12, t: 12, b: 28};

/** Tách chuỗi điểm thành các đoạn liền mạch (ngắt khi thiếu điểm hoặc khoảng cách thời gian quá lớn). */
export function timelineSegments(points, maxGapSec) {
  const list = (Array.isArray(points) ? points : []).filter(p => Number.isFinite(p?.t)).sort((a, b) => a.t - b.t);
  const segments = [];
  let current = [], last = null;
  for (const p of list) {
    if (!Number.isFinite(p.score)) { if (current.length) segments.push(current); current = []; last = null; continue; }
    if (last && p.t - last.t > maxGapSec) { segments.push(current); current = []; }
    current.push(p); last = p;
  }
  if (current.length) segments.push(current);
  return segments;
}
/** Bước chia trục thời gian "đẹp" (giây) để có khoảng 6–10 nhãn. */
export function niceStep(duration, maxLabels = 10) {
  for (const s of [1, 2, 5, 10, 15, 20, 30, 60, 120]) if (duration / s <= maxLabels) return s;
  return 300;
}
export function lagText(lag) {
  if (!Number.isFinite(lag) || Math.abs(lag) < .15) return 'đúng nhịp';
  return (lag > 0 ? 'chậm ' : 'nhanh ') + Math.abs(lag).toFixed(1).replace('.', ',') + ' giây';
}
const secText = t => (Math.round(t * 10) / 10).toFixed(1).replace('.', ',') + ' giây';

function node(tag, attrs = {}, text) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  return el;
}

/**
 * @param {HTMLElement} root
 * @param {{timeline:Array<{t,score,lag}>, events?:Array<{start,code}>, threshold?:number, onSeek?:(t:number)=>void}} opts
 */
export function renderScoreTimeline(root, opts = {}) {
  const {timeline, events = [], threshold = 70, onSeek = null} = opts;
  root.replaceChildren();
  // Vẽ theo đúng chiều rộng khung để chữ không bị thu nhỏ trên điện thoại; vẽ lại khi đổi kích thước.
  W = Math.max(300, Math.round(root.clientWidth || 820));
  H = W < 560 ? 170 : 200;
  root.__timelineOpts = opts;
  if (!root.__timelineObserver && typeof ResizeObserver !== 'undefined') {
    let lastWidth = W;
    root.__timelineObserver = new ResizeObserver(() => {
      const width = Math.round(root.clientWidth || 0);
      if (width && Math.abs(width - lastWidth) > 24) { lastWidth = width; renderScoreTimeline(root, root.__timelineOpts); }
    });
    root.__timelineObserver.observe(root);
  }
  const points = (Array.isArray(timeline) ? timeline : []).filter(p => Number.isFinite(p?.t)).sort((a, b) => a.t - b.t);
  const scored = points.filter(p => Number.isFinite(p.score));
  if (scored.length < 2) {
    const p = document.createElement('p'); p.className = 'hint';
    p.textContent = 'Chưa đủ khung hình được chấm điểm để vẽ biểu đồ.';
    root.append(p); return null;
  }
  const t0 = points[0].t, t1 = Math.max(points.at(-1).t, t0 + 1);
  const gaps = []; for (let i = 1; i < points.length; i++) gaps.push(points[i].t - points[i - 1].t);
  const step = gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)] || .5;
  const x = t => PAD.l + (t - t0) / (t1 - t0) * (W - PAD.l - PAD.r);
  const y = s => PAD.t + (1 - s / 100) * (H - PAD.t - PAD.b);
  const svg = node('svg', {viewBox: `0 0 ${W} ${H}`, class: 'score-timeline-svg', role: 'img'});
  const avg = Math.round(scored.reduce((n, p) => n + p.score, 0) / scored.length);
  const below = scored.filter(p => p.score < threshold).length;
  svg.setAttribute('aria-label', `Biểu đồ điểm theo thời gian: ${scored.length} khung được chấm, trung bình ${avg} điểm, ${below} khung dưới ngưỡng ${threshold}.`);

  // Lưới và trục
  for (const s of [0, 50, 100]) {
    svg.append(node('line', {x1: PAD.l, x2: W - PAD.r, y1: y(s), y2: y(s), class: 'tl-grid'}));
    svg.append(node('text', {x: PAD.l - 6, y: y(s) + 4, class: 'tl-label', 'text-anchor': 'end'}, String(s)));
  }
  svg.append(node('line', {x1: PAD.l, x2: W - PAD.r, y1: y(threshold), y2: y(threshold), class: 'tl-threshold'}));
  svg.append(node('text', {x: W - PAD.r, y: y(threshold) - 4, class: 'tl-label tl-threshold-label', 'text-anchor': 'end'}, 'Ngưỡng ' + threshold));
  const tick = niceStep(t1 - t0, Math.max(3, Math.floor(W / 80)));
  for (let t = Math.ceil(t0 / tick) * tick; t <= t1 + 1e-9; t += tick)
    svg.append(node('text', {x: x(t), y: H - 8, class: 'tl-label', 'text-anchor': 'middle'}, t + 's'));

  // Dải tô màu cho cả khoảng thời gian cảnh báo (tím: lệch nhịp, cam: động tác cần luyện lại)
  for (const e of events || []) {
    const a = Number(e.start), z = Number.isFinite(Number(e.end)) ? Number(e.end) : a;
    if (!Number.isFinite(a) || !['pose', 'timing'].includes(e.code)) continue;
    const left = x(Math.max(t0, a - step / 2)), right = x(Math.min(t1, z + step / 2));
    svg.append(node('rect', {x: left, y: PAD.t, width: Math.max(3, right - left), height: H - PAD.t - PAD.b, class: 'tl-band tl-band-' + e.code}));
  }
  // Mốc cảnh báo (động tác / nhịp) dưới trục
  for (const e of events || []) {
    if (!Number.isFinite(Number(e.start)) || !['pose', 'timing'].includes(e.code)) continue;
    const ex = x(Math.min(t1, Math.max(t0, Number(e.start))));
    svg.append(node('rect', {x: ex - 1.5, y: H - PAD.b + 2, width: 3, height: 7, rx: 1.5, class: 'tl-event tl-event-' + e.code}));
  }

  // Đường điểm (đứt đoạn ở chỗ không có dữ liệu)
  for (const seg of timelineSegments(points, Math.max(step * 1.6, .8))) {
    if (seg.length === 1) svg.append(node('circle', {cx: x(seg[0].t), cy: y(seg[0].score), r: 2.5, class: 'tl-dot'}));
    else svg.append(node('polyline', {points: seg.map(p => `${x(p.t).toFixed(1)},${y(p.score).toFixed(1)}`).join(' '), class: 'tl-line'}));
  }
  for (const p of scored) if (p.score < threshold) svg.append(node('circle', {cx: x(p.t), cy: y(p.score), r: 3, class: 'tl-low'}));

  // Con trỏ + chú thích khi di chuột
  const cursor = node('line', {y1: PAD.t, y2: H - PAD.b, class: 'tl-cursor', visibility: 'hidden'});
  const tipBox = node('rect', {rx: 6, height: 22, class: 'tl-tip-box', visibility: 'hidden'});
  const tip = node('text', {class: 'tl-tip', visibility: 'hidden'});
  svg.append(cursor, tipBox, tip);
  const hit = node('rect', {x: PAD.l, y: 0, width: W - PAD.l - PAD.r, height: H, fill: 'transparent', class: 'tl-hit'});
  svg.append(hit);

  const nearest = clientX => {
    const box = svg.getBoundingClientRect();
    const vx = (clientX - box.left) / box.width * W;
    const t = t0 + (vx - PAD.l) / (W - PAD.l - PAD.r) * (t1 - t0);
    let best = points[0];
    for (const p of points) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
    return {t: Math.min(t1, Math.max(t0, t)), point: best};
  };
  const show = clientX => {
    const {t, point} = nearest(clientX);
    const cx = x(t);
    cursor.setAttribute('x1', cx); cursor.setAttribute('x2', cx); cursor.setAttribute('visibility', 'visible');
    const label = secText(point.t) + ' · ' + (Number.isFinite(point.score) ? Math.round(point.score) + ' điểm' : 'không chấm được') +
      (Number.isFinite(point.lag) ? ' · ' + lagText(point.lag) : '');
    tip.textContent = label;
    const width = label.length * 6.4 + 16, left = Math.min(W - PAD.r - width, Math.max(PAD.l, cx + 8));
    tipBox.setAttribute('x', left); tipBox.setAttribute('y', PAD.t); tipBox.setAttribute('width', width);
    tip.setAttribute('x', left + 8); tip.setAttribute('y', PAD.t + 15);
    for (const el of [tipBox, tip]) el.setAttribute('visibility', 'visible');
  };
  const hide = () => { for (const el of [cursor, tipBox, tip]) el.setAttribute('visibility', 'hidden'); };
  hit.addEventListener('pointermove', e => show(e.clientX));
  hit.addEventListener('pointerleave', hide);
  hit.addEventListener('click', e => { show(e.clientX); if (onSeek) onSeek(nearest(e.clientX).t); });
  root.append(svg);

  const legend = document.createElement('p');
  legend.className = 'hint score-timeline-legend';
  legend.textContent = `Trung bình ${avg} điểm trên ${scored.length} khung được chấm · ${below} khung dưới ngưỡng (chấm đỏ) · dải màu là đoạn cần xem lại (tím: lệch nhịp so với mẫu, cam: động tác). Chỗ đứt đoạn là đoạn không đủ dữ liệu để chấm.`;
  root.append(legend);
  return svg;
}
