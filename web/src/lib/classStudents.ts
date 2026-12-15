// GVCN nhập danh sách học sinh lớp mình từ Excel:
// Mã số định danh | Họ và tên | Ngày sinh | Giới tính | Địa chỉ.
// Cập nhật theo Mã số định danh (trùng mã → sửa; mã mới → thêm); học sinh không có trong file vẫn giữ nguyên.
// Thông tin cá nhân (mã định danh, ngày sinh, địa chỉ) lưu ở bảng riêng, chỉ Tổng phụ trách, Liên đội trưởng và GVCN lớp xem được.
import type { Core } from './app';
import type { Db } from './db';
import type { Student, StudentPrivate } from '../types';
import { saveFile } from './export';
import { cellVal, dateOf } from './importer';

export interface ClassStudent extends Student { priv: StudentPrivate | null }
export async function loadClassStudents(db: Db, classId: string): Promise<ClassStudent[]> {
  const st = await db.list<Student>('students', { eq: { class_id: classId } });
  const pv = st.length ? await db.list<StudentPrivate>('student_private', { in: { student_id: st.map(s => s.id) } }).catch(() => [] as StudentPrivate[]) : [];
  return st.map(s => ({ ...s, priv: pv.find(p => p.student_id === s.id) ?? null }))
    .sort((a, b) => Number(b.active) - Number(a.active) || lastFirst(a.full_name).localeCompare(lastFirst(b.full_name), 'vi'));
}
/** Sắp xếp kiểu Việt Nam: theo tên, rồi họ đệm */
const lastFirst = (n: string) => { const p = n.trim().split(/\s+/); return `${p[p.length - 1]} ${p.slice(0, -1).join(' ')}`; };
const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
const vnDate = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
export const genderOf = (v: string): 'Nam' | 'Nữ' | null | 'bad' => {
  const s = norm(v); if (!s) return null;
  if (['nam', 'm', 'male', 'trai'].includes(s)) return 'Nam';
  if (['nữ', 'nu', 'f', 'female', 'gái', 'gai', 'x'].includes(s)) return 'Nữ';
  return 'bad';
};
const titleName = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ').split(' ').map(w => w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w).join(' ');

const HEAD = ['STT', 'Mã số định danh', 'Họ và tên', 'Ngày sinh (dd/mm/yyyy)', 'Giới tính (Nam/Nữ)', 'Địa chỉ'];

