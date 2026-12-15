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

export async function parseGridFiles(files: File[], core: Core): Promise<GridParse> {
  const ExcelJS = (await import('exceljs')).default;
  const out: GridParse = { lessons: [], files: [], issues: [], aliases: [] };
  const known = new Set(core.classes.map(c => c.class_name.toUpperCase()));
  for (const f of files) {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer());
    const ws = wb.worksheets[0];
    // dòng tiêu đề "Ngày | Tiết | lớp…"
    let head = 0;
    for (let r = 1; r <= 15 && !head; r++) if (/^ngày$/i.test(text(ws.getCell(r, 1).value)) && /^tiết$/i.test(text(ws.getCell(r, 2).value))) head = r;
    if (!head) { out.issues.push({ file: f.name, cell: '', msg: 'Không tìm thấy dòng tiêu đề "Ngày | Tiết | Lớp…"' }); continue; }
    const top = [1, 2, 3, 4].map(r => text(ws.getCell(r, 1).value)).join(' ');
    const session: Session = /chiều/i.test(top) ? 'chieu' : /sáng/i.test(top) ? 'sang' : (/khối\s*6|6-8/i.test(top) ? 'chieu' : 'sang');
    const dm = top.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    const fromDate = dm ? `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}` : null;
    const cols: { c: number; cls: string }[] = [];
    for (let c = 3; c <= ws.columnCount; c++) { const n = className(text(ws.getCell(head, c).value)); if (!n) break; cols.push({ c, cls: n }); }
    for (const { cls } of cols) if (!known.has(cls)) out.issues.push({ file: f.name, cell: '', msg: `Lớp ${cls} chưa có trong app – các tiết của lớp này bị bỏ qua` });
    out.files.push({ name: f.name, session, classes: cols.map(x => x.cls), fromDate, title: text(ws.getCell(1, 1).value) });
    let day = 0;
    for (let r = head + 1; r <= ws.rowCount; r++) {
      const a = text(ws.getCell(r, 1).value);
      const dmatch = a.match(/thứ\s*(\d)/i); if (dmatch) day = Number(dmatch[1]) - 1; else if (/chủ nhật/i.test(a)) day = 7;
      const p = Number(text(ws.getCell(r, 2).value));
      if (!day || !(p >= 1 && p <= 10)) { if (a && !dmatch) break; continue; }
      for (const { c, cls } of cols) {
        if (!known.has(cls)) continue;
        const raw = text(ws.getCell(r, c).value);
        if (!raw || /^x+$/i.test(raw) || /^[-–]$/.test(raw)) continue;
        const sp = splitCell(raw);
        const addr = `${ws.getColumn(c).letter}${r}`;
        if (!sp) { out.issues.push({ file: f.name, cell: addr, msg: `Không tách được "${raw}" (cần dạng "Môn - Tên GV")` }); continue; }
        out.lessons.push({ cls, weekday: day, session, period: p, subject: canonSubject(sp.subject), alias: sp.teacher, raw, file: f.name, row: r });
      }
    }
  }
  // Tên giáo viên → tài khoản (theo "Tên trong TKB", rồi theo tên gọi cuối họ tên nếu duy nhất)
  const byAlias = new Map<string, string>();
  core.profiles.forEach(p => aliasesOf(p).forEach(a => byAlias.set(aliasKey(a), p.id)));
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
export async function applyGrid(db: Db, core: Core, g: GridParse, aliasToProfile: Map<string, string>, from: string, log: (s: string) => void) {
  const subjects = await db.list<{ id: string; subject_name: string; graded?: boolean }>('subjects');
  const need = [...new Set(g.lessons.map(l => l.subject))].filter(n => !subjects.some(s => low(s.subject_name) === low(n)));
  if (need.length) { const added = await db.insert<{ id: string; subject_name: string }>('subjects', need.map(subject_name => ({ subject_name, graded: !NO_GRADE_SUBJECTS.includes(subject_name) }))); subjects.push(...added); log(`Thêm ${need.length} môn: ${need.join(', ')}`); }
  for (const s of subjects) if (NO_GRADE_SUBJECTS.includes(s.subject_name) && s.graded !== false) await db.update('subjects', s.id, { graded: false });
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
  let nr = 0;
  for (const t of teachers) if (!core.userRoles.some(r => r.user_id === t && r.role === 'gvbm')) { await db.insert('user_roles', { user_id: t, role: 'gvbm' }); nr++; }
  if (nr) log(`Thêm vai trò GVBM cho ${nr} giáo viên`);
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
