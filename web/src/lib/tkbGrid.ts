// Nhập / xuất Thời khóa biểu theo MẪU CỦA TRƯỜNG (dạng lưới: hàng = Thứ × Tiết, cột = lớp,
// ô = "Môn - Tên giáo viên"). Buổi sáng: khối 7, 9; buổi chiều: khối 6, 8.
import type { Core } from './app';
import type { Db } from './db';
import type { Profile, Session, Timetable } from '../types';
import { saveFile } from './export';
import { addDays, mondayOf, todayVN } from './dates';
import { className } from './importer';

// ---------------------------------------------------------------- Môn học: tên viết tắt → tên chuẩn
const SUBJECT_ALIAS: [RegExp, string][] = [
  [/^shdc$/, 'Sinh hoạt dưới cờ'], [/^shl$/, 'Sinh hoạt lớp'],
  [/^khtn ?sinh$/, 'KHTN Sinh'], [/^khtn ?l[ií]$/, 'KHTN Lí'], [/^khtn ?h[oó]a$/, 'KHTN Hóa'], [/^khtn$/, 'Khoa học tự nhiên'],
  [/^(mt|mĩ thuật|mỹ thuật)$/, 'Mĩ thuật'], [/^(nhạc|âm nhạc)$/, 'Âm nhạc'], [/^(av|anh|tiếng anh|ta)$/, 'Tiếng Anh'],
  [/^(tin|tin học)$/, 'Tin học'], [/^(tnhn|tn-hn|tn hn|tn|hđtn|hđtn-hn)$/, 'Hoạt động trải nghiệm, hướng nghiệp'],
  [/^gdđp.*$/, 'Giáo dục địa phương'], [/^(c\.? ?nghệ|cn|công nghệ)$/, 'Công nghệ'], [/^(sử|lịch sử)$/, 'Lịch sử'],
  [/^(địa|địa lí|địa lý)$/, 'Địa lí'], [/^gdcd$/, 'Giáo dục công dân'], [/^toán$/, 'Toán'], [/^(văn|ngữ văn)$/, 'Ngữ văn'],
  [/^(td|gdtc|thể dục)$/, 'Giáo dục thể chất'],
];
export const NO_GRADE_SUBJECTS = ['Sinh hoạt dưới cờ', 'Sinh hoạt lớp'];
const SHORT_OF: Record<string, string> = {
  'Sinh hoạt dưới cờ': 'SHDC', 'Sinh hoạt lớp': 'SHL', 'Mĩ thuật': 'MT', 'Âm nhạc': 'Nhạc', 'Tiếng Anh': 'AV', 'Tin học': 'TIN',
  'Hoạt động trải nghiệm, hướng nghiệp': 'TNHN', 'Giáo dục địa phương': 'GDĐP Văn', 'Công nghệ': 'C.nghệ', 'Lịch sử': 'Sử', 'Địa lí': 'Địa',
  'Giáo dục công dân': 'GDCD', 'Ngữ văn': 'Văn', 'Giáo dục thể chất': 'GDTC',
};
const low = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
export function canonSubject(raw: string) {
  const k = low(raw).replace(/\.$/, '').replace(/\s*\.\s*/g, '.').replace(/khtn\s+/, 'khtn ');
  for (const [re, name] of SUBJECT_ALIAS) if (re.test(k) || re.test(k.replace(/\./g, ' ').replace(/\s+/g, ' '))) return name;
  return raw.trim().replace(/\s+/g, ' ');
}
/** Khóa so khớp tên giáo viên: bỏ dấu cách, dấu chấm, chữ thường ("T. Toàn" = "t.toàn" = "ttoàn") */
export const aliasKey = (s: string) => low(s).replace(/[\s.]/g, '');
export function aliasesOf(p: Profile) { return (p.short_name ?? '').split(',').map(x => x.trim()).filter(Boolean); }

