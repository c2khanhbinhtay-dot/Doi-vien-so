import { describe, it, expect } from 'vitest';
import { computeDeduction, computePeriodScores, computeMonthScores, assignRanks, round } from './scoring';
import { CRITERIA } from '../data/criteria';
import type { ClassRow, DisciplineRecord, LessonRecord, Week } from '../types';

const crit = (code: string) => {
  const c = CRITERIA.find(x => x.code === code)!;
  return { calculation_type: c.calc, deduction_rate: c.rate, min_deduction: c.min ?? null, max_deduction: c.max ?? null, max_per_session: c.cap ?? null };
};
const cls = (id: string, name = id): ClassRow => ({ id, class_name: name, grade: 6, school_year_id: 'y', homeroom_teacher_id: null, active: true });
let k = 0;
const les = (class_id: string, date: string, status: LessonRecord['status'], score = 0): LessonRecord => ({
  id: `l${++k}`, class_id, teacher_id: 't', subject_id: 's', timetable_id: null, lesson_date: date, session: 'sang', period_number: k,
  score, status, is_counted: status === 'graded', strengths: null, weaknesses: null, recommendation: null, submitted_at: null, created_at: '',
});
const dis = (class_id: string, date: string, total: number, status: DisciplineRecord['status'] = 'approved'): DisciplineRecord => ({
  id: `d${++k}`, class_id, student_id: null, criterion_id: 'c', recorded_by: 'u', occurrence_date: date, session: 'sang', quantity: 1,
  chosen_value: null, base_record_id: null, unit_deduction: total, total_deduction: total, description: null, source: 'codo',
  lesson_record_id: null, status, created_at: '',
});
const W = { from: '2026-12-07', to: '2026-12-12', base: 100, today: '2026-12-14' };

describe('Bộ kiểm thử nghiệm thu (mục 11 đặc tả)', () => {
  it('TC01 – Không trực nhật trừ đúng 5 điểm', () => expect(computeDeduction(crit('VS-02'), 1).total).toBe(5));
  it('TC02 – 2 học sinh không khăn quàng trừ 2 điểm', () => expect(computeDeduction(crit('YT-06'), 2).total).toBe(2));
  it('TC03 – GVBM nhập điểm 9 được tính vào TDTH', () => {
    const [r] = computePeriodScores({ ...W, classes: [cls('a')], discipline: [], lessons: [les('a', '2026-12-08', 'graded', 9)] });
    expect(r.lesson_count).toBe(1); expect(r.tdth_score).toBe(90);
  });
  it('TC04 – Không nhập điểm: lưu 0, không tính mẫu số', () => {
    const [r] = computePeriodScores({ ...W, classes: [cls('a')], discipline: [], lessons: [les('a', '2026-12-08', 'graded', 8), les('a', '2026-12-08', 'pending', 0)] });
    expect(r.lesson_count).toBe(1); expect(r.tdth_score).toBe(80); expect(r.missing_count).toBe(1);
  });
  it('TC05 – Nhập điểm 0: tính 0 và tính vào mẫu số', () => {
    const [r] = computePeriodScores({ ...W, classes: [cls('a')], discipline: [], lessons: [les('a', '2026-12-08', 'graded', 10), les('a', '2026-12-08', 'graded', 0)] });
    expect(r.lesson_count).toBe(2); expect(r.tdth_score).toBe(50);
  });
  it('TC06 – 3 tiết 9, 8, 10 → TDTH = 90', () => {
    const [r] = computePeriodScores({ ...W, classes: [cls('a')], discipline: [], lessons: [9, 8, 10].map(s => les('a', '2026-12-09', 'graded', s)) });
    expect(r.tdth_score).toBe(90);
  });
  it('TC07 – Có 1 tiết chưa chấm: không chia cho tiết đó; tiết hủy cũng không tính', () => {
    const [r] = computePeriodScores({ ...W, classes: [cls('a')], discipline: [], lessons: [les('a', '2026-12-09', 'graded', 9), les('a', '2026-12-09', 'graded', 8), les('a', '2026-12-09', 'pending'), les('a', '2026-12-09', 'cancelled')] });
    expect(r.lesson_count).toBe(2); expect(r.tdth_score).toBe(85);
  });
});

