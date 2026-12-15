// Nghiệp vụ dùng chung: tạo lịch tiết học, ghi vi phạm, chấm tiết, duyệt, giải trình, khóa tuần.
import type { Db } from './db';
import { nowIso } from './db';
import type {
  Appeal, ClassRow, Criterion, DisciplineRecord, LessonRecord, Session, Timetable, Week, ScoreSummary, BonusPoint,
} from '../types';
import { computeDeduction, computePeriodScores } from './scoring';
import { datesBetween, weekday, todayVN } from './dates';

export function isLocked(weeks: Week[], date: string) {
  return weeks.some(w => w.locked && date >= w.start_date && date <= w.end_date);
}

/** Tạo bản ghi tiết học "chưa chấm" từ thời khóa biểu cho khoảng ngày (không tạo trùng). */
export async function ensureLessons(db: Db, from: string, to: string, filter: { classIds?: string[]; teacherId?: string } = {}) {
  const q: { eq?: Record<string, unknown>; in?: Record<string, unknown[]> } = {};
  if (filter.teacherId) q.eq = { teacher_id: filter.teacherId };
  if (filter.classIds) q.in = { class_id: filter.classIds };
  const all = await db.list<Timetable>('timetables', q);
  const noGrade = new Set((await db.list<{ id: string; graded?: boolean }>('subjects')).filter(s => s.graded === false).map(s => s.id));
  const tts = all.filter(t => !noGrade.has(t.subject_id)); // SHDC, SHL… không tạo tiết chấm sổ TDTH
  if (!tts.length) return 0;
  const existing = await db.list<LessonRecord>('lesson_records', { ...q, gte: { lesson_date: from }, lte: { lesson_date: to } });
  const key = (c: string, d: string, s: string, p: number) => `${c}|${d}|${s}|${p}`;
  const have = new Set(existing.map(l => key(l.class_id, l.lesson_date, l.session, l.period_number)));
  const rows: Partial<LessonRecord>[] = [];
  for (const d of datesBetween(from, to)) {
    const wd = weekday(d);
    for (const tt of tts) {
      if (tt.weekday !== wd || tt.effective_from > d || (tt.effective_to && tt.effective_to < d)) continue;
      const k = key(tt.class_id, d, tt.session, tt.period_number);
      if (have.has(k)) continue; have.add(k);
      rows.push({
        class_id: tt.class_id, teacher_id: tt.teacher_id, subject_id: tt.subject_id, timetable_id: tt.id,
        lesson_date: d, session: tt.session, period_number: tt.period_number, score: 0, status: 'pending', is_counted: false,
        strengths: null, weaknesses: null, recommendation: null, submitted_at: null,
      });
    }
  }
  for (let i = 0; i < rows.length; i += 200) await db.insert('lesson_records', rows.slice(i, i + 200));
  return rows.length;
}

export interface NewViolation {
  class_id: string; criterion: Criterion; quantity: number; chosen_value?: number | null;
  base_deduction?: number | null; base_record_id?: string | null; student_id?: string | null;
  description?: string | null; date: string; session: Session; source: DisciplineRecord['source'];
  lesson_record_id?: string | null;
}