/** Tách ô "Môn - Tên GV" (lấy dấu gạch cuối cùng: "TN-HN - Lực" → TN-HN | Lực; "MT. Q.Toàn" → MT | Q.Toàn) */
export function splitCell(v: string): { subject: string; teacher: string } | null {
  const s = v.replace(/\s+/g, ' ').trim();
  let m = s.match(/^(.*\S)\s*-\s*([^-]+)$/);
  if (m) return { subject: m[1].trim(), teacher: m[2].trim() };
  m = s.match(/^([^.]+)\.\s*(.+)$/);
  if (m) return { subject: m[1].trim(), teacher: m[2].trim() };
  return null;
}

// ---------------------------------------------------------------- Đọc file
export interface GridLesson { cls: string; weekday: number; session: Session; period: number; subject: string; alias: string; raw: string; file: string; row: number }
export interface GridParse {
  lessons: GridLesson[]; files: { name: string; session: Session; classes: string[]; fromDate: string | null; title: string }[];
  issues: { file: string; cell: string; msg: string }[];
  aliases: { alias: string; key: string; count: number; profileId: string | null }[];
}

function text(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') { const o = v as { richText?: { text: string }[]; result?: unknown; text?: string }; if (o.richText) return o.richText.map(r => r.text).join(''); if (o.text) return o.text; if (o.result !== undefined) return String(o.result); }
  return String(v).trim();
}