describe('Công thức tổng tuần / tháng / xếp hạng', () => {
  it('Điểm tuần = 100 − trừ đã duyệt + TDTH×10; vi phạm chưa duyệt/giải trình không tính', () => {
    const [r] = computePeriodScores({ ...W, classes: [cls('a')], lessons: [les('a', '2026-12-08', 'graded', 9)],
      discipline: [dis('a', '2026-12-08', 5), dis('a', '2026-12-09', 2, 'submitted'), dis('a', '2026-12-09', 3, 'disputed'), dis('a', '2026-12-09', 1, 'rejected'), dis('a', '2026-12-10', 1.5, 'locked')] });
    expect(r.discipline_total).toBe(6.5); expect(r.nenep_score).toBe(93.5); expect(r.total).toBe(183.5);
    expect(r.pending_count).toBe(1); expect(r.disputed_count).toBe(1);
  });
  it('Không lấy trung bình của trung bình ngày', () => {
    // Ngày 1: 1 tiết 10; ngày 2: 3 tiết 6 → TB đúng = 28/4 = 7 (không phải (10+6)/2 = 8)
    const [r] = computePeriodScores({ ...W, classes: [cls('a')], discipline: [], lessons: [les('a', '2026-12-08', 'graded', 10), ...[6, 6, 6].map(s => les('a', '2026-12-09', 'graded', s))] });
    expect(r.tdth_score).toBe(70);
  });
  it('Lớp chưa có tiết nào được chấm → chưa xếp hạng', () => {
    const [r] = computePeriodScores({ ...W, classes: [cls('a')], discipline: [], lessons: [les('a', '2026-12-08', 'pending')] });
    expect(r.total).toBeNull(); expect(r.rank).toBeNull();
  });
  it('Đồng điểm → đồng hạng (1, 1, 3)', () => {
    const rows = assignRanks([{ total: 180, rank: null }, { total: 190.004, rank: null }, { total: 190, rank: null }, { total: null, rank: null }]);
    expect(rows.map(r => r.rank)).toEqual([3, 1, 1, null]);
  });
  it('Điểm tháng = trung bình các tuần', () => {
    const weeks: Week[] = [
      { id: 'w1', school_year_id: 'y', week_number: 1, start_date: '2026-12-07', end_date: '2026-12-12', locked: false },
      { id: 'w2', school_year_id: 'y', week_number: 2, start_date: '2026-12-14', end_date: '2026-12-19', locked: false },
    ];
    const [m] = computeMonthScores({ classes: [cls('a')], weeks, base: 100, today: '2026-12-20',
      lessons: [les('a', '2026-12-08', 'graded', 9), les('a', '2026-12-15', 'graded', 8)],
      discipline: [dis('a', '2026-12-08', 4)] });
    // tuần 1: 96 + 90 = 186; tuần 2: 100 + 80 = 180 → tháng 183
    expect(m.week_totals).toEqual([186, 180]); expect(m.total).toBe(183);
  });
  it('Điểm đặc thù và điểm cộng được cộng vào tổng tuần', () => {
    const [r] = computePeriodScores({ ...W, classes: [cls('a')], discipline: [dis('a', '2026-12-08', 2)], lessons: [les('a', '2026-12-08', 'graded', 9)],
      bonuses: [{ id: 'b1', class_id: 'a', week_start: '2026-12-07', kind: 'cong', points: 3, reason: null, created_by: 'u', created_at: '' },
                { id: 'b2', class_id: 'a', week_start: '2026-12-07', kind: 'dac_thu', points: -1, reason: null, created_by: 'u', created_at: '' },
                { id: 'b3', class_id: 'a', week_start: '2026-12-14', kind: 'cong', points: 9, reason: null, created_by: 'u', created_at: '' }] });
    expect(r.cong).toBe(3); expect(r.dac_thu).toBe(-1); expect(r.total).toBe(98 + 90 + 3 - 1);
  });
  it('Mất trật tự đầu giờ: nhắc 4 lần vẫn chỉ trừ tối đa 3', () => expect(computeDeduction(crit('SH-02'), 4).total).toBe(3));
  it('Trực nhật không sạch: mức ngoài khoảng 1–5 bị từ chối', () => {
    expect(computeDeduction(crit('VS-03'), 1, 6).error).toBeTruthy();
    expect(computeDeduction(crit('VS-03'), 1, 3).total).toBe(3);
  });
  it('Gian lận: trừ gấp đôi lỗi gốc', () => expect(computeDeduction(crit('KH-21'), 1, null, 5).total).toBe(10));
  it('Làm tròn: 0,1 + 0,2', () => expect(round(0.1 + 0.2, 2)).toBe(0.3));
});
