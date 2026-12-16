// Lịch trực Cờ đỏ theo tuần: Tổng phụ trách xuất mẫu Excel (hàng = lớp được kiểm tra, cột = Thứ 2 … Thứ 7,
// ô = tên đăng nhập Cờ đỏ, nhiều người cách nhau dấu phẩy) rồi nhập lại. Lịch mới THAY toàn bộ phân công
// Cờ đỏ từ thứ Hai của tuần áp dụng. Ô lỗi chỉ cảnh báo, không chặn việc nhập.
import type { Core } from './app';
import type { Db } from './db';
import type { ClassAssignment, ClassRow, Profile, Session, Timetable, Week } from '../types';
import { saveFile } from './export';
import { addDays, viDate } from './dates';
import { mainSession } from './tkbGrid';
import { cellVal } from './importer';

const DAYS = [1, 2, 3, 4, 5, 6];
const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
const sesLabel = (s: Session) => (s === 'sang' ? 'Sáng' : 'Chiều');
const byName = (a: ClassRow, b: ClassRow) => a.class_name.localeCompare(b.class_name, 'vi', { numeric: true });

export interface RosterRow { cls: ClassRow; session: Session; days: Record<number, string[]> } // user ids
/** Lịch trực đang có hiệu lực vào thứ Hai của tuần */
export async function loadRoster(core: Core, db: Db, monday: string): Promise<RosterRow[]> {
  const tts = await db.list<Timetable>('timetables').catch(() => [] as Timetable[]);
  const cur = tts.filter(t => !t.effective_to || t.effective_to >= monday);
  const asg = core.assignments.filter(a => a.assignment_type === 'codo' && a.valid_from <= addDays(monday, 5) && (!a.valid_to || a.valid_to >= monday));
  const rows: RosterRow[] = [];
  for (const ses of ['sang', 'chieu'] as Session[]) {
    for (const c of core.classes.filter(x => x.active).sort(byName)) {
      const main = mainSession(c, cur, c.id);
      const extra = asg.some(a => a.class_id === c.id && a.session === ses);
      if (main !== ses && !extra) continue;
      const days: Record<number, string[]> = {};
      for (const d of DAYS) days[d] = [...new Set(asg.filter(a => a.class_id === c.id && (a.weekday === null || a.weekday === d) && (a.session === null ? main === ses : a.session === ses)).map(a => a.user_id))];
      rows.push({ cls: c, session: ses, days });
    }
  }
  return rows;
}

export const codoUsers = (core: Core) => core.profiles.filter(p => p.status === 'active' && core.userRoles.some(r => r.user_id === p.id && r.role === 'codo'))
  .sort((a, b) => a.full_name.split(' ').pop()!.localeCompare(b.full_name.split(' ').pop()!, 'vi'));