export async function parseGridFiles(files: File[], core: Core, opts: { onlyClass?: string } = {}): Promise<GridParse> {
  const ExcelJS = (await import('exceljs')).default;
  const out: GridParse = { lessons: [], files: [], issues: [], aliases: [] };
  const known = new Set(core.classes.map(c => c.class_name.toUpperCase()));
  for (const f of files) {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer());
    // Mỗi trang tính có dòng tiêu đề "Ngày | Tiết | lớp…" là một bảng TKB (mẫu 1 lớp có 2 trang Sáng, Chiều)
    const findHead = (ws: import('exceljs').Worksheet) => { for (let r = 1; r <= 15; r++) if (/^ngày$/i.test(text(ws.getCell(r, 1).value)) && /^tiết$/i.test(text(ws.getCell(r, 2).value))) return r; return 0; };
    const sheets = wb.worksheets.filter(w => findHead(w) > 0);
    if (!sheets.length) { out.issues.push({ file: f.name, cell: '', msg: 'Không tìm thấy dòng tiêu đề "Ngày | Tiết | Lớp…"' }); continue; }
    for (const ws of sheets) {
    const head = findHead(ws);
    const fname = sheets.length > 1 ? `${f.name} › ${ws.name}` : f.name;
    const top = [1, 2, 3, 4].map(r => text(ws.getCell(r, 1).value)).join(' ') + ' ' + ws.name;
    const session: Session = /chiều/i.test(top) ? 'chieu' : /sáng/i.test(top) ? 'sang' : (/khối\s*6|6-8/i.test(top) ? 'chieu' : 'sang');
    const dm = top.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    const fromDate = dm ? `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}` : null;
    const cols: { c: number; cls: string }[] = [];
    for (let c = 3; c <= ws.columnCount; c++) { const n = className(text(ws.getCell(head, c).value)); if (!n) break; cols.push({ c, cls: n }); }
    if (opts.onlyClass) {
      for (const { cls } of cols) if (cls !== opts.onlyClass) out.issues.push({ file: fname, cell: '', msg: `Cảnh báo: bỏ qua cột lớp ${cls} – chỉ nhập thời khóa biểu lớp ${opts.onlyClass}` });
      if (!cols.some(x => x.cls === opts.onlyClass)) out.issues.push({ file: fname, cell: '', msg: `Trang này không có cột lớp ${opts.onlyClass}` });
    }
    for (const { cls } of cols) if (!known.has(cls) && (!opts.onlyClass || cls === opts.onlyClass)) out.issues.push({ file: fname, cell: '', msg: `Lớp ${cls} chưa có trong app – các tiết của lớp này bị bỏ qua` });
    out.files.push({ name: fname, session, classes: cols.map(x => x.cls).filter(c => !opts.onlyClass || c === opts.onlyClass), fromDate, title: text(ws.getCell(1, 1).value) });
    let day = 0;
    for (let r = head + 1; r <= ws.rowCount; r++) {
      const a = text(ws.getCell(r, 1).value);
      const dmatch = a.match(/thứ\s*(\d)/i); if (dmatch) day = Number(dmatch[1]) - 1; else if (/chủ nhật/i.test(a)) day = 7;
      const p = Number(text(ws.getCell(r, 2).value));
      if (!day || !(p >= 1 && p <= 10)) { if (a && !dmatch) break; continue; }
      for (const { c, cls } of cols) {
        if (!known.has(cls) || (opts.onlyClass && cls !== opts.onlyClass)) continue;
        const raw = text(ws.getCell(r, c).value);
        if (!raw || /^x+$/i.test(raw) || /^[-–]$/.test(raw)) continue;
        const sp = splitCell(raw);
        const addr = `${ws.getColumn(c).letter}${r}`;
        if (!sp) { out.issues.push({ file: fname, cell: addr, msg: `Không tách được "${raw}" (cần dạng "Môn - Tên GV")` }); continue; }
        out.lessons.push({ cls, weekday: day, session, period: p, subject: canonSubject(sp.subject), alias: sp.teacher, raw, file: fname, row: r });
      }
    }
  }
  }
  // Tên giáo viên → tài khoản (theo "Tên trong TKB", rồi theo tên gọi cuối họ tên nếu duy nhất)
  const byAlias = new Map<string, string>();
  core.profiles.filter(p => p.status === 'active').forEach(p => aliasesOf(p).forEach(a => byAlias.set(aliasKey(a), p.id)));
  const lastName = new Map<string, string[]>();
  core.profiles.filter(p => p.status === 'active').forEach(p => { const k = aliasKey(p.full_name.split(' ').pop() ?? ''); lastName.set(k, [...(lastName.get(k) ?? []), p.id]); });
  const counts = new Map<string, { alias: string; count: number }>();
  for (const l of out.lessons) { const k = aliasKey(l.alias); const e = counts.get(k); if (e) e.count++; else counts.set(k, { alias: l.alias, count: 1 }); }
  out.aliases = [...counts].map(([key, v]) => ({ alias: v.alias, key, count: v.count, profileId: byAlias.get(key) ?? (lastName.get(key)?.length === 1 ? lastName.get(key)![0] : null) }))
    .sort((a, b) => Number(!!a.profileId) - Number(!!b.profileId) || a.alias.localeCompare(b.alias, 'vi'));
  // Trùng tiết của cùng giáo viên (trừ SHDC toàn trường)
  const seen = new Map<string, string>();
  for (const l of out.lessons) {
    if (NO_GRADE_SUBJECTS.includes(l.subject)) continue;
    const k = `${aliasKey(l.alias)}|${l.weekday}|${l.session}|${l.period}`;
    if (seen.has(k)) out.issues.push({ file: l.file, cell: `dòng ${l.row}`, msg: `Cảnh báo: ${l.alias} dạy 2 lớp cùng giờ – Thứ ${l.weekday + 1} tiết ${l.period} ${l.session === 'sang' ? 'sáng' : 'chiều'} (${seen.get(k)} và ${l.cls})` });
    else seen.set(k, l.cls);
  }
  return out;
}

export function suggestUsername(alias: string, taken: Set<string>) {
  const base = 'gv.' + alias.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');
  let u = base; let i = 2; while (taken.has(u)) u = base + i++;
  taken.add(u); return u;
}

