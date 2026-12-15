// ===================== BỘ TÍNH ĐIỂM CHÍNH THỨC =====================
// Điểm tuần  = Điểm nền nề nếp (100) − Σ điểm trừ đã xác nhận + TDTH tuần × hệ số (mặc định 10)
// TDTH tuần  = Σ điểm các tiết ĐÃ CHẤM trong tuần / số tiết đã chấm  (không lấy TB của TB ngày)
// + Điểm đặc thù + Điểm cộng (Tổng phụ trách nhập theo tuần)
// Điểm tháng = trung bình cộng Điểm tuần của các tuần thuộc tháng
// Đồng điểm (làm tròn 2 chữ số) → đồng hạng (1, 1, 3 …)
// Chỉ bản ghi vi phạm 'approved' hoặc 'locked' được tính.
// Tiết 'pending' (chưa chấm), 'cancelled', 'not_held' không vào mẫu số.

import type { Criterion, DisciplineRecord, LessonRecord, ClassRow, Week, BonusPoint } from '../types';

/** Hệ số nhân điểm TDTH (mặc định 10) – Admin cấu hình được (scoring_configs.tdth_he_so) */
let tdthFactor = 10;
export function setTdthFactor(f: number) { if (f > 0) tdthFactor = f; }
export function getTdthFactor() { return tdthFactor; }

export const OFFICIAL_STATUSES = ['approved', 'locked'] as const;

/** Làm tròn số học thập phân (tránh lỗi dấu phẩy động) */
export function round(n: number, d = 2): number {
  const f = Math.pow(10, d);
  return Math.round((n + Number.EPSILON) * f) / f;
}

export function fmt(n: number | null | undefined, d = 2): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return round(n, d).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** Tính điểm trừ cho một lần ghi nhận theo kiểu tính của tiêu chí. */
export function computeDeduction(
  c: Pick<Criterion, 'calculation_type' | 'deduction_rate' | 'min_deduction' | 'max_deduction' | 'max_per_session'>,
  quantity: number,
  chosenValue?: number | null,
  baseDeduction?: number | null,
): { unit: number; total: number; error?: string } {
  const q = Number(quantity) || 0;
  const rate = Number(c.deduction_rate) || 0;
  let unit = rate;
  let total = 0;
  switch (c.calculation_type) {
    case 'per_student': case 'per_occurrence': case 'per_session': case 'per_item': case 'fixed':
      if (q <= 0) return { unit, total: 0, error: 'Số lượng phải lớn hơn 0' };
      total = rate * q; break;
    case 'stepped':
      if (q <= 0) return { unit, total: 0, error: 'Số lần nhắc phải lớn hơn 0' };
      total = rate * q; break;
    case 'range': {
      const v = Number(chosenValue);
      const mn = Number(c.min_deduction ?? 0), mx = Number(c.max_deduction ?? 0);
      if (chosenValue === null || chosenValue === undefined || Number.isNaN(v)) return { unit: 0, total: 0, error: 'Chọn mức trừ' };
      if (v < mn || v > mx) return { unit: v, total: 0, error: `Mức trừ phải từ ${mn} đến ${mx}` };
      unit = v; total = v * (q > 0 ? q : 1); break;
    }
    case 'multiplier':
      if (baseDeduction === null || baseDeduction === undefined) return { unit: rate, total: 0, error: 'Chọn lỗi gốc bị gian lận' };
      unit = rate; total = rate * Number(baseDeduction); break;
    case 'manual': {
      const v = Number(chosenValue);
      if (Number.isNaN(v) || v < 0) return { unit: 0, total: 0, error: 'Nhập điểm trừ' };
      unit = v; total = v; break;
    }
  }
  if (c.max_per_session !== null && c.max_per_session !== undefined && total > Number(c.max_per_session)) {
    total = Number(c.max_per_session);
  }
  return { unit, total: round(total, 4) };
}

export interface ClassScore {
  class_id: string; class_name: string; grade: number;
  discipline_total: number; discipline_count: number; pending_count: number; disputed_count: number;
  nenep_score: number;
  lesson_sum: number; lesson_count: number; missing_count: number;
  lesson_average: number | null; tdth_score: number | null;
  dac_thu: number; cong: number;
  total: number | null; rank: number | null;
}

/** Xếp hạng có đồng hạng, so sánh trên điểm làm tròn 2 chữ số. */
export function assignRanks<T extends { total: number | null; rank: number | null }>(rows: T[]): T[] {
  const ranked = rows.filter(r => r.total !== null).sort((a, b) => round(b.total!, 2) - round(a.total!, 2));
  let prev: number | null = null; let prevRank = 0;
  ranked.forEach((r, i) => {
    const v = round(r.total!, 2);
    r.rank = prev !== null && v === prev ? prevRank : i + 1;
    prev = v; prevRank = r.rank;
  });
  rows.filter(r => r.total === null).forEach(r => { r.rank = null; });
  return rows;
}