export async function downloadStudentTemplate(core: Core, db: Db, classId: string, withData: boolean) {
  const ExcelJS = (await import('exceljs')).default;
  const cls = core.classes.find(c => c.id === classId); if (!cls) throw new Error('Không tìm thấy lớp');
  const wb = new ExcelJS.Workbook(); wb.creator = 'Đội viên số';
  const ws = wb.addWorksheet('DanhSach', { views: [{ state: 'frozen', ySplit: 4 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws.mergeCells('A1:F1'); ws.mergeCells('A2:F2');
  ws.getCell('A1').value = `DANH SÁCH HỌC SINH LỚP ${cls.class_name} – NĂM HỌC ${core.year?.name ?? ''}`;
  ws.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF17325C' } }; ws.getCell('A1').alignment = { horizontal: 'center' };
  ws.getCell('A2').value = 'Thông tin cá nhân học sinh được bảo mật: chỉ GVCN lớp, Tổng phụ trách Đội và Liên đội trưởng xem được.';
  ws.getCell('A2').font = { italic: true, size: 10, color: { argb: 'FF5B6573' } }; ws.getCell('A2').alignment = { horizontal: 'center' };
  const thin = { style: 'thin' as const, color: { argb: 'FF9AA5B1' } }; const border = { top: thin, left: thin, bottom: thin, right: thin };
  const hr = ws.getRow(4); hr.values = HEAD; hr.height = 30;
  hr.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17325C' } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; c.border = border; });
  [6, 18, 30, 16, 12, 48].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  ws.getColumn(2).numFmt = '@'; ws.getColumn(4).numFmt = '@';
  const list = withData ? (await loadClassStudents(db, classId)).filter(s => s.active) : [];
  const n = Math.max(list.length + 10, 45);
  for (let i = 0; i < n; i++) {
    const s = list[i]; const r = ws.getRow(5 + i);
    r.values = [i + 1, s?.priv?.ma_dinh_danh ?? '', s?.full_name ?? '', s ? vnDate(s.priv?.dob) : '', s?.gender ?? '', s?.priv?.address ?? ''];
    for (let c = 1; c <= 6; c++) { const cell = r.getCell(c); cell.border = border; cell.alignment = { vertical: 'middle', horizontal: c === 3 || c === 6 ? 'left' : 'center', wrapText: c === 6 }; }
    r.getCell(2).numFmt = '@'; r.getCell(4).numFmt = '@';
    r.getCell(5).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Nam,Nữ"'], showErrorMessage: true, errorTitle: 'Giới tính', error: 'Chọn Nam hoặc Nữ' };
  }
  const g = wb.addWorksheet('HuongDan'); g.getColumn(1).width = 110;
  [
    'HƯỚNG DẪN NHẬP DANH SÁCH HỌC SINH',
    '',
    '• Mỗi dòng một học sinh, bắt đầu từ dòng 5 của trang DanhSach. Không đổi tên các cột ở dòng 4 (có thể đổi thứ tự cột).',
    '• Mã số định danh: mã định danh cá nhân 12 chữ số của học sinh (trên CCCD/giấy khai sinh hoặc phần mềm quản lý trường học). Nhập dạng chữ để giữ số 0 ở đầu.',
    '• Ngày sinh ghi dd/mm/yyyy, ví dụ 05/09/2014. Giới tính ghi Nam hoặc Nữ.',
    '• Khi nhập lại: học sinh trùng Mã số định danh được CẬP NHẬT thông tin; mã mới được THÊM vào lớp; học sinh không có trong file được GIỮ NGUYÊN.',
    '• Học sinh chưa có mã: app ghép theo Họ và tên + Ngày sinh; nếu không trùng ai thì thêm mới.',
    '• Học sinh chuyển đi, nghỉ học: vào Lớp của tôi › Học sinh, bấm “Nghỉ học” ở dòng của em đó (dữ liệu cũ vẫn được giữ).',
    '• Có thể dán danh sách xuất từ phần mềm quản lý trường học, miễn là dòng tiêu đề có các cột: Mã số định danh, Họ và tên, Ngày sinh, Giới tính, Địa chỉ.',
  ].forEach((t, i) => { const c = g.getCell(i + 1, 1); c.value = t; c.alignment = { wrapText: true }; if (i === 0) c.font = { bold: true, size: 13, color: { argb: 'FF17325C' } }; });
  const buf = await wb.xlsx.writeBuffer();
  return saveFile(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Danh_sach_lop_${cls.class_name}${withData ? '' : '_mau'}.xlsx`);
}

export interface StuRow { row: number; mdd: string | null; name: string; dob: string | null; gender: 'Nam' | 'Nữ' | null; address: string | null }
export interface StuPlan {
  add: StuRow[]; update: { r: StuRow; s: ClassStudent; changes: string[] }[]; same: number;
  issues: { row: number; msg: string; warn?: boolean }[]; total: number;
}

export async function parseStudents(file: File, db: Db, classId: string): Promise<StuPlan> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await file.arrayBuffer());
  // tìm trang + dòng tiêu đề có cột "Họ và tên"
  let ws = wb.worksheets[0]; let head = 0;
  const col: Record<string, number> = {};
  for (const w of wb.worksheets) {
    for (let r = 1; r <= 20 && !head; r++) {
      const vals = (w.getRow(r).values as unknown[]).map(v => norm(cellVal(v)));
      if (vals.some(v => /^họ (và )?tên/.test(v))) { ws = w; head = r; vals.forEach((v, c) => {
        if (/^họ (và )?tên/.test(v)) col.name = c;
        else if (/định danh|^mã/.test(v)) col.mdd = col.mdd ?? c;
        else if (/ngày.*sinh|^sinh ngày/.test(v)) col.dob = c;
        else if (/giới tính|^phái/.test(v)) col.gender = c;
        else if (/địa chỉ|nơi ở|thường trú/.test(v)) col.address = col.address ?? c;
      }); }
    }
    if (head) break;
  }
  if (!head) throw new Error('Không thấy dòng tiêu đề có cột "Họ và tên". Hãy dùng file mẫu của app.');
  const plan: StuPlan = { add: [], update: [], same: 0, issues: [], total: 0 };
  if (!col.mdd) plan.issues.push({ row: head, msg: 'Cảnh báo: file không có cột "Mã số định danh" – học sinh được ghép theo Họ tên + Ngày sinh', warn: true });
  const rows: StuRow[] = []; const seenMdd = new Map<string, number>();
  const get = (r: number, k: string) => (col[k] ? cellVal(ws.getCell(r, col[k]).value) : '');
  for (let r = head + 1; r <= ws.rowCount; r++) {
    const rawName = get(r, 'name'); const rawM = get(r, 'mdd');
    if (!rawName && !rawM) continue;
    if (/dòng mẫu/i.test(rawName)) continue;
    const name = titleName(rawName);
    if (name.length < 3 || !/\s/.test(name)) { plan.issues.push({ row: r, msg: `Họ và tên "${rawName}" chưa đầy đủ` }); continue; }
    let mdd: string | null = rawM.replace(/[\s.'’-]/g, '') || null;
    if (mdd && !/^\d+$/.test(mdd)) { plan.issues.push({ row: r, msg: `Mã số định danh "${rawM}" chỉ được có chữ số` }); continue; }
    if (mdd && mdd.length < 12 && mdd.length >= 9) { plan.issues.push({ row: r, msg: `Cảnh báo: mã "${rawM}" có ${mdd.length} số – đã thêm số 0 ở đầu thành ${mdd.padStart(12, '0')} (Excel thường làm mất số 0 đầu)`, warn: true }); mdd = mdd.padStart(12, '0'); }
    else if (mdd && mdd.length !== 12) { plan.issues.push({ row: r, msg: `Mã số định danh "${rawM}" phải có 12 chữ số` }); continue; }
    if (mdd && seenMdd.has(mdd)) { plan.issues.push({ row: r, msg: `Mã ${mdd} bị trùng với dòng ${seenMdd.get(mdd)}` }); continue; }
    if (mdd) seenMdd.set(mdd, r);
    const dob = dateOf(get(r, 'dob')); if (dob === 'bad') { plan.issues.push({ row: r, msg: `Ngày sinh "${get(r, 'dob')}" không đúng dạng dd/mm/yyyy` }); continue; }
    const gender = genderOf(get(r, 'gender')); if (gender === 'bad') { plan.issues.push({ row: r, msg: `Giới tính "${get(r, 'gender')}" – ghi Nam hoặc Nữ` }); continue; }
    const address = get(r, 'address').replace(/\s+/g, ' ').trim() || null;
    rows.push({ row: r, mdd, name, dob, gender, address });
  }
  plan.total = rows.length;
  const cur = await loadClassStudents(db, classId);
  const used = new Set<string>();
  for (const x of rows) {
    let s = x.mdd ? cur.find(c => c.priv?.ma_dinh_danh === x.mdd) : undefined;
    if (!s) s = cur.find(c => !used.has(c.id) && !(c.priv?.ma_dinh_danh && x.mdd) && norm(c.full_name) === norm(x.name) && (!x.dob || !c.priv?.dob || c.priv.dob === x.dob));
    if (!s) { plan.add.push(x); continue; }
    if (used.has(s.id)) { plan.issues.push({ row: x.row, msg: `Trùng học sinh ${s.full_name} với một dòng khác trong file` }); continue; }
    used.add(s.id);
    const ch: string[] = [];
    if (s.full_name !== x.name) ch.push(`họ tên: ${s.full_name} → ${x.name}`);
    if (x.mdd && s.priv?.ma_dinh_danh !== x.mdd) ch.push('mã định danh');
    if (x.dob && s.priv?.dob !== x.dob) ch.push('ngày sinh');
    if (x.gender && s.gender !== x.gender) ch.push('giới tính');
    if (x.address && s.priv?.address !== x.address) ch.push('địa chỉ');
    if (!s.active) ch.push('đi học lại');
    if (ch.length) plan.update.push({ r: x, s, changes: ch }); else plan.same++;
  }
  return plan;
}

export async function applyStudents(db: Db, plan: StuPlan, classId: string) {
  const priv = (r: StuRow) => ({ ...(r.mdd ? { ma_dinh_danh: r.mdd } : {}), ...(r.dob ? { dob: r.dob } : {}), ...(r.address ? { address: r.address } : {}) });
  if (plan.add.length) {
    const made = await db.insert<Student>('students', plan.add.map(r => ({ class_id: classId, full_name: r.name, gender: r.gender, active: true })));
    const pv = plan.add.map((r, i) => ({ student_id: made[i].id, ...priv(r) })).filter(p => Object.keys(p).length > 1);
    for (let i = 0; i < pv.length; i += 200) await db.insert('student_private', pv.slice(i, i + 200));
  }
  for (const u of plan.update) {
    await db.update('students', u.s.id, { full_name: u.r.name, ...(u.r.gender ? { gender: u.r.gender } : {}), active: true });
    const p = priv(u.r);
    if (Object.keys(p).length) { if (u.s.priv) await db.update('student_private', u.s.priv.id, p); else await db.insert('student_private', { student_id: u.s.id, ...p }); }
  }
}
