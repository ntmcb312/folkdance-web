import test from 'node:test';
import assert from 'node:assert/strict';
import {richFeedback, scoreFormula, SCALE, gradeFor} from '../public/ai-feedback.mjs';

const report = (group, extra = {}) => ({sampleTitle: 'Múa Xòe', group: {coverage: 90, expectedCount: 2, ...group}, ...extra});

test('Xếp loại và tiêu đề đúng thang điểm 5 mức', () => {
  const cases = [[92, 'Xuất sắc', '🏆'], [80, 'Tốt', '⭐'], [70, 'Khá', '👍'], [59.9, 'Đang phát triển', '📈'], [40, 'Cần cải thiện', '💪']];
  for (const [score, label, icon] of cases) {
    const fb = richFeedback(report({score, accuracy: score, stability: score, synchrony: score}));
    assert.equal(fb.grade.label, label);
    assert.equal(fb.improvement.icon, icon);
    assert.ok(fb.improvement.headline.startsWith(label.toUpperCase()), fb.improvement.headline);
  }
  assert.equal(SCALE.length, 5);
  assert.equal(gradeFor(85).label, 'Xuất sắc');
});

test('Nhận xét giống văn phong mẫu: lời chào, từng chỉ số, tổng kết nêu điểm mạnh/yếu', () => {
  const fb = richFeedback(report({score: 59.9, accuracy: 85.6, stability: 20, synchrony: 70}), {});
  assert.match(fb.greeting, /^Chào bạn, tôi rất vui được đánh giá/);
  assert.deepEqual(fb.bullets.map(b => b.label), ['Độ chính xác', 'Độ ổn định', 'Độ đồng đều']);
  assert.match(fb.bullets[1].text, /cần cải thiện/);
  assert.match(fb.closing, /độ chính xác \(85.6\/100\)/);
  assert.match(fb.closing, /độ ổn định \(20\/100\)/);
  assert.ok(fb.bullets.every(b => b.text.length > 60), 'mỗi nhận xét đủ dài');
});

test('Nhóm thì không gọi là "bạn" trong nhận xét chỉ số; cá nhân thì không có độ đồng đều', () => {
  const group = richFeedback(report({score: 60, accuracy: 60, stability: 45, synchrony: 60}));
  const text = group.bullets.map(b => b.text).join('\n');
  assert.ok(!/của nhóm của bạn|(^|[.!] )Bạn /m.test(text), text);
  assert.match(text, /của cả nhóm/);
  const solo = richFeedback(report({score: 70, accuracy: 70, stability: 70, synchrony: 100, expectedCount: 1}));
  assert.ok(!solo.bullets.some(b => b.label === 'Độ đồng đều'));
  assert.deepEqual(scoreFormula({}, true), ['Điểm = trung bình độ tương đồng tư thế', 'trên các khung đủ dữ liệu']);
});

test('Có độ khớp nhịp: thêm chỉ số nhịp, độ lệch và công thức 35/15/25/25', () => {
  const fb = richFeedback(report({score: 78, accuracy: 90, timing: 60, stability: 80, synchrony: 80, alignment: 'dtw', meanLagSec: .6}));
  const timing = fb.bullets.find(b => b.label === 'Độ khớp nhịp');
  assert.match(timing.text, /chậm khoảng 0,6 giây/);
  assert.deepEqual(fb.formula, ['Chính xác × 35%', 'Khớp nhịp × 15%', 'Ổn định × 25%', 'Đồng đều × 25%']);
});

test('Bài xuất sắc chỉ góp ý nhẹ; bài yếu nêu bộ phận và bài tập cụ thể', () => {
  const top = richFeedback(report({score: 97, accuracy: 100, timing: 81.6, stability: 100, synchrony: 100, alignment: 'dtw'}));
  assert.ok(!top.improvement.lines.some(l => l.startsWith('Cần ')), top.improvement.lines.join(' | '));
  assert.match(top.improvement.lines.at(-1), /giữ vững phong độ/);
  const low = richFeedback(report({score: 55, accuracy: 55, stability: 60, synchrony: 60}), {weakPart: 'Khuỷu tay phải', weakPartTip: 'Tập chậm tay phải.', badTime: 12.5});
  assert.match(low.improvement.lines[1], /khuỷu tay phải/);
  assert.ok(low.improvement.steps.some(s => /giây 12.5/.test(s)));
  assert.ok(low.improvement.steps.includes('Tập chậm tay phải.'));
});

test('Không đủ dữ liệu: không xếp loại, giải thích lý do bằng số khung', () => {
  const fb = richFeedback(report({score: null, coverage: 49, excluded: {count: 27, uncertain: 23, joints: 14, reference: 3}}));
  assert.equal(fb.grade, null);
  assert.equal(fb.bullets.length, 4);
  assert.match(fb.intro, /49%/);
  assert.match(fb.improvement.headline, /CHƯA ĐỦ DỮ LIỆU/);
});

test('nhận xét chuyên gia dài: có tổng quan, gợi ý đánh số và lời chúc', () => {
  const fb = richFeedback({sampleTitle: 'Múa xòe Thái', group: {coverage: 78, expectedCount: 1, score: 59.9, accuracy: 85.6, stability: 20}});
  assert.match(fb.greeting, /kỹ năng múa xòe Thái!$/);
  assert.equal(fb.discLabel, 'Cần luyện tập');
  assert.match(fb.overview, /59.9\/100/);
  assert.ok(fb.tips.length >= 2);
  assert.match(fb.signoff, /Chúc bạn thành công!/);
  assert.match(fb.coverageNote, /78%/);
  assert.ok(fb.bullets.every(b => b.text.length > 150), 'mỗi chỉ số được giải thích đầy đủ');
});