export function inRange(d: string, from: string, to: string) { return d >= from && d <= to; }

export function computePeriodScores(opts: {
  classes: ClassRow[]; discipline: DisciplineRecord[]; lessons: LessonRecord[];
  from: string; to: string; base: number; today?: string; factor?: number; bonuses?: BonusPoint[];
}): ClassScore[] {
  const { classes, discipline, lessons, from, to, base } = opts;
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const factor = opts.factor ?? tdthFactor;
  const rows: ClassScore[] = classes.filter(c => c.active !== false).map(c => {
    const d = discipline.filter(r => r.class_id === c.id && inRange(r.occurrence_date, from, to));
    const official = d.filter(r => (OFFICIAL_STATUSES as readonly string[]).includes(r.status));
    const dedTotal = official.reduce((s, r) => s + Number(r.total_deduction || 0), 0);
    const ls = lessons.filter(l => l.class_id === c.id && inRange(l.lesson_date, from, to));
    const graded = ls.filter(l => l.status === 'graded' && l.is_counted);
    const sum = graded.reduce((s, l) => s + Number(l.score), 0);
    const cnt = graded.length;
    const avg = cnt > 0 ? sum / cnt : null;
    const tdth = avg === null ? null : avg * factor;
    const nenep = base - dedTotal;
    const bs = (opts.bonuses ?? []).filter(b => b.class_id === c.id && inRange(b.week_start, from, to));
    const dac = bs.filter(b => b.kind === 'dac_thu').reduce((a, b) => a + Number(b.points), 0);
    const cong = bs.filter(b => b.kind === 'cong').reduce((a, b) => a + Number(b.points), 0);
    return {
      class_id: c.id, class_name: c.class_name, grade: c.grade,
      discipline_total: round(dedTotal, 4), discipline_count: official.filter(r => r.total_deduction > 0).length,
      pending_count: d.filter(r => r.status === 'submitted' || r.status === 'under_review').length,
      disputed_count: d.filter(r => r.status === 'disputed').length,
      nenep_score: round(nenep, 4),
      lesson_sum: round(sum, 4), lesson_count: cnt,
      missing_count: ls.filter(l => l.status === 'pending' && l.lesson_date <= today).length,
      lesson_average: avg === null ? null : round(avg, 4),
      tdth_score: tdth === null ? null : round(tdth, 4),
      dac_thu: round(dac, 4), cong: round(cong, 4),
      total: tdth === null ? null : round(nenep + tdth + dac + cong, 4),
      rank: null,
    };
  });
  return assignRanks(rows);
}

export interface MonthScore {
  class_id: string; class_name: string; grade: number;
  week_totals: (number | null)[]; weeks_counted: number;
  discipline_total: number; lesson_sum: number; lesson_count: number;
  tdth_month: number | null; total: number | null; rank: number | null;
}

/** Tuần thuộc tháng theo ngày bắt đầu tuần (thứ Hai). */
export function weeksInMonth(weeks: Week[], year: number, month: number): Week[] {
  const key = `${year}-${String(month).padStart(2, '0')}`;
  return weeks.filter(w => w.start_date.slice(0, 7) === key).sort((a, b) => a.week_number - b.week_number);
}

export function computeMonthScores(opts: {
  classes: ClassRow[]; discipline: DisciplineRecord[]; lessons: LessonRecord[]; weeks: Week[]; base: number; today?: string; factor?: number; bonuses?: BonusPoint[];
}): MonthScore[] {
  const perWeek = opts.weeks.map(w => computePeriodScores({ ...opts, from: w.start_date, to: w.end_date }));
  const rows: MonthScore[] = opts.classes.filter(c => c.active !== false).map(c => {
    const ws = perWeek.map(pw => pw.find(r => r.class_id === c.id)!);
    const totals = ws.map(w => w?.total ?? null);
    const valid = totals.filter((t): t is number => t !== null);
    const lessonSum = ws.reduce((s, w) => s + (w?.lesson_sum ?? 0), 0);
    const lessonCnt = ws.reduce((s, w) => s + (w?.lesson_count ?? 0), 0);
    return {
      class_id: c.id, class_name: c.class_name, grade: c.grade,
      week_totals: totals, weeks_counted: valid.length,
      discipline_total: round(ws.reduce((s, w) => s + (w?.discipline_total ?? 0), 0), 4),
      lesson_sum: lessonSum, lesson_count: lessonCnt,
      tdth_month: lessonCnt > 0 ? round((lessonSum / lessonCnt) * (opts.factor ?? tdthFactor), 4) : null,
      total: valid.length ? round(valid.reduce((a, b) => a + b, 0) / valid.length, 4) : null,
      rank: null,
    };
  });
  return assignRanks(rows);
}

export function sortByRank<T extends { rank: number | null; class_name: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.rank ?? 9999) - (b.rank ?? 9999) || a.class_name.localeCompare(b.class_name, 'vi', { numeric: true }));
}