export async function submitViolations(db: Db, userId: string, weeks: Week[], items: NewViolation[], classes: ClassRow[], activeIds?: Set<string>) {
  if (!items.length) throw new Error('Chưa chọn lỗi nào');
  if (isLocked(weeks, items[0].date)) throw new Error('Tuần này đã khóa, không thể ghi thêm');
  // Chống trùng: cùng lớp, ngày, buổi, tiêu chí, học sinh (nếu có) và chưa bị bác
  const existing = await db.list<DisciplineRecord>('discipline_records', {
    eq: { occurrence_date: items[0].date, session: items[0].session },
    in: { class_id: [...new Set(items.map(i => i.class_id))] },
  });
  const rows: Partial<DisciplineRecord>[] = [];
  for (const it of items) {
    const dup = existing.find(e => e.class_id === it.class_id && e.criterion_id === it.criterion.id && (e.student_id ?? null) === (it.student_id ?? null) && e.status !== 'rejected' && !it.lesson_record_id && !e.lesson_record_id);
    if (dup) throw new Error(`Lỗi "${it.criterion.name}" của lớp này đã được ghi trong buổi. Mở lịch sử để sửa số lượng thay vì ghi trùng.`);
    const d = computeDeduction(it.criterion, it.quantity, it.chosen_value, it.base_deduction);
    if (d.error) throw new Error(`${it.criterion.name}: ${d.error}`);
    rows.push({
      class_id: it.class_id, student_id: it.student_id ?? null, criterion_id: it.criterion.id, recorded_by: userId,
      occurrence_date: it.date, session: it.session, quantity: it.quantity, chosen_value: it.chosen_value ?? null,
      base_record_id: it.base_record_id ?? null, unit_deduction: d.unit, total_deduction: d.total,
      description: it.description ?? null, source: it.source, lesson_record_id: it.lesson_record_id ?? null,
      status: 'submitted',
    });
  }
  const saved = await db.insert<DisciplineRecord>('discipline_records', rows);
  // Thông báo cho GVCN
  const byClass = new Map<string, number>();
  saved.forEach(s => byClass.set(s.class_id, (byClass.get(s.class_id) ?? 0) + 1));
  const notes = [...byClass].map(([cid, cnt]) => {
    const c = classes.find(x => x.id === cid);
    return c?.homeroom_teacher_id && (!activeIds || activeIds.has(c.homeroom_teacher_id)) ? { user_id: c.homeroom_teacher_id, title: `Lớp ${c.class_name}: ${cnt} ghi nhận nề nếp mới`, body: `Ngày ${items[0].date}. Vào "Lớp của tôi" để xem và giải trình nếu cần.`, is_read: false } : null;
  }).filter(Boolean);
  if (notes.length) await db.insert('notifications', notes as object[]).catch(() => undefined);
  return saved;
}

export async function setRecordStatus(db: Db, weeks: Week[], recs: DisciplineRecord[], status: 'approved' | 'rejected', reviewer: string) {
  for (const r of recs) {
    if (isLocked(weeks, r.occurrence_date)) throw new Error('Có bản ghi thuộc tuần đã khóa');
    await db.update<DisciplineRecord>('discipline_records', r.id, { status, reviewed_by: reviewer, reviewed_at: nowIso() });
  }
}

export async function gradeLesson(db: Db, weeks: Week[], l: LessonRecord, patch: Partial<LessonRecord>) {
  if (isLocked(weeks, l.lesson_date)) throw new Error('Tuần này đã khóa, không thể sửa điểm');
  const status = patch.status ?? l.status;
  const score = status === 'graded' ? Number(patch.score ?? l.score) : 0;
  if (status === 'graded' && (Number.isNaN(score) || score < 0 || score > 10)) throw new Error('Điểm phải từ 0 đến 10');
  return db.update<LessonRecord>('lesson_records', l.id, {
    ...patch, status, score, is_counted: status === 'graded', submitted_at: status === 'graded' ? nowIso() : null,
  });
}

export async function createAppeal(db: Db, a: Partial<Appeal>, weeks: Week[], date: string) {
  if (isLocked(weeks, date)) throw new Error('Tuần đã khóa, không thể gửi giải trình');
  if (!a.reason || a.reason.trim().length < 10) throw new Error('Lý do giải trình cần ít nhất 10 ký tự');
  const pending = await db.list<Appeal>('appeals', { eq: { record_id: a.record_id!, status: 'pending' } });
  if (pending.length) throw new Error('Bản ghi này đã có giải trình đang chờ xử lý');
  const [saved] = await db.insert<Appeal>('appeals', { ...a, status: 'pending' });
  // Trên Supabase, trigger trg_appeal_dispute tự chuyển trạng thái bản ghi sang 'disputed'
  if (a.record_type === 'discipline' && db.mode === 'local') await db.update('discipline_records', a.record_id!, { status: 'disputed' });
  return saved;
}

