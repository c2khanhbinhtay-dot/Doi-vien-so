// Xuất Excel "Tổng hợp thi đua tuần / tháng / năm học" theo ĐÚNG file mẫu của nhà trường
// (public/templates/tuan.xlsx, thang.xlsx, nam.xlsx). Giữ nguyên định dạng mẫu, chỉ điền số liệu.
// Quy ước đã chốt với nhà trường (15/12/2026):
//  - Các cột lỗi ghi SỐ LƯỢT vi phạm đã xác nhận; "Tổng điểm trừ" lấy đúng điểm app tính theo Quy chế.
//  - Tổng điểm = 100 − trừ + Điểm SĐB(TDTH TB) × hệ số + Điểm đặc thù + Điểm cộng.
//  - Điểm tháng = trung bình các tuần; Điểm năm = trung bình các tháng có điểm (tháng 9 → tháng 5).
import type { Workbook, Worksheet, Cell } from 'exceljs';
import type { Core } from './app';
import type { BonusPoint, DisciplineRecord, LessonRecord, Week, ClassRow } from '../types';
import { computeMonthScores, computePeriodScores, round, OFFICIAL_STATUSES, getTdthFactor, weeksInMonth } from './scoring';
import { REPORT_COLUMNS } from '../data/criteria';
import { saveFile } from './export';
import { viDate } from './dates';

interface Period { discipline: DisciplineRecord[]; lessons: LessonRecord[]; bonuses?: BonusPoint[] }

async function loadTemplate(name: 'tuan' | 'thang' | 'nam'): Promise<{ wb: Workbook; ws: Worksheet }> {
  const ExcelJS = (await import('exceljs')).default;
  const res = await fetch(`${import.meta.env.BASE_URL}templates/${name}.xlsx`);
  if (!res.ok) throw new Error('Không tải được file mẫu ' + name);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await res.arrayBuffer());
  wb.calcProperties.fullCalcOnLoad = true;
  return { wb, ws: wb.worksheets[0] };
}

async function save(wb: Workbook, fileName: string) {
  const buf = await wb.xlsx.writeBuffer();
  return saveFile(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName);
}

const two = (n: number) => String(n).padStart(2, '0');
const r2 = (n: number | null | undefined) => (n === null || n === undefined ? null : round(n, 2));
/** Ghi giá trị, bỏ công thức dùng chung (shared formula) của mẫu */
function put(cell: Cell, v: unknown) { cell.value = null; cell.value = v as Cell['value']; }
function copyStyle(from: Cell, to: Cell) { to.style = JSON.parse(JSON.stringify(from.style)); }

/** Thứ tự lớp theo mẫu (cột B từ dòng 6), lớp mới thêm vào cuối */
function orderClasses(ws: Worksheet, classes: ClassRow[], firstRow = 6, lastRow = 25) {
  const order: string[] = [];
  for (let r = firstRow; r <= lastRow; r++) { const v = String(ws.getCell(`B${r}`).value ?? '').trim().toUpperCase(); if (v) order.push(v); }
  const act = classes.filter(c => c.active);
  const idx = (c: ClassRow) => { const i = order.indexOf(c.class_name.toUpperCase()); return i < 0 ? 999 : i; };
  return [...act].sort((a, b) => idx(a) - idx(b) || a.class_name.localeCompare(b.class_name, 'vi', { numeric: true }));
}

/** Đảm bảo đủ dòng lớp: mẫu có 20 dòng (6–25), thêm dòng nếu trường có nhiều lớp hơn */
function ensureRows(ws: Worksheet, need: number, firstRow = 6, slots = 20) {
  const lastSlot = firstRow + slots - 1;
  if (need > slots) {
    const extra = need - slots;
    // Gộp ô bên dưới vùng lớp (dòng Cộng, Xếp hạng…) phải tháo ra rồi gộp lại sau khi chèn dòng
    const merges: string[] = ((ws as unknown as { model: { merges: string[] } }).model.merges ?? []).filter(m => Number(m.split(':')[0].replace(/[A-Z]+/, '')) > lastSlot);
    merges.forEach(m => ws.unMergeCells(m));
    ws.duplicateRow(lastSlot, extra, true);
    const shift = (ref: string) => ref.replace(/(\d+)$/, d => String(Number(d) + extra));
    merges.forEach(m => { const [a, b] = m.split(':'); ws.mergeCells(`${shift(a)}:${shift(b)}`); });
  }
  return Math.max(need, slots);
}