/** Ghi TKB: thay TKB các lớp có trong file từ ngày `from`; tạo môn mới (SHDC/SHL không chấm điểm) */
export async function applyGrid(db: Db, core: Core, g: GridParse, aliasToProfile: Map<string, string>, from: string, log: (s: string) => void, opts: { classMode?: boolean } = {}) {
  const subjects = await db.list<{ id: string; subject_name: string; graded?: boolean }>('subjects');
  // Chỉ nhập các tiết hợp lệ: đã ghép giáo viên; chế độ GVCN thì môn phải có sẵn. Tiết lỗi bị bỏ qua (không chặn).
  const known = (n: string) => subjects.some(s => low(s.subject_name) === low(n));
  g = { ...g, lessons: g.lessons.filter(l => aliasToProfile.get(aliasKey(l.alias)) && (!opts.classMode || known(l.subject))) };
  if (!g.lessons.length) throw new Error('Không có tiết hợp lệ để nhập');
  const need = [...new Set(g.lessons.map(l => l.subject))].filter(n => !known(n));
  if (need.length) { const added = await db.insert<{ id: string; subject_name: string }>('subjects', need.map(subject_name => ({ subject_name, graded: !NO_GRADE_SUBJECTS.includes(subject_name) }))); subjects.push(...added); log(`Thêm ${need.length} môn: ${need.join(', ')}`); }
  if (!opts.classMode) for (const s of subjects) if (NO_GRADE_SUBJECTS.includes(s.subject_name) && s.graded !== false) await db.update('subjects', s.id, { graded: false });
  const sid = (n: string) => subjects.find(s => low(s.subject_name) === low(n))!.id;
  const classId = (n: string) => core.classes.find(c => c.class_name.toUpperCase() === n)!.id;
  const classes = [...new Set(g.lessons.map(l => l.cls))];
  for (const cn of classes) {
    for (const o of await db.list<Timetable>('timetables', { eq: { class_id: classId(cn) } })) {
      if (o.effective_to && o.effective_to < from) continue;
      if (o.effective_from >= from) await db.remove('timetables', o.id); else await db.update('timetables', o.id, { effective_to: addDays(from, -1) });
    }
  }
  const rows = g.lessons.map(l => ({ class_id: classId(l.cls), teacher_id: aliasToProfile.get(aliasKey(l.alias))!, subject_id: sid(l.subject), weekday: l.weekday, session: l.session, period_number: l.period, effective_from: from, effective_to: null }));
  for (let i = 0; i < rows.length; i += 300) await db.insert('timetables', rows.slice(i, i + 300));
  log(`Ghi ${rows.length} tiết cho ${classes.length} lớp, áp dụng từ ${from.split('-').reverse().join('/')}`);
  // vai trò GVBM cho giáo viên có tiết được chấm
  const graded = new Set(subjects.filter(s => s.graded !== false && !NO_GRADE_SUBJECTS.includes(s.subject_name)).map(s => s.id));
  const teachers = [...new Set(rows.filter(r => graded.has(r.subject_id)).map(r => r.teacher_id))];
  const noRole = teachers.filter(t => !core.userRoles.some(r => r.user_id === t && r.role === 'gvbm'));
  if (opts.classMode) { if (noRole.length) log(`Lưu ý: ${noRole.map(t => core.profiles.find(p => p.id === t)?.full_name).join(', ')} chưa có vai trò Giáo viên bộ môn – nhờ Tổng phụ trách bổ sung để thầy cô chấm được sổ TDTH`); return; }
  for (const t of noRole) await db.insert('user_roles', { user_id: t, role: 'gvbm' });
  if (noRole.length) log(`Thêm vai trò GVBM cho ${noRole.length} giáo viên`);
}

export function defaultFrom(g: GridParse) {
  const fileDate = g.files.map(f => f.fromDate).filter(Boolean).sort().pop() ?? todayVN();
  const thisMon = mondayOf(todayVN());
  return fileDate > thisMon ? fileDate : thisMon; // nhà trường chọn: chấm sổ TDTH từ tuần hiện tại
}