export async function resolveAppeal(db: Db, ap: Appeal, accept: boolean, resolution: string, reviewer: string, weeks: Week[]) {
  if (ap.record_type === 'discipline') {
    const [rec] = await db.list<DisciplineRecord>('discipline_records', { eq: { id: ap.record_id } });
    if (rec && isLocked(weeks, rec.occurrence_date)) throw new Error('Tuần đã khóa');
    // Chấp nhận giải trình → hủy điểm trừ; Không chấp nhận → giữ điểm trừ
    if (rec) await db.update('discipline_records', rec.id, { status: accept ? 'rejected' : 'approved', reviewed_by: reviewer, reviewed_at: nowIso() });
  } else {
    const [les] = await db.list<LessonRecord>('lesson_records', { eq: { id: ap.record_id } });
    if (les && accept && ap.proposed_score !== null) await gradeLesson(db, weeks, les, { status: 'graded', score: Number(ap.proposed_score) });
  }
  await db.update<Appeal>('appeals', ap.id, { status: accept ? 'accepted' : 'rejected', resolution, resolved_by: reviewer, resolved_at: nowIso() });
  await db.insert('notifications', { user_id: ap.submitted_by, title: `Giải trình ${accept ? 'được chấp nhận' : 'không được chấp nhận'}`, body: resolution, is_read: false }).catch(() => undefined);
}

/** Khóa tuần: chốt bảng điểm vào score_summaries, chuyển bản ghi đã duyệt sang 'locked'. */
export async function lockWeek(db: Db, w: Week, classes: ClassRow[], base: number) {
  const { discipline: disc, lessons, bonuses } = await loadPeriod(db, w.start_date, w.end_date);
  const open = disc.filter(d => ['submitted', 'under_review', 'disputed'].includes(d.status));
  if (open.length) throw new Error(`Còn ${open.length} bản ghi vi phạm chưa duyệt/giải trình. Xử lý hết trước khi khóa tuần.`);
  const scores = computePeriodScores({ classes, discipline: disc, lessons, bonuses, from: w.start_date, to: w.end_date, base, today: todayVN() });
  const old = await db.list<ScoreSummary>('score_summaries', { eq: { period_type: 'week', period_start: w.start_date } });
  for (const o of old) await db.remove('score_summaries', o.id);
  await db.insert<ScoreSummary>('score_summaries', scores.map(s => ({
    class_id: s.class_id, period_type: 'week' as const, period_start: w.start_date, period_end: w.end_date,
    discipline_total: s.discipline_total, nenep_score: s.nenep_score, lesson_score_sum: s.lesson_sum, lesson_count: s.lesson_count,
    lesson_average: s.lesson_average, tdth_score: s.tdth_score, total_score: s.total, missing_lesson_count: s.missing_count,
    ranking: s.rank, status: 'locked', calculated_at: nowIso(),
  })));
  for (const d of disc.filter(x => x.status === 'approved')) await db.update('discipline_records', d.id, { status: 'locked' });
  await db.update('weeks', w.id, { locked: true });
}

export async function unlockWeek(db: Db, w: Week) {
  const disc = await db.list<DisciplineRecord>('discipline_records', { eq: { status: 'locked' }, gte: { occurrence_date: w.start_date }, lte: { occurrence_date: w.end_date } });
  await db.update('weeks', w.id, { locked: false });
  for (const d of disc) await db.update('discipline_records', d.id, { status: 'approved' });
}

export async function loadPeriod(db: Db, from: string, to: string, classIds?: string[]) {
  const inq = classIds ? { in: { class_id: classIds } } : {};
  const [discipline, lessons, bonuses] = await Promise.all([
    db.list<DisciplineRecord>('discipline_records', { ...inq, gte: { occurrence_date: from }, lte: { occurrence_date: to }, order: ['occurrence_date', false] }),
    db.list<LessonRecord>('lesson_records', { ...inq, gte: { lesson_date: from }, lte: { lesson_date: to }, order: ['lesson_date'] }),
    db.list<BonusPoint>('bonus_points', { ...inq, gte: { week_start: from }, lte: { week_start: to } }).catch(() => [] as BonusPoint[]),
  ]);
  return { discipline, lessons, bonuses };
}