// ------------------------------------------------------------------ TUẦN
export async function exportWeekTemplate(core: Core, w: Week, data: Period, base: number) {
  const factor = getTdthFactor();
  const { wb, ws } = await loadTemplate('tuan');
  const classes = orderClasses(ws, core.classes);
  const slots = ensureRows(ws, classes.length);
  const last = 5 + slots; const totalRow = last + 1;
  const scores = computePeriodScores({ classes, ...data, from: w.start_date, to: w.end_date, base });
  const official = data.discipline.filter(d => (OFFICIAL_STATUSES as readonly string[]).includes(d.status));
  const crit = new Map(core.criteria.map(c => [c.id, c]));
  const unmapped = new Set<string>();

  put(ws.getCell('A1'), `TỔNG HỢP THI ĐUA TUẦN: ${w.week_number}`);
  put(ws.getCell('A2'), `(Từ ngày: ${viDate(w.start_date)}  đến ngày ${viDate(w.end_date)})`);
  // Cột XẾP HẠNG bổ sung (AE)
  ws.mergeCells('AE4:AE5'); copyStyle(ws.getCell('AD4'), ws.getCell('AE4')); put(ws.getCell('AE4'), 'XẾP HẠNG');
  ws.getColumn('AE').width = 7;

  for (let r = last; r >= 6; r--) {
    for (const col of ['X', 'Z', 'AA', 'AD']) put(ws.getCell(`${col}${r}`), null);
    copyStyle(ws.getCell(`AD${r}`), ws.getCell(`AE${r}`));
  }
  classes.forEach((c, i) => {
    const r = 6 + i; const s = scores.find(x => x.class_id === c.id)!;
    put(ws.getCell(`A${r}`), two(i + 1)); put(ws.getCell(`B${r}`), c.class_name);
    const counts: Record<string, number> = {};
    for (const d of official.filter(x => x.class_id === c.id && x.total_deduction > 0)) {
      const cr = crit.get(d.criterion_id); const key = cr?.report_col;
      if (!key) { if (cr) unmapped.add(cr.name); continue; }
      const n = cr.calculation_type === 'range' || cr.calculation_type === 'multiplier' || cr.calculation_type === 'manual' ? 1 : Number(d.quantity);
      counts[key] = (counts[key] ?? 0) + n;
    }
    for (const rc of REPORT_COLUMNS) put(ws.getCell(`${rc.col}${r}`), counts[rc.key] ? round(counts[rc.key], 2) : null);
    const avg = r2(s.lesson_average); const tdth = avg === null ? 0 : round(avg * factor, 2);
    const remain = round(base - s.discipline_total, 2);
    put(ws.getCell(`X${r}`), round(s.discipline_total, 2));
    put(ws.getCell(`Y${r}`), avg);
    put(ws.getCell(`Z${r}`), { formula: `Y${r}*${factor}`, result: tdth });
    put(ws.getCell(`AA${r}`), { formula: `${base}-X${r}`, result: remain });
    put(ws.getCell(`AB${r}`), s.dac_thu || null);
    put(ws.getCell(`AC${r}`), s.cong || null);
    put(ws.getCell(`AD${r}`), { formula: `AA${r}+Z${r}+AB${r}+AC${r}`, result: round(remain + tdth + s.dac_thu + s.cong, 2) });
    put(ws.getCell(`AE${r}`), s.rank); ws.getCell(`AE${r}`).numFmt = '0';
    ['X', 'Y', 'Z', 'AA', 'AD'].forEach(col => { ws.getCell(`${col}${r}`).numFmt = '0.00'; });
  });
  for (let r = 6 + classes.length; r <= last; r++) { put(ws.getCell(`B${r}`), null); for (const rc of REPORT_COLUMNS) put(ws.getCell(`${rc.col}${r}`), null); }
  // Dòng cộng
  for (const rc of REPORT_COLUMNS) {
    const sum = classes.reduce((a, _c, i) => a + Number(ws.getCell(`${rc.col}${6 + i}`).value ?? 0), 0);
    put(ws.getCell(`${rc.col}${totalRow}`), { formula: `SUM(${rc.col}6:${rc.col}${last})`, result: sum });
  }
  // Lưu ý trong tuần
  const notes: string[] = ['- Các cột lỗi ghi số lượt vi phạm đã được Tổng phụ trách xác nhận; “Tổng điểm trừ” tính theo Quy chế thi đua nề nếp (đúng điểm trên ứng dụng).',
    `- Điểm SĐB = điểm trung bình sổ theo dõi tiết học (chỉ tính tiết đã chấm); Tổng điểm = ${base} − Tổng điểm trừ + Điểm SĐB × ${factor} + Điểm đặc thù + Điểm cộng.`];
  const pend = data.discipline.filter(d => ['submitted', 'under_review', 'disputed'].includes(d.status)).length;
  if (pend) notes.push(`- Còn ${pend} ghi nhận chờ duyệt / đang giải trình, chưa tính vào bảng này.`);
  const noTdth = scores.filter(s => s.lesson_count === 0).map(s => s.class_name);
  if (noTdth.length) notes.push(`- Chưa có điểm sổ TDTH: ${noTdth.join(', ')} (không xếp hạng).`);
  for (const b of (data.bonuses ?? []).filter(b => b.points)) notes.push(`- ${b.kind === 'cong' ? 'Điểm cộng' : 'Điểm đặc thù'} lớp ${core.classes.find(c => c.id === b.class_id)?.class_name}: ${b.points > 0 ? '+' : ''}${String(b.points).replace('.', ',')} – ${b.reason ?? ''}`);
  if (unmapped.size) notes.push(`- Lỗi chưa gán cột trong mẫu (vẫn tính vào Tổng điểm trừ): ${[...unmapped].join('; ')}.`);
  notes.forEach((t, i) => { const c = ws.getCell(`A${totalRow + 2 + i}`); put(c, t); c.font = { name: 'Arial', size: 10, italic: true }; });
  ws.pageSetup = { ...ws.pageSetup, orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true };
  return save(wb, `Tong_hop_thi_dua_tuan_${w.week_number}.xlsx`);
}