export async function downloadRoster(core: Core, db: Db, week: Week, withData: boolean) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(); wb.creator = 'Đội viên số';
  const ws = wb.addWorksheet('LichTruc', { views: [{ state: 'frozen', xSplit: 2, ySplit: 5 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  const rows = await loadRoster(core, db, week.start_date);
  const uname = (id: string) => core.profiles.find(p => p.id === id)?.username ?? '';
  ws.mergeCells('A1:H1'); ws.mergeCells('A2:H2'); ws.mergeCells('A3:H3');
  ws.getCell('A1').value = `LỊCH TRỰC CỜ ĐỎ – TUẦN ${week.week_number} (${viDate(week.start_date)} – ${viDate(addDays(week.start_date, 5))})`;
  ws.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF17325C' } };
  ws.getCell('A2').value = `Áp dụng từ ngày ${week.start_date.split('-').reverse().join('-')}`;
  ws.getCell('A2').font = { italic: true };
  ws.getCell('A3').value = 'Mỗi ô ghi TÊN ĐĂNG NHẬP của Cờ đỏ trực lớp đó (nhiều người cách nhau dấu phẩy). Ô trống = không phân công. Danh sách Cờ đỏ ở trang DanhSachCoDo.';
  ws.getCell('A3').font = { size: 10, color: { argb: 'FF5B6573' } };
  [1, 2, 3].forEach(r => { ws.getCell(r, 1).alignment = { horizontal: 'center', wrapText: true }; });
  ws.getRow(3).height = 28;
  const thin = { style: 'thin' as const, color: { argb: 'FF9AA5B1' } }; const border = { top: thin, left: thin, bottom: thin, right: thin };
  const hr = ws.getRow(5); hr.values = ['Buổi', 'Lớp được kiểm tra', ...DAYS.map(d => `Thứ ${d + 1}`)]; hr.height = 24;
  hr.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17325C' } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; c.border = border; });
  ws.getColumn(1).width = 9; ws.getColumn(2).width = 12; DAYS.forEach((_, i) => { ws.getColumn(3 + i).width = 20; });
  let r = 6;
  for (const x of rows) {
    const row = ws.getRow(r++);
    row.values = [sesLabel(x.session), x.cls.class_name, ...DAYS.map(d => withData ? x.days[d].map(uname).filter(Boolean).join(', ') : '')];
    for (let c = 1; c <= 8; c++) { const cell = row.getCell(c); cell.border = border; cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; if (x.session === 'chieu') cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5FB' } }; }
    row.getCell(2).font = { bold: true };
  }
  const l = wb.addWorksheet('DanhSachCoDo');
  l.columns = [{ header: 'Họ và tên', width: 30 }, { header: 'Tên đăng nhập', width: 22 }];
  l.getRow(1).font = { bold: true };
  codoUsers(core).forEach(p => l.addRow([p.full_name, p.username]));
  const g = wb.addWorksheet('HuongDan'); g.getColumn(1).width = 110;
  [
    'HƯỚNG DẪN LẬP LỊCH TRỰC CỜ ĐỎ',
    '',
    '• Mỗi hàng là một lớp được kiểm tra; cột Thứ 2 … Thứ 7 là ngày trực. Cột "Buổi" là buổi kiểm tra (Sáng: lớp học sáng; Chiều: lớp học chiều).',
    '• Ô ghi tên đăng nhập của Cờ đỏ (xem trang DanhSachCoDo), ví dụ: codo1 hoặc codo1, codo2. Có thể ghi họ tên đầy đủ nếu không trùng tên.',
    '• Muốn một lớp được kiểm tra cả hai buổi: thêm một hàng nữa cho lớp đó với Buổi khác.',
    '• Khi nhập: lịch mới THAY toàn bộ phân công Cờ đỏ từ thứ Hai của tuần chọn và dùng cho các tuần sau, đến khi nhập lịch mới.',
    '• Ô ghi sai tên chỉ bị cảnh báo và bỏ qua; các ô đúng vẫn được nhập.',
    '• Không đổi dòng tiêu đề "Buổi | Lớp được kiểm tra | Thứ 2 …".',
  ].forEach((t, i) => { const c = g.getCell(i + 1, 1); c.value = t; c.alignment = { wrapText: true }; if (i === 0) c.font = { bold: true, size: 13, color: { argb: 'FF17325C' } }; });
  const buf = await wb.xlsx.writeBuffer();
  return saveFile(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Lich_truc_co_do_tuan_${week.week_number}${withData ? '' : '_mau'}.xlsx`);
}

export interface RosterItem { class_id: string; cls: string; session: Session; weekday: number; user_id: string }
export interface RosterParse { items: RosterItem[]; issues: { cell: string; msg: string; warn?: boolean }[]; fromDate: string | null; addRole: string[]; classes: number; users: number }

export async function parseRoster(file: File, core: Core, db: Db): Promise<RosterParse> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await file.arrayBuffer());
  let ws = wb.worksheets[0]; let head = 0;
  for (const w of wb.worksheets) {
    for (let r = 1; r <= 15 && !head; r++) { const vals = (w.getRow(r).values as unknown[]).map(v => norm(cellVal(v))); if (vals.some(v => /^lớp/.test(v)) && vals.some(v => /^thứ\s*2$/.test(v))) { ws = w; head = r; } }
    if (head) break;
  }
  if (!head) throw new Error('Không thấy dòng tiêu đề "Lớp được kiểm tra | Thứ 2 …". Hãy dùng file mẫu của app.');
  const out: RosterParse = { items: [], issues: [], fromDate: null, addRole: [], classes: 0, users: 0 };
  const top = [1, 2, 3, 4].map(r => cellVal(ws.getCell(r, 1).value)).join(' ');
  const dm = top.match(/áp dụng từ ngày\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/i) ?? top.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/); if (dm) out.fromDate = `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}`;
  const hv = (ws.getRow(head).values as unknown[]).map(v => norm(cellVal(v)));
  const cCls = hv.findIndex(v => /^lớp/.test(v)); const cSes = hv.findIndex(v => /^buổi/.test(v));
  const dayCol: Record<number, number> = {}; hv.forEach((v, i) => { const m = v.match(/^thứ\s*([2-7])$/); if (m) dayCol[Number(m[1]) - 1] = i; });
  const tts = (await db.list<Timetable>('timetables').catch(() => [] as Timetable[])).filter(t => !t.effective_to || t.effective_to >= (out.fromDate ?? '0000')); // buổi học chính của lớp
  const active = core.profiles.filter(p => p.status === 'active');
  const find = (t: string): Profile | undefined => {
    const k = norm(t); if (!k) return undefined;
    return active.find(p => p.username === k) ?? (() => { const m = active.filter(p => norm(p.full_name) === k); return m.length === 1 ? m[0] : undefined; })();
  };
  const seen = new Set<string>(); const roleAdd = new Set<string>(); const cs = new Set<string>(); const us = new Set<string>();
  for (let r = head + 1; r <= ws.rowCount; r++) {
    const cn = cellVal(ws.getCell(r, cCls).value).toUpperCase().replace(/^LỚP\s*/, '').replace(/\s+/g, '');
    if (!cn) continue;
    const cls = core.classes.find(c => c.active && c.class_name.toUpperCase() === cn);
    if (!cls) { out.issues.push({ cell: `dòng ${r}`, msg: `Lớp "${cn}" chưa có trong app – bỏ qua hàng này` }); continue; }
    const sv = cSes > 0 ? norm(cellVal(ws.getCell(r, cSes).value)) : '';
    const session: Session = /chiều|chieu/.test(sv) ? 'chieu' : /sáng|sang/.test(sv) ? 'sang' : mainSession(cls, tts, cls.id);
    for (const d of DAYS) {
      const col = dayCol[d]; if (!col) continue;
      const raw = cellVal(ws.getCell(r, col).value); if (!raw || /^x$/i.test(raw.trim())) continue;
      for (const part of raw.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean)) {
        const p = find(part); const addr = `${ws.getCell(r, col).address}`;
        if (!p) { out.issues.push({ cell: addr, msg: `Không tìm thấy tài khoản "${part}" (hoặc tài khoản đã khóa) – bỏ qua` }); continue; }
        const key = `${p.id}|${cls.id}|${d}|${session}`; if (seen.has(key)) continue; seen.add(key);
        if (!core.userRoles.some(x => x.user_id === p.id && x.role === 'codo')) roleAdd.add(p.id);
        out.items.push({ class_id: cls.id, cls: cls.class_name, session, weekday: d, user_id: p.id }); cs.add(cls.id); us.add(p.id);
      }
    }
  }
  out.addRole = [...roleAdd];
  if (roleAdd.size) out.issues.push({ cell: '', msg: `Cảnh báo: ${[...roleAdd].map(id => core.profiles.find(p => p.id === id)?.full_name).join(', ')} chưa có vai trò Cờ đỏ – app sẽ tự thêm vai trò khi nhập`, warn: true });
  out.classes = cs.size; out.users = us.size;
  return out;
}

/** Thay toàn bộ phân công Cờ đỏ từ ngày `from` (thứ Hai) bằng lịch mới */
export async function applyRoster(db: Db, p: RosterParse, from: string) {
  const all = await db.list<ClassAssignment>('class_assignments', { eq: { assignment_type: 'codo' } });
  let ended = 0, removed = 0;
  for (const a of all) {
    if (a.valid_to && a.valid_to < from) continue;
    if (a.valid_from >= from) { await db.remove('class_assignments', a.id); removed++; }
    else { await db.update('class_assignments', a.id, { valid_to: addDays(from, -1) }); ended++; }
  }
  const rows = p.items.map(i => ({ user_id: i.user_id, class_id: i.class_id, assignment_type: 'codo', weekday: i.weekday, session: i.session, valid_from: from, valid_to: null }));
  for (let k = 0; k < rows.length; k += 300) await db.insert('class_assignments', rows.slice(k, k + 300));
  for (const u of p.addRole) await db.insert('user_roles', { user_id: u, role: 'codo' });
  return { added: rows.length, ended, removed };
}
