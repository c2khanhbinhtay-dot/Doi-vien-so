// Mẫu Excel nhập nhanh dữ liệu: Tài khoản, Lớp, Học sinh, Phân công, Thời khóa biểu, Môn học, Tiêu chí.
// Có thể tải mẫu cho TỪNG chức năng hoặc mẫu đầy đủ; kiểm tra lỗi từng dòng trước khi ghi.
import type { Core } from './app';
import type { Db } from './db';
import type { CalcType, CriterionSource } from '../data/criteria';
import type { AssignmentType, ClassAssignment, ClassRow, Criterion, Profile, Role, Session, Student, StudentPrivate, Timetable } from '../types';
import { saveFile } from './export';
import { addDays, todayVN } from './dates';
import { SCHOOL } from '../config';

// ---------------------------------------------------------------- Bảng tra cứu
const CALC_VI: Record<CalcType, string> = { per_student: 'Theo học sinh', per_occurrence: 'Theo lần', per_session: 'Theo buổi', per_item: 'Theo loại', fixed: 'Cố định', range: 'Theo khoảng', stepped: 'Bậc thang', multiplier: 'Hệ số', manual: 'Thủ công' };
const SRC_VI: Record<CriterionSource, string> = { QC_NENEP: 'Nề nếp', TDTH_GHI: 'GVBM ghi', TDTH_TRU_TIET: 'Trừ điểm tiết', TDTH_PHOI_HOP: 'Phối hợp' };
const ROLE_VI: Record<AssignmentType, string> = { gvcn: 'GVCN', gvbm: 'GVBM', codo: 'Cờ đỏ', bcs: 'Ban cán sự' };
const ALL_ROLE_VI: Record<Role, string> = { admin: 'Tổng phụ trách', ldt: 'Liên đội trưởng', ...ROLE_VI };
function norm(s: unknown) { return String(s ?? '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' '); }
const rev = <K extends string>(m: Record<K, string>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [norm(v as string), k])) as Record<string, K>;
const CALC_BY = { ...rev(CALC_VI), ...Object.fromEntries(Object.keys(CALC_VI).map(k => [k, k])) } as Record<string, CalcType>;
const SRC_BY = { ...rev(SRC_VI), ...Object.fromEntries(Object.keys(SRC_VI).map(k => [k.toLowerCase(), k])) } as Record<string, CriterionSource>;
const ROLE_BY = { ...rev(ROLE_VI), gvcn: 'gvcn', gvbm: 'gvbm', codo: 'codo', 'co do': 'codo', bcs: 'bcs', 'ban can su': 'bcs', 'chủ nhiệm': 'gvcn', 'bộ môn': 'gvbm' } as Record<string, AssignmentType>;
const ANY_ROLE_BY = { ...ROLE_BY, ...rev(ALL_ROLE_VI), admin: 'admin', ldt: 'ldt', 'tpt': 'admin', 'tổng phụ trách đội': 'admin', 'liên đội trưởng': 'ldt' } as Record<string, Role>;
const yes = (v: unknown) => ['x', 'có', 'co', 'yes', '1', 'true', 'đúng'].includes(norm(v));
const numOrNull = (v: unknown) => { const s = String(v ?? '').trim().replace(',', '.'); if (s === '') return null; const n = Number(s); return Number.isFinite(n) ? n : NaN; };
export const className = (v: unknown) => String(v ?? '').trim().replace(/^lớp\s*/i, '').toUpperCase();
const sessionOf = (v: unknown): Session | null | 'bad' => { const s = norm(v); if (!s) return null; if (['sáng', 'sang', 's'].includes(s)) return 'sang'; if (['chiều', 'chieu', 'c'].includes(s)) return 'chieu'; return 'bad'; };
const weekdayOf = (v: unknown): number | null | 'bad' => { const s = norm(v).replace(/^thứ\s*/, ''); if (!s) return null; const n = Number(s); if (n >= 2 && n <= 7) return n - 1; if (s === 'cn' || s === 'chủ nhật') return 7; return 'bad'; };
/** Ngày sinh: dd/mm/yyyy, d/m/yyyy, yyyy-mm-dd hoặc ô ngày của Excel → 'YYYY-MM-DD' */
export function dateOf(v: string): string | null | 'bad' {
  const s = v.trim(); if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return ok(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); if (m) return ok(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  if (/^\d{5}$/.test(s)) { const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000); return d.toISOString().slice(0, 10); }
  return 'bad';
  function ok(y: number, mo: number, d: number) { if (y < 1990 || y > 2030 || mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return 'bad' as const; return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
}
const vnDate = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const cleanPhone = (v: string) => v.replace(/[^\d+]/g, '');

// ---------------------------------------------------------------- Định nghĩa các trang mẫu
interface Col { h: string; w: number; req?: boolean; list?: string[]; note?: string; text?: boolean }
const SHEETS = {
  TaiKhoan: { title: 'Tài khoản', file: 'Mau_nhap_tai_khoan', cols: [
    { h: 'Họ và tên', w: 28, req: true }, { h: 'Tên đăng nhập', w: 20, req: true, note: '3–30 ký tự: chữ thường không dấu, số, dấu chấm, gạch dưới' },
    { h: 'Mật khẩu ban đầu', w: 18, req: true, text: true, note: 'tối thiểu 6 ký tự; người dùng nên đổi sau lần đăng nhập đầu' },
    { h: 'Vai trò', w: 28, list: ['GVCN, GVBM', 'GVBM', 'Cờ đỏ', 'Ban cán sự', 'Liên đội trưởng', 'Tổng phụ trách'], note: 'nhiều vai trò cách nhau dấu phẩy' },
    { h: 'Số điện thoại', w: 15, text: true },
    { h: 'Tên trong TKB', w: 18, note: 'tên ngắn ghi trên thời khóa biểu, vd T.Toàn; nhiều tên cách nhau dấu phẩy' },
  ] as Col[] },
  Lop: { title: 'Lớp học', file: 'Mau_nhap_lop', cols: [{ h: 'Tên lớp', w: 12, req: true, note: 'vd 6A (có thể ghi "Lớp 6A")' }, { h: 'Khối', w: 8, req: true, list: ['6', '7', '8', '9'] }, { h: 'Tên đăng nhập GVCN', w: 22, note: 'tài khoản GV đã có, hoặc có trong trang TaiKhoan cùng file' }, { h: 'Đang hoạt động', w: 14, list: ['x', ''], note: 'x = có' }] as Col[] },
  HocSinh: { title: 'Học sinh', file: 'Mau_nhap_hoc_sinh', cols: [
    { h: 'Lớp', w: 8, req: true }, { h: 'Họ và tên', w: 28, req: true }, { h: 'Mã học sinh', w: 14, text: true }, { h: 'Giới tính', w: 9, list: ['Nam', 'Nữ'] },
    { h: 'Ngày sinh', w: 12, text: true, note: 'dd/mm/yyyy, vd 05/09/2014' }, { h: 'Nơi ở hiện tại', w: 40 }, { h: 'Số điện thoại', w: 15, text: true, note: 'SĐT phụ huynh/học sinh' },
  ] as Col[] },
  PhanCong: { title: 'Phân công', file: 'Mau_nhap_phan_cong', cols: [{ h: 'Tên đăng nhập', w: 22, req: true }, { h: 'Vai trò', w: 14, req: true, list: Object.values(ROLE_VI) }, { h: 'Lớp', w: 8, req: true }, { h: 'Thứ', w: 8, list: ['2', '3', '4', '5', '6', '7'], note: 'trống = mọi ngày (cờ đỏ)' }, { h: 'Buổi', w: 10, list: ['Sáng', 'Chiều'], note: 'trống = cả hai buổi' }] as Col[] },
  TKB: { title: 'Thời khóa biểu', file: 'Mau_nhap_thoi_khoa_bieu', cols: [{ h: 'Lớp', w: 8, req: true }, { h: 'Thứ', w: 6, req: true, list: ['2', '3', '4', '5', '6', '7'] }, { h: 'Buổi', w: 9, req: true, list: ['Sáng', 'Chiều'] }, { h: 'Tiết', w: 6, req: true, list: ['1', '2', '3', '4', '5'] }, { h: 'Môn', w: 24, req: true }, { h: 'Tên đăng nhập GV', w: 22, req: true }] as Col[] },
  MonHoc: { title: 'Môn học', file: 'Mau_nhap_mon_hoc', cols: [{ h: 'Tên môn', w: 30, req: true }] as Col[] },
  TieuChi: { title: 'Tiêu chí', file: 'Mau_nhap_tieu_chi', cols: [
    { h: 'Mã', w: 9, req: true }, { h: 'Nội dung lỗi', w: 48, req: true }, { h: 'Mã nhóm', w: 9, req: true }, { h: 'Tên nhóm', w: 30, note: 'chỉ cần khi tạo nhóm mới' },
    { h: 'Nơi ghi nhận', w: 14, list: Object.values(SRC_VI) }, { h: 'Cách tính', w: 14, req: true, list: Object.values(CALC_VI) },
    { h: 'Mức trừ', w: 9 }, { h: 'Mức thấp nhất', w: 9 }, { h: 'Mức cao nhất', w: 9 }, { h: 'Đơn vị', w: 12 }, { h: 'Tối đa/buổi', w: 9 },
    { h: 'Cần ảnh', w: 8, list: ['x', ''] }, { h: 'GVBM ghi', w: 9, list: ['x', ''] }, { h: 'Áp dụng', w: 8, list: ['x', ''] }, { h: 'Ghi chú', w: 36 },
  ] as Col[] },
};
export type SheetKey = keyof typeof SHEETS;
export const ALL_SHEETS = Object.keys(SHEETS) as SheetKey[];
const GUIDE: Record<SheetKey, string> = {
  TaiKhoan: 'Mỗi dòng một tài khoản. Cột "Tên trong TKB" là tên ngắn ghi trên thời khóa biểu (vd T.Toàn) để app tự ghép khi nhập TKB. App TẠO tài khoản, đặt mật khẩu ban đầu và vai trò (đã kích hoạt, không cần duyệt). Tên đăng nhập đã có thì chỉ bổ sung vai trò, số điện thoại.',
  Lop: 'Tên lớp (6A…9E), khối 6–9. Tên đăng nhập GVCN để gán chủ nhiệm.',
  HocSinh: 'Mỗi dòng một học sinh. Ngày sinh ghi dd/mm/yyyy. Trùng họ tên + mã trong cùng lớp thì chỉ cập nhật ngày sinh, nơi ở, số điện thoại. Thông tin cá nhân chỉ Tổng phụ trách, Liên đội trưởng và GVCN lớp xem được.',
  PhanCong: 'Gán tài khoản vào lớp: GVCN, GVBM (dạy thay), Cờ đỏ (lớp được trực), Ban cán sự (lớp của mình). App tự thêm vai trò tương ứng.',
  TKB: 'Thứ 2 = Thứ Hai … Thứ 7 = Thứ Bảy. Các lớp có trong trang này được THAY thời khóa biểu từ ngày áp dụng chọn khi nhập. Môn chưa có sẽ tự tạo.',
  MonHoc: 'Danh sách môn học.',
  TieuChi: 'Trùng Mã thì cập nhật, mã mới thì thêm. Cách tính: Theo học sinh / Theo lần / Theo buổi / Theo loại / Cố định / Theo khoảng / Bậc thang / Hệ số / Thủ công.',
};

export async function downloadTemplate(core: Core, db: Db, withData: boolean, only: SheetKey[] = ALL_SHEETS) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(); wb.creator = SCHOOL.unionName;
  const font = { name: 'Times New Roman', size: 12 };
  const guide = wb.addWorksheet('HuongDan');
  guide.columns = [{ width: 24 }, { width: 95 }];
  const g = (a: string, b = '', bold = false) => { const r = guide.addRow([a, b]); r.font = { ...font, bold }; r.alignment = { wrapText: true, vertical: 'top' }; };
  g(SCHOOL.unionName, '', true); g(`MẪU NHẬP ${only.length === 1 ? SHEETS[only[0]].title.toUpperCase() : 'DỮ LIỆU'} – ĐỘI VIÊN SỐ`, '', true); g('');
  g('Cách dùng', 'Điền từ dòng 2 (dòng 1 là tiêu đề; cột tô đỏ là bắt buộc). Không đổi tên trang và tiêu đề cột. Lưu file rồi bấm “Nhập từ Excel” ở đúng chức năng (hoặc Quản trị › Nhập Excel).');
  for (const k of only) g(k, GUIDE[k]);
  g(''); g('GHI CHÚ TỪNG CỘT', '', true);
  for (const k of only) for (const c of SHEETS[k].cols) if (c.note) g(`${k} › ${c.h}`, c.note);

  const uname = (id: string | null) => core.profiles.find(p => p.id === id)?.username ?? '';
  const cname = (id: string) => core.classes.find(c => c.id === id)?.class_name ?? '';
  const byClass = (a: string, b: string) => a.localeCompare(b, 'vi', { numeric: true });
  const data: Partial<Record<SheetKey, (string | number | null)[][]>> = {};
  const today = todayVN();
  if (withData) {
    if (only.includes('TaiKhoan')) data.TaiKhoan = core.profiles.map(p => [p.full_name, p.username, '', core.userRoles.filter(r => r.user_id === p.id).map(r => ALL_ROLE_VI[r.role]).join(', '), p.phone ?? '', p.short_name ?? '']);
    if (only.includes('Lop')) data.Lop = core.classes.map(c => [c.class_name, c.grade, uname(c.homeroom_teacher_id), c.active ? 'x' : '']);
    if (only.includes('HocSinh') && core.classes.length) {
      const st = await db.list<Student>('students', { in: { class_id: core.classes.map(c => c.id) }, eq: { active: true } });
      const priv = st.length ? await db.list<StudentPrivate>('student_private', { in: { student_id: st.map(s => s.id) } }).catch(() => [] as StudentPrivate[]) : [];
      data.HocSinh = st.sort((a, b) => byClass(cname(a.class_id), cname(b.class_id)) || a.full_name.localeCompare(b.full_name, 'vi'))
        .map(s => { const p = priv.find(x => x.student_id === s.id); return [cname(s.class_id), s.full_name, s.code ?? '', s.gender ?? '', vnDate(p?.dob), p?.address ?? '', p?.phone ?? '']; });
    }
    if (only.includes('PhanCong')) data.PhanCong = core.assignments.filter(a => a.assignment_type !== 'gvcn' && (!a.valid_to || a.valid_to >= today)).map(a => [uname(a.user_id), ROLE_VI[a.assignment_type], cname(a.class_id), a.weekday ? a.weekday + 1 : '', a.session ? (a.session === 'sang' ? 'Sáng' : 'Chiều') : '']);
    if (only.includes('TKB')) {
      const tts = (await db.list<Timetable>('timetables')).filter(t => t.effective_from <= today && (!t.effective_to || t.effective_to >= today) && core.classes.some(c => c.id === t.class_id));
      data.TKB = tts.sort((a, b) => byClass(cname(a.class_id), cname(b.class_id)) || a.weekday - b.weekday || b.session.localeCompare(a.session) || a.period_number - b.period_number)
        .map(t => [cname(t.class_id), t.weekday + 1, t.session === 'sang' ? 'Sáng' : 'Chiều', t.period_number, core.subjects.find(s => s.id === t.subject_id)?.subject_name ?? '', uname(t.teacher_id)]);
    }
    if (only.includes('MonHoc')) data.MonHoc = core.subjects.map(s => [s.subject_name]);
    if (only.includes('TieuChi')) data.TieuChi = core.criteria.map(c => { const gr = core.groups.find(x => x.id === c.group_id); return [c.code, c.name, gr?.code ?? '', gr?.name ?? '', SRC_VI[c.source], CALC_VI[c.calculation_type], c.deduction_rate, c.min_deduction, c.max_deduction, c.unit, c.max_per_session, c.requires_evidence ? 'x' : '', c.gvbm_can_record ? 'x' : '', c.active ? 'x' : '', c.note ?? '']; });
  } else {
    data.TaiKhoan = [['Nguyễn Văn An (dòng mẫu – xóa đi)', 'nguyenvanan', '123456', 'GVCN, GVBM', '0912345678', 'An']];
    data.Lop = [['6A', 6, '', 'x']];
    data.HocSinh = [['6A', 'Trần Thị Bình (dòng mẫu – xóa đi)', 'HS001', 'Nữ', '05/09/2014', 'Ấp Đá Bạc, xã Đá Bạc, tỉnh Cà Mau', '0987654321']];
    data.PhanCong = [['codo1', 'Cờ đỏ', '6A', '', 'Sáng']];
    data.TKB = [['6A', 2, 'Sáng', 1, 'Toán', 'nguyenvanan']];
    data.MonHoc = core.subjects.map(s => [s.subject_name]);
    data.TieuChi = [['YT-16', 'Ví dụ: không mang vở ghi chép (dòng mẫu – xóa đi)', 'YT', '', 'Nề nếp', 'Theo học sinh', 0.5, null, null, 'học sinh', null, '', 'x', 'x', '']];
  }

  for (const key of only) {
    const def = SHEETS[key];
    const ws = wb.addWorksheet(key, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = def.cols.map(c => ({ header: c.h + (c.req ? ' *' : ''), width: c.w }));
    def.cols.forEach((c, i) => { if (c.text) ws.getColumn(i + 1).numFmt = '@'; });
    const head = ws.getRow(1); head.height = 30;
    head.eachCell((cell, i) => {
      cell.font = { ...font, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: def.cols[i - 1].req ? 'FFC92735' : 'FF173F70' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });
    for (const r of data[key] ?? []) ws.addRow(r.map((v, i) => (def.cols[i]?.text && v !== null && v !== '' ? String(v) : v))).font = font;
    def.cols.forEach((c, i) => {
      if (!c.list) return;
      const col = String.fromCharCode(65 + i);
      for (let r = 2; r <= 1500; r++) ws.getCell(`${col}${r}`).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${c.list.filter(Boolean).join(',')}"`], showErrorMessage: false };
    });
  }
  if (!only.includes('TaiKhoan') && only.some(k => ['Lop', 'PhanCong', 'TKB'].includes(k))) {
    const acc = wb.addWorksheet('DanhSachTaiKhoan');
    acc.columns = [{ header: 'Họ tên', width: 30 }, { header: 'Tên đăng nhập', width: 22 }, { header: 'Vai trò', width: 40 }];
    acc.getRow(1).font = { ...font, bold: true };
    core.profiles.filter(p => p.status === 'active').forEach(p => acc.addRow([p.full_name, p.username, core.userRoles.filter(r => r.user_id === p.id).map(r => ALL_ROLE_VI[r.role]).join(', ')]));
  }
  const buf = await wb.xlsx.writeBuffer();
  const base = only.length === 1 ? SHEETS[only[0]].file : 'Mau_nhap_du_lieu';
  return saveFile(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), withData ? `${base}_kem_du_lieu_${today}.xlsx` : `${base}_Doi_vien_so.xlsx`);
}

// ---------------------------------------------------------------- Đọc & kiểm tra
export interface ImportIssue { sheet: string; row: number; msg: string }
export interface ImportPlan {
  issues: ImportIssue[];
  accounts: { username: string; full_name: string; password: string; roles: Role[]; phone: string | null; short_name: string | null; existingId?: string }[];
  subjects: string[];
  groups: { code: string; name: string }[];
  classes: { name: string; grade: number; gvcn: string | null; active: boolean; id?: string }[];
  students: { cls: string; full_name: string; code: string | null; gender: string | null; dob: string | null; address: string | null; phone: string | null; existingId?: string }[];
  assignments: { user_id: string; type: AssignmentType; cls: string; weekday: number | null; session: Session | null }[];
  timetable: { cls: string; weekday: number; session: Session; period: number; subject: string; teacher_id: string }[];
  criteria: { code: string; row: Partial<Criterion>; groupCode: string; exists: boolean }[];
  counts: Record<string, number>;
}
export const isWarning = (m: string) => /Cảnh báo|vẫn /.test(m);

export function cellVal(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return `${String(v.getUTCDate()).padStart(2, '0')}/${String(v.getUTCMonth() + 1).padStart(2, '0')}/${v.getUTCFullYear()}`;
  if (typeof v === 'object') {
    const o = v as { text?: string; richText?: { text: string }[]; result?: unknown; hyperlink?: string };
    if (o.richText) return o.richText.map(r => r.text).join('');
    if (o.text !== undefined) return String(o.text);
    if (o.result !== undefined) return cellVal(o.result);
  }
  return String(v).trim();
}

export async function parseImport(file: File, core: Core, db: Db, only: SheetKey[] = ALL_SHEETS): Promise<ImportPlan> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const plan: ImportPlan = { issues: [], accounts: [], subjects: [], groups: [], classes: [], students: [], assignments: [], timetable: [], criteria: [], counts: {} };
  const found = only.filter(k => wb.getWorksheet(k));
  if (!found.length) throw new Error(`File không có trang ${only.join(', ')}. Hãy dùng đúng file mẫu tải từ app.`);
  const rows = (key: SheetKey) => {
    if (!only.includes(key)) return [] as { r: number; v: string[] }[];
    const ws = wb.getWorksheet(key); if (!ws) return [] as { r: number; v: string[] }[];
    const out: { r: number; v: string[] }[] = [];
    ws.eachRow((row, r) => { if (r === 1) return; const v = SHEETS[key].cols.map((_, i) => cellVal(row.getCell(i + 1).value)); if (v.some(x => x !== '')) out.push({ r, v }); });
    return out;
  };
  const bad = (sheet: string, row: number, msg: string) => plan.issues.push({ sheet, row, msg });

  // Tài khoản (trước tiên, để các trang khác dùng được tên đăng nhập mới)
  const newUsers = new Set<string>();
  for (const { r, v } of rows('TaiKhoan')) {
    if (/dòng mẫu/i.test(v[0])) continue;
    const u = v[1].trim().toLowerCase(); const ex = core.profiles.find(p => p.username === u);
    if (v[0].trim().length < 3) { bad('TaiKhoan', r, 'Thiếu họ tên'); continue; }
    if (!/^[a-z0-9._]{3,30}$/.test(u)) { bad('TaiKhoan', r, `Tên đăng nhập "${v[1]}" không hợp lệ (chữ thường không dấu, số, . _ ; 3–30 ký tự)`); continue; }
    if (newUsers.has(u) || plan.accounts.some(a => a.username === u)) { bad('TaiKhoan', r, `Tên đăng nhập ${u} bị trùng trong file`); continue; }
    if (!ex && v[2].length < 6) { bad('TaiKhoan', r, 'Mật khẩu ban đầu tối thiểu 6 ký tự'); continue; }
    const roles: Role[] = []; let roleErr = '';
    for (const part of v[3].split(/[,;/]/).map(x => x.trim()).filter(Boolean)) { const ro = ANY_ROLE_BY[norm(part)]; if (ro) { if (!roles.includes(ro)) roles.push(ro); } else roleErr = part; }
    if (roleErr) { bad('TaiKhoan', r, `Vai trò "${roleErr}" không hợp lệ (GVCN, GVBM, Cờ đỏ, Ban cán sự, Liên đội trưởng, Tổng phụ trách)`); continue; }
    if (ex) bad('TaiKhoan', r, `Cảnh báo: "${u}" đã có – chỉ bổ sung vai trò/số điện thoại, không đổi mật khẩu`);
    else newUsers.add(u);
    plan.accounts.push({ username: u, full_name: v[0].trim(), password: v[2], roles, phone: v[4] ? cleanPhone(v[4]) : null, short_name: v[5]?.trim() || null, existingId: ex?.id });
  }
  const user = (name: string): { id: string } | undefined => {
    const u = name.trim().toLowerCase(); const p = core.profiles.find(x => x.username === u && x.status === 'active');
    return p ? { id: p.id } : newUsers.has(u) ? { id: `new:${u}` } : undefined;
  };
  const existingClass = new Map(core.classes.map(c => [c.class_name.toUpperCase(), c]));

  // Lớp
  for (const { r, v } of rows('Lop')) {
    const name = className(v[0]); const grade = Number(v[1] || name[0]);
    if (!/^[6-9][A-Z0-9]{1,4}$/.test(name)) { bad('Lop', r, `Tên lớp "${v[0]}" không hợp lệ (vd 6A)`); continue; }
    if (!(grade >= 6 && grade <= 9)) { bad('Lop', r, 'Khối phải từ 6 đến 9'); continue; }
    let gvcn: string | null = null;
    if (v[2]) { const u = user(v[2]); if (!u) bad('Lop', r, `Cảnh báo: chưa có tài khoản "${v[2]}" – vẫn tạo lớp, chưa gán GVCN`); else gvcn = u.id; }
    if (plan.classes.some(c => c.name === name)) { bad('Lop', r, `Lớp ${name} bị trùng trong file`); continue; }
    plan.classes.push({ name, grade, gvcn, active: v[3] === '' ? true : yes(v[3]), id: existingClass.get(name)?.id });
  }
  const classKnown = (n: string) => existingClass.has(n) || plan.classes.some(c => c.name === n);

  // Môn học
  const subjNames = new Set(core.subjects.map(s => norm(s.subject_name)));
  const addSubject = (s: string) => { const n = s.trim(); if (n && !subjNames.has(norm(n))) { subjNames.add(norm(n)); plan.subjects.push(n); } };
  for (const { v } of rows('MonHoc')) addSubject(v[0]);

  // Học sinh
  const hs = rows('HocSinh');
  const existingSt = hs.length && core.classes.length ? await db.list<Student>('students', { in: { class_id: core.classes.map(c => c.id) } }) : [];
  const stKey = (cls: string, name: string, code: string | null) => `${cls}|${norm(name)}|${norm(code)}`;
  const stMap = new Map(existingSt.map(s => [stKey(core.classes.find(c => c.id === s.class_id)?.class_name ?? '', s.full_name, s.code ?? null), s.id]));
  const seen = new Set<string>(); let upd = 0;
  for (const { r, v } of hs) {
    const cls = className(v[0]); const nm = v[1].replace(/\s+/g, ' ').trim();
    if (/dòng mẫu/i.test(nm)) continue;
    if (!classKnown(cls)) { bad('HocSinh', r, `Lớp "${v[0]}" chưa có`); continue; }
    if (nm.length < 3) { bad('HocSinh', r, 'Thiếu họ tên'); continue; }
    const dob = dateOf(v[4]); if (dob === 'bad') { bad('HocSinh', r, `Ngày sinh "${v[4]}" không đúng dạng dd/mm/yyyy`); continue; }
    const phone = v[6] ? cleanPhone(v[6]) : null; if (phone && !/^\+?\d{9,12}$/.test(phone)) { bad('HocSinh', r, `Số điện thoại "${v[6]}" không hợp lệ`); continue; }
    const k = stKey(cls, nm, v[2] || null); if (seen.has(k)) { bad('HocSinh', r, `${nm} bị trùng trong file`); continue; } seen.add(k);
    const existingId = stMap.get(k); if (existingId) upd++;
    plan.students.push({ cls, full_name: nm, code: v[2] || null, gender: v[3] || null, dob, address: v[5] || null, phone, existingId });
  }

  // Phân công
  for (const { r, v } of rows('PhanCong')) {
    const u = user(v[0]); const type = ROLE_BY[norm(v[1])]; const cls = className(v[2]); const wd = weekdayOf(v[3]); const ses = sessionOf(v[4]);
    if (!u) { bad('PhanCong', r, `Chưa có tài khoản "${v[0]}"`); continue; }
    if (!type) { bad('PhanCong', r, `Vai trò "${v[1]}" không hợp lệ (GVCN, GVBM, Cờ đỏ, Ban cán sự)`); continue; }
    if (!classKnown(cls)) { bad('PhanCong', r, `Lớp "${v[2]}" chưa có`); continue; }
    if (wd === 'bad') { bad('PhanCong', r, 'Thứ phải từ 2 đến 7'); continue; }
    if (ses === 'bad') { bad('PhanCong', r, 'Buổi phải là Sáng hoặc Chiều'); continue; }
    plan.assignments.push({ user_id: u.id, type, cls, weekday: wd, session: ses });
  }

  // Thời khóa biểu
  const slot = new Set<string>(); const teacherSlot = new Map<string, string>();
  for (const { r, v } of rows('TKB')) {
    const cls = className(v[0]); const wd = weekdayOf(v[1]); const ses = sessionOf(v[2]); const p = Number(v[3]); const u = user(v[5]);
    if (!classKnown(cls)) { bad('TKB', r, `Lớp "${v[0]}" chưa có`); continue; }
    if (wd === null || wd === 'bad' || wd === 7) { bad('TKB', r, 'Thứ phải từ 2 đến 7'); continue; }
    if (ses === null || ses === 'bad') { bad('TKB', r, 'Buổi phải là Sáng hoặc Chiều'); continue; }
    if (!(p >= 1 && p <= 10)) { bad('TKB', r, 'Tiết phải từ 1 đến 10'); continue; }
    if (!v[4]) { bad('TKB', r, 'Thiếu tên môn'); continue; }
    if (!u) { bad('TKB', r, `Chưa có tài khoản GV "${v[5]}"`); continue; }
    const k = `${cls}|${wd}|${ses}|${p}`; if (slot.has(k)) { bad('TKB', r, `Lớp ${cls} bị trùng tiết ${p} ${ses === 'sang' ? 'sáng' : 'chiều'} thứ ${wd + 1}`); continue; } slot.add(k);
    const tk = `${u.id}|${wd}|${ses}|${p}`; if (teacherSlot.has(tk)) bad('TKB', r, `Cảnh báo: ${v[5]} dạy 2 lớp cùng giờ (${teacherSlot.get(tk)} và ${cls}) – vẫn nhập`); teacherSlot.set(tk, cls);
    addSubject(v[4]);
    plan.timetable.push({ cls, weekday: wd, session: ses, period: p, subject: v[4].trim(), teacher_id: u.id });
  }

  // Tiêu chí
  const groupCodes = new Set(core.groups.map(g => g.code.toUpperCase()));
  for (const { r, v } of rows('TieuChi')) {
    const code = v[0].trim().toUpperCase(); const gcode = v[2].trim().toUpperCase();
    if (/dòng mẫu/i.test(v[1])) continue;
    if (!/^[A-Z0-9-]{2,40}$/.test(code)) { bad('TieuChi', r, `Mã "${v[0]}" không hợp lệ`); continue; }
    if (!v[1]) { bad('TieuChi', r, 'Thiếu nội dung lỗi'); continue; }
    if (!gcode) { bad('TieuChi', r, 'Thiếu mã nhóm'); continue; }
    if (!groupCodes.has(gcode)) { if (!v[3]) { bad('TieuChi', r, `Nhóm "${gcode}" chưa có – điền Tên nhóm để tạo mới`); continue; } groupCodes.add(gcode); plan.groups.push({ code: gcode, name: v[3].trim() }); }
    const calc = CALC_BY[norm(v[5])]; if (!calc) { bad('TieuChi', r, `Cách tính "${v[5]}" không hợp lệ`); continue; }
    const source = v[4] ? SRC_BY[norm(v[4])] : 'QC_NENEP'; if (!source) { bad('TieuChi', r, `Nơi ghi nhận "${v[4]}" không hợp lệ`); continue; }
    const rate = numOrNull(v[6]), mn = numOrNull(v[7]), mx = numOrNull(v[8]), cap = numOrNull(v[10]);
    if ([rate, mn, mx, cap].some(x => Number.isNaN(x))) { bad('TieuChi', r, 'Ô điểm phải là số'); continue; }
    if (calc === 'range' && (mn === null || mx === null || mn > mx)) { bad('TieuChi', r, 'Cách tính "Theo khoảng" cần Mức thấp nhất ≤ Mức cao nhất'); continue; }
    if (plan.criteria.some(c => c.code === code)) { bad('TieuChi', r, `Mã ${code} bị trùng trong file`); continue; }
    plan.criteria.push({ code, groupCode: gcode, exists: core.criteria.some(c => c.code === code), row: {
      code, name: v[1].trim(), source, calculation_type: calc, deduction_rate: rate ?? 0, min_deduction: mn, max_deduction: mx,
      unit: v[9] || 'lần', max_per_session: cap, requires_evidence: yes(v[11]), gvbm_can_record: yes(v[12]), active: v[13] === '' ? true : yes(v[13]), note: v[14] || null,
    } });
  }

  plan.counts = {
    'Tài khoản mới': plan.accounts.filter(a => !a.existingId).length, 'Tài khoản cập nhật': plan.accounts.filter(a => a.existingId).length,
    'Lớp mới': plan.classes.filter(c => !c.id).length, 'Lớp cập nhật': plan.classes.filter(c => c.id).length,
    'Học sinh mới': plan.students.filter(s => !s.existingId).length, 'Học sinh cập nhật thông tin': upd, 'Phân công': plan.assignments.length,
    'Tiết TKB': plan.timetable.length, 'Lớp thay TKB': new Set(plan.timetable.map(t => t.cls)).size, 'Môn học mới': plan.subjects.length,
    'Nhóm tiêu chí mới': plan.groups.length, 'Tiêu chí mới': plan.criteria.filter(c => !c.exists).length, 'Tiêu chí cập nhật': plan.criteria.filter(c => c.exists).length,
  };
  return plan;
}

// ---------------------------------------------------------------- Ghi vào CSDL
export async function applyImport(plan: ImportPlan, core: Core, db: Db, ttFrom: string, log: (s: string) => void) {
  const year = core.year; if (!year) throw new Error('Chưa có năm học đang dùng');
  const today = todayVN();
  const roles = [...core.userRoles];
  const addRole = async (user_id: string, role: Role) => { if (!roles.some(r => r.user_id === user_id && r.role === role)) { await db.insert('user_roles', { user_id, role }); roles.push({ user_id, role }); } };
  // 0. Tài khoản
  const idOf = new Map<string, string>();
  let created = 0;
  for (const a of plan.accounts) {
    if (a.existingId) {
      for (const ro of a.roles) await addRole(a.existingId, ro);
      if (a.phone || a.short_name) await db.update<Profile>('profiles', a.existingId, { ...(a.phone ? { phone: a.phone } : {}), ...(a.short_name ? { short_name: a.short_name } : {}) });
      idOf.set(a.username, a.existingId);
    } else {
      const id = await db.rpc<string>('admin_create_user', { p_username: a.username, p_password: a.password, p_full_name: a.full_name, p_roles: a.roles, p_phone: a.phone });
      if (a.short_name) await db.update<Profile>('profiles', id, { short_name: a.short_name });
      idOf.set(a.username, id); a.roles.forEach(role => roles.push({ user_id: id, role })); created++;
    }
  }
  if (plan.accounts.length) log(`Tạo ${created} tài khoản, cập nhật ${plan.accounts.length - created} tài khoản`);
  const uid = (id: string) => (id.startsWith('new:') ? idOf.get(id.slice(4)) ?? (() => { throw new Error('Không tạo được tài khoản ' + id.slice(4)); })() : id);
  // 1. Môn học, nhóm
  if (plan.subjects.length) { await db.insert('subjects', plan.subjects.map(subject_name => ({ subject_name }))); log(`Thêm ${plan.subjects.length} môn học`); }
  if (plan.groups.length) { const base = Math.max(0, ...core.groups.map(g => g.sort_order)); await db.insert('criteria_groups', plan.groups.map((g, i) => ({ code: g.code, name: g.name, sort_order: base + i + 1 }))); log(`Thêm ${plan.groups.length} nhóm tiêu chí`); }
  const subjects = plan.timetable.length ? await db.list<{ id: string; subject_name: string }>('subjects') : [];
  const groups = plan.criteria.length ? await db.list<{ id: string; code: string }>('criteria_groups') : [];
  // 2. Lớp
  const classMap = new Map(core.classes.map(c => [c.class_name.toUpperCase(), c.id]));
  for (const c of plan.classes) {
    const gv = c.gvcn ? uid(c.gvcn) : null;
    if (c.id) await db.update<ClassRow>('classes', c.id, { grade: c.grade, active: c.active, ...(gv ? { homeroom_teacher_id: gv } : {}) });
    else { const [n] = await db.insert<ClassRow>('classes', { school_year_id: year.id, class_name: c.name, grade: c.grade, homeroom_teacher_id: gv, active: c.active }); classMap.set(c.name, n.id); }
    if (gv) {
      const cid = classMap.get(c.name)!;
      if (!core.assignments.some(a => a.user_id === gv && a.class_id === cid && a.assignment_type === 'gvcn')) await db.insert('class_assignments', { user_id: gv, class_id: cid, assignment_type: 'gvcn', weekday: null, session: null, valid_from: today, valid_to: null });
      await addRole(gv, 'gvcn');
    }
  }
  if (plan.classes.length) log(`Ghi ${plan.classes.length} lớp`);
  // 3. Học sinh + thông tin cá nhân
  const fresh = plan.students.filter(s => !s.existingId);
  const newIds: string[] = [];
  for (let i = 0; i < fresh.length; i += 300) {
    const saved = await db.insert<Student>('students', fresh.slice(i, i + 300).map(s => ({ class_id: classMap.get(s.cls)!, full_name: s.full_name, code: s.code, gender: s.gender, active: true })));
    newIds.push(...saved.map(x => x.id));
  }
  fresh.forEach((s, i) => { s.existingId = newIds[i]; });
  const withInfo = plan.students.filter(s => s.existingId && (s.dob || s.address || s.phone));
  if (withInfo.length) {
    const old = await db.list<StudentPrivate>('student_private', { in: { student_id: withInfo.map(s => s.existingId!) } });
    const ins: Partial<StudentPrivate>[] = [];
    for (const s of withInfo) {
      const row = { student_id: s.existingId!, dob: s.dob, address: s.address, phone: s.phone };
      const o = old.find(x => x.student_id === s.existingId);
      if (o) await db.update<StudentPrivate>('student_private', o.id, row); else ins.push(row);
    }
    for (let i = 0; i < ins.length; i += 300) await db.insert('student_private', ins.slice(i, i + 300));
  }
  if (plan.students.length) log(`Thêm ${fresh.length} học sinh; ghi thông tin cá nhân ${withInfo.length} học sinh`);
  // 4. Phân công + vai trò
  let na = 0;
  for (const a of plan.assignments) {
    const cid = classMap.get(a.cls)!; const u = uid(a.user_id);
    if (core.assignments.some(x => x.user_id === u && x.class_id === cid && x.assignment_type === a.type && x.weekday === a.weekday && x.session === a.session && (!x.valid_to || x.valid_to >= today))) continue;
    await db.insert<ClassAssignment>('class_assignments', { user_id: u, class_id: cid, assignment_type: a.type, weekday: a.weekday, session: a.session, valid_from: today, valid_to: null });
    if (a.type === 'gvcn') await db.update('classes', cid, { homeroom_teacher_id: u });
    await addRole(u, a.type as Role); na++;
  }
  if (plan.assignments.length) log(`Thêm ${na} phân công (bỏ qua ${plan.assignments.length - na} đã có)`);
  // 5. Thời khóa biểu (thay cho các lớp có trong file từ ngày ttFrom)
  const ttClasses = [...new Set(plan.timetable.map(t => t.cls))];
  for (const cn of ttClasses) {
    const cid = classMap.get(cn)!;
    for (const o of await db.list<Timetable>('timetables', { eq: { class_id: cid } })) {
      if (o.effective_to && o.effective_to < ttFrom) continue;
      if (o.effective_from >= ttFrom) await db.remove('timetables', o.id); else await db.update('timetables', o.id, { effective_to: addDays(ttFrom, -1) });
    }
  }
  const sid = (n: string) => subjects.find(s => norm(s.subject_name) === norm(n))!.id;
  const tt = plan.timetable.map(t => ({ class_id: classMap.get(t.cls)!, teacher_id: uid(t.teacher_id), subject_id: sid(t.subject), weekday: t.weekday, session: t.session, period_number: t.period, effective_from: ttFrom, effective_to: null }));
  for (let i = 0; i < tt.length; i += 300) await db.insert('timetables', tt.slice(i, i + 300));
  for (const t of tt) await addRole(t.teacher_id, 'gvbm');
  if (tt.length) log(`Thay TKB ${ttClasses.length} lớp (${tt.length} tiết) từ ${ttFrom}`);
  // 6. Tiêu chí
  for (const c of plan.criteria) {
    const group_id = groups.find(g => g.code.toUpperCase() === c.groupCode)!.id;
    const ex = core.criteria.find(x => x.code === c.code);
    if (ex) await db.update<Criterion>('criteria', ex.id, { ...c.row, group_id });
    else await db.insert<Criterion>('criteria', { ...c.row, group_id, effective_from: today, effective_to: null });
  }
  if (plan.criteria.length) log(`Ghi ${plan.criteria.length} tiêu chí`);
}