// ------------------------------------------------------------------ THÁNG
export async function exportMonthTemplate(core: Core, year: number, month: number, data: Period, base: number) {
  const { wb, ws } = await loadTemplate('thang');
  const weeks = weeksInMonth(core.weeks, year, month).slice(0, 5);
  const classes = orderClasses(ws, core.classes);
  const slots = ensureRows(ws, classes.length);
  const last = 5 + slots;
  const rows = computeMonthScores({ classes, ...data, weeks, base });
  put(ws.getCell('A1'), 'Liên đội trường THCS 1 Đá Bạc');
  put(ws.getCell('A3'), `TỔNG HỢP THI ĐUA THÁNG ${two(month)} NĂM ${year}`);
  const wcols = ['C', 'D', 'E', 'F', 'G'];
  wcols.forEach((col, i) => put(ws.getCell(`${col}5`), weeks[i] ? `TUẦN ${weeks[i].week_number}` : ''));
  put(ws.getCell('I5'), 'Ghi chú (TB – hạng)'); ws.getColumn('I').width = 24;
  classes.forEach((c, i) => {
    const r = 6 + i; const m = rows.find(x => x.class_id === c.id)!;
    put(ws.getCell(`A${r}`), two(i + 1)); put(ws.getCell(`B${r}`), c.class_name);
    wcols.forEach((col, k) => { put(ws.getCell(`${col}${r}`), k < weeks.length ? r2(m.week_totals[k]) : null); ws.getCell(`${col}${r}`).numFmt = '0.00'; });
    const sum = m.week_totals.reduce<number>((a, b) => a + (b ?? 0), 0);
    put(ws.getCell(`H${r}`), { formula: `SUM(C${r}:G${r})`, result: round(sum, 2) }); ws.getCell(`H${r}`).numFmt = '0.00';
    put(ws.getCell(`I${r}`), m.total === null ? 'Chưa đủ dữ liệu' : `TB ${round(m.total, 2).toLocaleString('vi-VN', { minimumFractionDigits: 2 })} – hạng ${m.rank}`);
    ws.getCell(`I${r}`).font = { name: 'Arial', size: 10 }; ws.getCell(`I${r}`).alignment = { horizontal: 'left', vertical: 'middle' };
  });
  for (let r = 6 + classes.length; r <= last; r++) ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].forEach(col => put(ws.getCell(`${col}${r}`), null));
  // Xếp hạng thi đua tháng: Nhất, Nhì, Ba (đồng hạng ghi chung)
  const start = last + 3; // mẫu: dòng 28 khi có 20 dòng lớp
  ['Nhất', 'Nhì', 'Ba'].forEach((label, i) => {
    const r = start + i; const names = rows.filter(x => x.rank === i + 1).map(x => x.class_name);
    put(ws.getCell(`A${r}`), two(i + 1)); put(ws.getCell(`B${r}`), names.join(', ') || '—'); put(ws.getCell(`C${r}`), label);
  });
  const note = ws.getCell(`A${start + 4}`);
  note.alignment = { horizontal: 'left', vertical: 'top', wrapText: false };
  put(note, `Điểm tháng = trung bình cộng điểm các tuần (${weeks.map(w => `tuần ${w.week_number}`).join(', ')}); cột CỘNG là tổng các tuần. Đồng điểm xếp đồng hạng.`);
  note.font = { name: 'Arial', size: 10, italic: true };
  ws.pageSetup = { ...ws.pageSetup, paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true };
  return save(wb, `Tong_hop_thi_dua_thang_${two(month)}_${year}.xlsx`);
}

