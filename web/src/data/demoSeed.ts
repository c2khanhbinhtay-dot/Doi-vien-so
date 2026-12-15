// Dữ liệu mẫu cho chế độ dùng thử. Tên lớp, giáo viên, học sinh là GIẢ ĐỊNH.
import { CRITERIA, CRITERIA_GROUPS } from './criteria';
import { computeDeduction } from '../lib/scoring';
import { addDays, datesBetween, todayVN, weekday, mondayOf } from '../lib/dates';
import type { Role } from '../types';

type Row = Record<string, unknown>;
let n = 0;
const id = (p: string) => `${p}-${(++n).toString(16).padStart(8, '0')}-demo`;

function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }

export const DEMO_PASSWORD = '123456';

export function buildDemoSeed(): Record<string, Row[]> {
  n = 0;
  const r = rng(20261214);
  const now = new Date().toISOString();
  const t: Record<string, Row[]> = {};
  const push = (tb: string, row: Row) => { (t[tb] ??= []).push(row); return row; };

  // Năm học & tuần (tuần học Thứ Hai → Thứ Bảy)
  const sy = push('school_years', { id: id('sy'), name: '2026-2027', start_date: '2026-09-07', end_date: '2027-05-29', is_active: true });
  for (let i = 0; i < 37; i++) {
    const s = addDays('2026-09-07', i * 7);
    push('weeks', { id: id('wk'), school_year_id: sy.id, week_number: i + 1, start_date: s, end_date: addDays(s, 5), locked: false });
  }

  // Cấu hình
  push('scoring_configs', { id: id('cf'), config_key: 'diem_nen_tuan', config_value: { value: 100, note: 'Điểm nền nề nếp mỗi tuần' }, effective_from: '2025-08-21' });
  push('scoring_configs', { id: id('cf'), config_key: 'tdth_buoc_diem', config_value: { value: 1, note: 'Bước điểm khi chấm nhanh' }, effective_from: '2025-08-21' });
  push('scoring_configs', { id: id('cf'), config_key: 'tdth_he_so', config_value: { value: 10, note: 'Điểm TDTH = trung bình × 10' }, effective_from: '2025-08-21' });

  // Tiêu chí
  const groupId: Record<string, string> = {};
  CRITERIA_GROUPS.forEach(g => { const row = push('criteria_groups', { id: id('cg'), code: g.code, name: g.name, sort_order: g.order }); groupId[g.code] = row.id as string; });
  const crit: Row[] = CRITERIA.map(c => push('criteria', {
    id: id('cr'), group_id: groupId[c.group], code: c.code, name: c.name, calculation_type: c.calc,
    deduction_rate: c.rate, min_deduction: c.min ?? null, max_deduction: c.max ?? null, unit: c.unit,
    max_per_session: c.cap ?? null, requires_evidence: !!c.evidence, active: true,
    effective_from: '2025-08-21', effective_to: null, note: c.note ?? null, source: c.source, gvbm_can_record: !!c.gvbm, report_col: c.col ?? null,
  }));

  // Môn học
  const subjNames = ['Toán', 'Ngữ văn', 'Tiếng Anh', 'Khoa học tự nhiên', 'Lịch sử và Địa lí', 'Giáo dục công dân', 'Tin học', 'Công nghệ', 'Giáo dục thể chất', 'Nghệ thuật', 'Hoạt động trải nghiệm', 'Giáo dục địa phương'];
  const subjects = subjNames.map(s => push('subjects', { id: id('sb'), subject_name: s }));

  // Tài khoản
  const user = (username: string, full_name: string, roles: Role[]) => {
    const u = push('profiles', { id: id('us'), username, full_name, phone: null, status: 'active', created_at: now });
    push('local_passwords', { id: id('pw'), user_id: u.id, password: DEMO_PASSWORD });
    roles.forEach(role => push('user_roles', { id: id('ur'), user_id: u.id, role }));
    return u;
  };
  user('tpt', 'Tổng phụ trách Đội (mẫu)', ['admin']);
  user('ldt', 'Liên đội trưởng (mẫu)', ['ldt']);
  const teacherNames = ['Nguyễn Văn An', 'Trần Thị Bình', 'Lê Minh Châu', 'Phạm Thị Dung', 'Huỳnh Văn Em', 'Võ Thị Giang', 'Đặng Quốc Hải', 'Bùi Thị Hoa', 'Đỗ Văn Khoa', 'Ngô Thị Lan', 'Dương Văn Minh', 'Lý Thị Ngọc', 'Trương Văn Phát', 'Mai Thị Quyên', 'Hồ Văn Sang', 'Tạ Thị Thảo', 'Lâm Văn Tùng', 'Châu Thị Uyên', 'Phan Văn Vinh'];
  const teachers = teacherNames.map((nm, i) => user(`gv${String(i + 1).padStart(2, '0')}`, nm, ['gvcn', 'gvbm']));
  teachers.forEach(t => { t.short_name = String(t.full_name).split(' ').pop(); });
  const codo = [user('codo1', 'Cờ đỏ 1 (mẫu)', ['codo']), user('codo2', 'Cờ đỏ 2 (mẫu)', ['codo'])];

  // Lớp
  // Danh sách lớp thật năm học 2026–2027 (19 lớp)
  const classNames = ['6A', '6B', '6C', '6D', '6E', '7A', '7B', '7C', '7D', '7E', '8A', '8B', '8C', '8D', '9A', '9B', '9C', '9D', '9E'];
  const classes = classNames.map((cn, i) => push('classes', {
    id: id('cl'), school_year_id: sy.id, class_name: cn, grade: Number(cn[0]), homeroom_teacher_id: teachers[i].id, active: true,
  }));
  classes.forEach((c, i) => {
    push('class_assignments', { id: id('ca'), user_id: teachers[i].id, class_id: c.id, assignment_type: 'gvcn', weekday: null, session: null, valid_from: '2026-09-07', valid_to: null });
    push('class_assignments', { id: id('ca'), user_id: codo[c.grade as number <= 7 ? 0 : 1].id, class_id: c.id, assignment_type: 'codo', weekday: null, session: null, valid_from: '2026-09-07', valid_to: null });
    const b = user(`bcs${(c.class_name as string).toLowerCase()}`, `Lớp trưởng ${c.class_name} (mẫu)`, ['bcs']);
    push('class_assignments', { id: id('ca'), user_id: b.id, class_id: c.id, assignment_type: 'bcs', weekday: null, session: null, valid_from: '2026-09-07', valid_to: null });
    // Học sinh mẫu
    const ho = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Huỳnh', 'Võ', 'Đặng', 'Bùi'];
    const ten = ['An', 'Bảo', 'Chi', 'Duy', 'Hân', 'Khang', 'Linh', 'My', 'Nam', 'Phúc', 'Quân', 'Tâm', 'Thư', 'Vy'];
    for (let k = 0; k < 14; k++) push('students', { id: id('st'), class_id: c.id, full_name: `${ho[(k + i) % 8]} ${['Gia', 'Minh', 'Ngọc', 'Thanh'][k % 4]} ${ten[k]}`, code: `${c.class_name}-${String(k + 1).padStart(2, '0')}`, gender: k % 2 ? 'Nữ' : 'Nam', active: true });
  });

  // Thời khóa biểu: Thứ Hai–Thứ Sáu 5 tiết buổi sáng, Thứ Bảy 4 tiết
  classes.forEach((c, ci) => {
    for (let wd = 1; wd <= 6; wd++) {
      const periods = wd === 6 ? 4 : 5;
      for (let p = 1; p <= periods; p++) {
        const ti = (ci + p + wd) % teachers.length;
        push('timetables', { id: id('tt'), class_id: c.id, teacher_id: teachers[ti].id, subject_id: subjects[ti % subjects.length].id, weekday: wd, session: [7, 9].includes(c.grade as number) ? 'sang' : 'chieu', period_number: p, effective_from: '2026-09-07', effective_to: null });
      }
    }
  });

  // Dữ liệu 3 tuần gần nhất (để xem bảng xếp hạng, biểu đồ)
  const today = todayVN();
  const startDemo = addDays(mondayOf(today), -14);
  const tts = t.timetables;
  for (const d of datesBetween(startDemo, today)) {
    const wd = weekday(d); if (wd === 7) continue;
    for (const tt of tts.filter(x => x.weekday === wd)) {
      const isToday = d === today;
      const roll = r();
      let status = 'graded'; let score = Math.round((7 + r() * 3) * 2) / 2;
      if (isToday && roll < 0.7) status = 'pending';
      else if (roll < 0.04) status = 'pending';
      else if (roll < 0.05) { status = 'cancelled'; }
      if (status !== 'graded') score = 0;
      push('lesson_records', {
        id: id('ls'), class_id: tt.class_id, teacher_id: tt.teacher_id, subject_id: tt.subject_id, timetable_id: tt.id,
        lesson_date: d, session: tt.session, period_number: tt.period_number, score, status, is_counted: status === 'graded',
        strengths: status === 'graded' && score >= 9 ? 'Lớp tập trung, phát biểu xây dựng bài tốt.' : null,
        weaknesses: status === 'graded' && score < 8 ? 'Một số học sinh mất trật tự, chưa chuẩn bị bài.' : null,
        recommendation: null, submitted_at: status === 'graded' ? now : null, created_at: now,
      });
    }
    // Vi phạm nề nếp ngẫu nhiên
    const common = ['VS-02', 'VS-03', 'SH-01', 'SH-02', 'YT-05', 'YT-06', 'YT-04', 'YT-08', 'CC-02', 'VS-05', 'YT-10'];
    classes.forEach((c, ci) => {
      const times = Math.floor(r() * (ci % 4 === 3 ? 3 : 2));
      for (let k = 0; k < times; k++) {
        const code = common[Math.floor(r() * common.length)];
        const cr = crit.find(x => x.code === code)!;
        const qty = cr.calculation_type === 'per_student' ? 1 + Math.floor(r() * 3) : cr.calculation_type === 'stepped' ? 1 + Math.floor(r() * 2) : 1;
        const chosen = cr.calculation_type === 'range' ? 2 : null;
        const ded = computeDeduction(cr as never, qty, chosen);
        const st = d === today ? 'submitted' : r() < 0.06 ? 'disputed' : 'approved';
        push('discipline_records', {
          id: id('dr'), class_id: c.id, student_id: null, criterion_id: cr.id, recorded_by: codo[(c.grade as number) <= 7 ? 0 : 1].id,
          occurrence_date: d, session: [7, 9].includes(c.grade as number) ? 'sang' : 'chieu', quantity: qty, chosen_value: chosen, base_record_id: null,
          unit_deduction: ded.unit, total_deduction: ded.total, description: null, source: 'codo', lesson_record_id: null,
          status: st, created_at: now, reviewed_by: null, reviewed_at: null,
        });
      }
    });
  }

  push('plans', { id: id('pl'), title: 'Hội trại mừng ngày thành lập QĐND Việt Nam 22/12', start_date: '2026-12-19', end_date: '2026-12-22', content: 'Các chi đội chuẩn bị trại, tiết mục văn nghệ, trò chơi dân gian.', owner_name: 'Ban chỉ huy Liên đội', progress: 40, created_by: t.profiles[0].id, created_at: now });
  push('plans', { id: id('pl'), title: 'Phong trào "Kế hoạch nhỏ" học kỳ I', start_date: '2026-12-01', end_date: '2026-12-31', content: 'Thu gom giấy vụn, chai nhựa theo chi đội.', owner_name: 'Liên đội trưởng', progress: 60, created_by: t.profiles[0].id, created_at: now });
  for (const tb of ['bonus_points', 'student_private', 'inspections', 'appeals', 'evidence', 'self_reports', 'weekly_reports', 'contributions', 'notifications', 'audit_logs', 'score_summaries']) t[tb] ??= [];
  return t;
}