// ---------------------------------------------------------------- Xuất TKB ra đúng mẫu
export async function exportGrid(core: Core, db: Db, session: Session) {
  const ExcelJS = (await import('exceljs')).default;
  const res = await fetch(`${import.meta.env.BASE_URL}templates/tkb_${session === 'sang' ? 'sang' : 'chieu'}.xlsx`);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await res.arrayBuffer());
  const ws = wb.worksheets[0];
  const today = todayVN();
  const tts = (await db.list<Timetable>('timetables', { eq: { session } })).filter(t => t.effective_from <= today && (!t.effective_to || t.effective_to >= today) || t.effective_from > today);
  let head = 0; for (let r = 1; r <= 15 && !head; r++) if (/^ngày$/i.test(text(ws.getCell(r, 1).value))) head = r;
  const tplCls: string[] = []; for (let c = 3; c <= ws.columnCount; c++) { const n = className(text(ws.getCell(head, c).value)); if (!n) break; tplCls.push(n); }
  const withTT = [...new Set(tts.map(t => core.classes.find(c => c.id === t.class_id)?.class_name).filter(Boolean) as string[])];
  const order = [...tplCls.filter(c => withTT.includes(c)), ...withTT.filter(c => !tplCls.includes(c)).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }))];
  const cls = order.length ? order : tplCls;
  const yname = core.year?.name ?? '';
  const grades = [...new Set(cls.map(c => c[0]))].sort().join('-');
  ws.getCell('A1').value = `THỜI KHÓA BIỂU KHỐI ${grades} NĂM HỌC ${yname}`;
  ws.getCell('A2').value = session === 'sang' ? 'Buổi sáng' : 'Buổi chiều';
  const from = tts.map(t => t.effective_from).sort().pop();
  ws.getCell('A3').value = from ? `Áp dụng từ ngày ${from.split('-').reverse().join('-')}` : '';
  const styleCol = ws.getColumn(3);
  cls.forEach((cn, i) => {
    const c = 3 + i; ws.getCell(head, c).value = cn;
    if (c > 2 + tplCls.length) { ws.getColumn(c).width = styleCol.width; for (let r = head; r <= head + 30; r++) ws.getCell(r, c).style = JSON.parse(JSON.stringify(ws.getCell(r, 3).style)); }
  });
  for (let c = 3 + cls.length; c <= 2 + tplCls.length; c++) for (let r = head; r <= head + 30; r++) ws.getCell(r, c).value = null;
  const short = (sid: string) => { const n = core.subjects.find(s => s.id === sid)?.subject_name ?? ''; return SHORT_OF[n] ?? n; };
  const tname = (pid: string) => { const p = core.profiles.find(x => x.id === pid); return p ? (aliasesOf(p)[0] ?? p.full_name.split(' ').pop()) : ''; };
  for (let r = head + 1; r <= head + 30; r++) {
    const day = Math.floor((r - head - 1) / 5) + 1; const period = ((r - head - 1) % 5) + 1;
    cls.forEach((cn, i) => {
      const cid = core.classes.find(c => c.class_name === cn)?.id;
      const t = tts.find(x => x.class_id === cid && x.weekday === day && x.period_number === period);
      ws.getCell(r, 3 + i).value = t ? `${short(t.subject_id)} - ${tname(t.teacher_id)}` : 'x';
    });
  }
  wb.calcProperties.fullCalcOnLoad = true;
  const buf = await wb.xlsx.writeBuffer();
  return saveFile(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `TKB_${session === 'sang' ? 'Sang' : 'Chieu'}_${yname}.xlsx`);
}

// ---------------------------------------------------------------- Mẫu TKB tự tạo (dạng lưới, ô "Môn - Tên GV")
/** Buổi học chính của lớp: theo TKB hiện có, nếu chưa có thì theo khối (sáng: 7, 9; chiều: 6, 8) */
export function mainSession(cls: { class_name: string; grade: number }, tts: Timetable[], classId: string): Session {
  const mine = tts.filter(t => t.class_id === classId);
  if (mine.length) { const s = mine.filter(t => t.session === 'sang').length; return s >= mine.length - s ? 'sang' : 'chieu'; }
  return [6, 8].includes(cls.grade) ? 'chieu' : 'sang';
}