// ------------------------------------------------------------------ NĂM HỌC
export async function exportYearTemplate(core: Core, data: Period, base: number) {
  const y = core.year; if (!y) throw new Error('Chưa có năm học');
  const { wb, ws } = await loadTemplate('nam');
  // Tháng 9 → tháng 5 (9 cột C..K)
  const sy = Number(y.start_date.slice(0, 4));
  const months: [number, number][] = [[sy, 9], [sy, 10], [sy, 11], [sy, 12], [sy + 1, 1], [sy + 1, 2], [sy + 1, 3], [sy + 1, 4], [sy + 1, 5]];
  const cols = ['C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];
  const classes = orderClasses(ws, core.classes);
  const slots = ensureRows(ws, classes.length);
  const last = 5 + slots;
  const perMonth = months.map(([yy, mm]) => computeMonthScores({ classes, ...data, weeks: weeksInMonth(core.weeks, yy, mm), base }));
  put(ws.getCell('A1'), 'Liên đội trường THCS 1 Đá Bạc');
  put(ws.getCell('A3'), `TỔNG HỢP THI ĐUA NỀ NẾP NĂM HỌC ${y.name.replace('-', ' - ')}`);
  months.forEach(([, mm], i) => put(ws.getCell(`${cols[i]}5`), `Tháng ${two(mm)}`));
  put(ws.getCell('L5'), 'Tổng (TB)');
  copyStyle(ws.getCell('M5'), ws.getCell('N5')); put(ws.getCell('N5'), 'Xếp hạng'); ws.getColumn('N').width = 9;
  const yearTotals = classes.map(c => {
    const vals = perMonth.map(pm => pm.find(x => x.class_id === c.id)?.total ?? null);
    const v = vals.filter((x): x is number => x !== null);
    return { c, vals, avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, rank: null as number | null };
  });
  const sorted = yearTotals.filter(t => t.avg !== null).sort((a, b) => round(b.avg!, 2) - round(a.avg!, 2));
  sorted.forEach((t, i) => { t.rank = i > 0 && round(t.avg!, 2) === round(sorted[i - 1].avg!, 2) ? sorted[i - 1].rank : i + 1; });
  yearTotals.forEach((t, i) => {
    const r = 6 + i;
    put(ws.getCell(`A${r}`), two(i + 1)); put(ws.getCell(`B${r}`), t.c.class_name);
    t.vals.forEach((v, k) => { const cell = ws.getCell(`${cols[k]}${r}`); put(cell, r2(v)); cell.numFmt = '0.00'; cell.alignment = { horizontal: 'right', vertical: 'middle' }; cell.font = { name: 'Arial', size: 10 }; });
    ws.getCell(`A${r}`).alignment = { horizontal: 'center', vertical: 'middle' }; ws.getCell(`N${r}`).alignment = { horizontal: 'center', vertical: 'middle' };
    put(ws.getCell(`L${r}`), t.avg === null ? null : { formula: `IFERROR(AVERAGE(C${r}:K${r}),"")`, result: round(t.avg, 2) }); ws.getCell(`L${r}`).numFmt = '0.00';
    copyStyle(ws.getCell(`M${r}`), ws.getCell(`N${r}`)); put(ws.getCell(`N${r}`), t.rank);
  });
  for (let r = 6 + classes.length; r <= last; r++) { ['B', ...cols, 'L', 'M', 'N'].forEach(col => put(ws.getCell(`${col}${r}`), null)); copyStyle(ws.getCell(`M${r}`), ws.getCell(`N${r}`)); }
  const note = ws.getCell(`A${last + 2}`); note.alignment = { horizontal: 'left' };
  put(note, 'Điểm tháng = trung bình các tuần trong tháng; Tổng = trung bình các tháng đã có điểm. Cột “Xếp loại” để trống – nhà trường ghi theo tiêu chuẩn xếp loại.');
  note.font = { name: 'Arial', size: 10, italic: true };
  ws.pageSetup = { ...ws.pageSetup, orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true };
  return save(wb, `Tong_hop_thi_dua_nam_hoc_${y.name}.xlsx`);
}