/**
 * Tải mẫu Excel TKB dạng lưới. classId có giá trị → mẫu 1 lớp (2 trang Sáng, Chiều) cho GVCN;
 * không có → mẫu toàn trường (trang Sáng: các lớp học sáng, trang Chiều: các lớp học chiều) cho Tổng phụ trách.
 * withData = điền sẵn TKB đang áp dụng.
 */
export async function downloadTkbTemplate(core: Core, db: Db, opts: { classId?: string; withData: boolean }) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(); wb.creator = 'Đội viên số';
  const today = todayVN();
  const all = await db.list<Timetable>('timetables');
  const cur = all.filter(t => !t.effective_to || t.effective_to >= today);
  const pick = (cid: string, wd: number, ses: Session, per: number) => {
    const c = cur.filter(x => x.class_id === cid && x.weekday === wd && x.session === ses && x.period_number === per).sort((a, b) => (a.effective_from <= today ? 0 : 1) - (b.effective_from <= today ? 0 : 1));
    return c[0];
  };
  const short = (sid: string) => { const n = core.subjects.find(s => s.id === sid)?.subject_name ?? ''; return SHORT_OF[n] ?? n; };
  const tname = (pid: string) => { const p = core.profiles.find(x => x.id === pid); return p ? (aliasesOf(p)[0] ?? p.full_name.split(' ').pop()) : ''; };
  const yname = core.year?.name ?? '';
  const from = mondayOf(today) < today ? addDays(mondayOf(today), 7) : mondayOf(today);
  const classes = core.classes.filter(c => c.active).sort((a, b) => a.class_name.localeCompare(b.class_name, 'vi', { numeric: true }));
  const one = opts.classId ? classes.find(c => c.id === opts.classId) : undefined;
  if (opts.classId && !one) throw new Error('Không tìm thấy lớp');
  const plan: { ses: Session; cls: typeof classes }[] = one
    ? (mainSession(one, cur, one.id) === 'sang' ? ['sang', 'chieu'] as Session[] : ['chieu', 'sang'] as Session[]).map(ses => ({ ses, cls: [one] }))
    : (['sang', 'chieu'] as Session[]).map(ses => ({ ses, cls: classes.filter(c => mainSession(c, cur, c.id) === ses) }));
  const thin = { style: 'thin' as const, color: { argb: 'FF9AA5B1' } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };
  for (const { ses, cls } of plan) {
    const ws = wb.addWorksheet(ses === 'sang' ? 'Sáng' : 'Chiều', { views: [{ state: 'frozen', xSplit: 2, ySplit: 5 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1 } });
    const last = 2 + Math.max(cls.length, 1);
    const grades = [...new Set(cls.map(c => c.grade))].sort().join('-');
    ws.getCell(1, 1).value = one ? `THỜI KHÓA BIỂU LỚP ${one.class_name} – NĂM HỌC ${yname}` : `THỜI KHÓA BIỂU KHỐI ${grades || '…'} NĂM HỌC ${yname}`;
    ws.getCell(2, 1).value = ses === 'sang' ? 'Buổi sáng' : 'Buổi chiều';
    ws.getCell(3, 1).value = `Áp dụng từ ngày ${from.split('-').reverse().join('-')}`;
    ws.mergeCells(1, 1, 1, Math.max(last, 6)); ws.mergeCells(2, 1, 2, Math.max(last, 6)); ws.mergeCells(3, 1, 3, Math.max(last, 6));
    ws.getCell(1, 1).font = { bold: true, size: 14, color: { argb: 'FF17325C' } };
    ws.getCell(2, 1).font = { bold: true, size: 12, color: { argb: 'FFC92735' } };
    ws.getCell(3, 1).font = { italic: true };
    [1, 2, 3].forEach(r => { ws.getCell(r, 1).alignment = { horizontal: 'center' }; });
    const hr = ws.getRow(5); hr.values = ['Ngày', 'Tiết', ...cls.map(c => c.class_name)];
    hr.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17325C' } }; c.alignment = { horizontal: 'center', vertical: 'middle' }; c.border = border; });
    hr.height = 22;
    ws.getColumn(1).width = 9; ws.getColumn(2).width = 6;
    cls.forEach((_, i) => { ws.getColumn(3 + i).width = one ? 26 : 17; });
    let r = 6;
    for (let d = 1; d <= 6; d++) {
      for (let per = 1; per <= 5; per++, r++) {
        const row = ws.getRow(r);
        row.getCell(1).value = `Thứ ${d + 1}`; row.getCell(2).value = String(per);
        cls.forEach((c, i) => {
          const t = opts.withData ? pick(c.id, d, ses, per) : undefined;
          row.getCell(3 + i).value = t ? `${short(t.subject_id)} - ${tname(t.teacher_id)}` : (opts.withData ? 'x' : '');
        });
        for (let c = 1; c <= 2 + cls.length; c++) {
          const cell = row.getCell(c); cell.border = border; cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
          if (d % 2 === 0) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5FB' } };
        }
        row.getCell(1).font = { bold: true };
      }
      ws.mergeCells(r - 5, 1, r - 1, 1);
    }
  }
  const g = wb.addWorksheet('HuongDan');
  g.getColumn(1).width = 110;
  const lines = [
    'HƯỚNG DẪN NHẬP THỜI KHÓA BIỂU',
    '',
    '• Mỗi ô ghi theo dạng  Môn - Tên giáo viên  (có dấu gạch ngang ở giữa). Ví dụ: Toán - An;  Văn - Nhậm;  KHTN Lí - Việt;  AV - Diễm.',
    '• Tên giáo viên ghi giống tên trên thời khóa biểu của trường (tên gọi hoặc "Tên trong TKB" của tài khoản), ví dụ: An, T.Toàn, C.Việt.',
    '• Ô bỏ trống hoặc ghi x là không có tiết. SHDC (Sinh hoạt dưới cờ), SHL (Sinh hoạt lớp) được lưu nhưng không chấm sổ TDTH.',
    '• Môn viết tắt được hiểu: AV = Tiếng Anh, MT = Mĩ thuật, Nhạc = Âm nhạc, TIN = Tin học, TNHN = Trải nghiệm hướng nghiệp, GDTC/TD = Giáo dục thể chất, C.nghệ = Công nghệ, Sử, Địa, GDĐP…',
    '• KHTN ghi tách: KHTN Sinh, KHTN Lí, KHTN Hóa.',
    '• Không đổi tên trang (Sáng, Chiều), không xóa dòng tiêu đề "Ngày | Tiết | Lớp", không chèn thêm dòng giữa các tiết.',
    '• Dòng "Áp dụng từ ngày" (dd-mm-yyyy) là ngày bắt đầu dùng TKB mới; có thể đổi lại khi nhập.',
    one ? `• Mẫu này dành cho lớp ${one.class_name}: GVCN chỉ nhập được thời khóa biểu của lớp mình chủ nhiệm.` : '• Mẫu toàn trường: trang Sáng gồm các lớp học buổi sáng, trang Chiều gồm các lớp học buổi chiều. Có thể thêm cột lớp ở bên phải.',
    '• Nhập: ' + (one ? 'Lớp của tôi › Thời khóa biểu › Nhập TKB từ Excel.' : 'Quản trị › Thời khóa biểu › Nhập TKB.'),
  ];
  lines.forEach((t, i) => { const c = g.getCell(i + 1, 1); c.value = t; c.alignment = { wrapText: true }; if (i === 0) c.font = { bold: true, size: 13, color: { argb: 'FF17325C' } }; });
  const buf = await wb.xlsx.writeBuffer();
  const fname = one ? `Mau_TKB_lop_${one.class_name}.xlsx` : `Mau_TKB_toan_truong${opts.withData ? '' : '_trong'}.xlsx`;
  return saveFile(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fname);
}
