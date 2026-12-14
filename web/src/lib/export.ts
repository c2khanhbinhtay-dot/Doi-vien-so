// Xuất báo cáo Word (.docx), Excel (.xlsx), PDF từ cùng một mô hình nội dung.
import { Capacitor } from '@capacitor/core';
import { SCHOOL } from '../config';
import { todayVN } from './dates';

export interface DocColumn { header: string; width?: number; align?: 'left' | 'center' | 'right'; numeric?: boolean }
export interface DocTable { columns: DocColumn[]; rows: (string | number | null)[][] }
export interface DocSection { heading?: string; paragraphs?: string[]; bullets?: string[]; table?: DocTable; sheetName?: string }
export interface DocModel { title: string; subtitle?: string; sections: DocSection[]; signers?: [string, string]; landscape?: boolean }

const dateLine = () => { const [y, m, d] = todayVN().split('-'); return `Đá Bạc, ngày ${d} tháng ${m} năm ${y}`; };
const cellText = (v: string | number | null, numeric?: boolean) =>
  v === null || v === undefined || v === '' ? '' : typeof v === 'number' && numeric ? v.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v);

export function safeFileName(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^a-zA-Z0-9 _.-]/g, '').replace(/\s+/g, '_');
}

async function blobToBase64(b: Blob): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(b); });
}

/** Lưu file: trên APK Android → thư mục Documents + mở hộp chia sẻ; trên trình duyệt → tải xuống. */
export async function saveFile(blob: Blob, fileName: string): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const data = await blobToBase64(blob);
    const res = await Filesystem.writeFile({ path: `DoiVienSo/${fileName}`, data, directory: Directory.Documents, recursive: true });
    try { await Share.share({ title: fileName, url: res.uri, dialogTitle: 'Chia sẻ / mở báo cáo' }); } catch { /* người dùng đóng hộp chia sẻ */ }
    return `Đã lưu vào Documents/DoiVienSo/${fileName}`;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return `Đã tải xuống ${fileName}`;
}

// ------------------------------------------------------------------ EXCEL
export async function exportExcel(doc: DocModel, fileBase: string) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(); wb.creator = SCHOOL.unionName; wb.created = new Date();
  const tables = doc.sections.filter(s => s.table);
  const used = new Set<string>();
  for (const s of tables) {
    let name = (s.sheetName ?? s.heading ?? 'Bang').replace(/[\\/*?:[\]]/g, '').slice(0, 28) || 'Bang';
    while (used.has(name)) name = name.slice(0, 26) + '_' + used.size; used.add(name);
    const ws = wb.addWorksheet(name, { pageSetup: { paperSize: 9, orientation: doc.landscape ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    const cols = s.table!.columns; const nCol = cols.length;
    const font = { name: 'Times New Roman', size: 12 };
    const line = (text: string, bold = false, size = 12, align: 'left' | 'center' = 'left') => {
      const r = ws.addRow([text]); ws.mergeCells(r.number, 1, r.number, nCol);
      r.getCell(1).font = { ...font, bold, size }; r.getCell(1).alignment = { horizontal: align, vertical: 'middle', wrapText: true };
    };
    line(SCHOOL.schoolName); line(SCHOOL.unionName, true);
    ws.addRow([]);
    line(doc.title.toUpperCase(), true, 14, 'center');
    if (doc.subtitle) line(doc.subtitle, false, 12, 'center');
    if (s.heading) line(s.heading, true, 12, 'left');
    const head = ws.addRow(cols.map(c => c.header));
    head.eachCell(c => {
      c.font = { ...font, bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF173F70' } };
      c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      c.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
    });
    head.height = 32;
    for (const row of s.table!.rows) {
      const r = ws.addRow(row.map(v => (v === null ? '' : v)));
      r.eachCell({ includeEmpty: true }, (c, i) => {
        const col = cols[i - 1]; c.font = font;
        c.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
        c.alignment = { horizontal: col?.align ?? (col?.numeric ? 'right' : 'left'), vertical: 'middle', wrapText: true };
        if (col?.numeric && typeof c.value === 'number') c.numFmt = '0.00';
      });
    }
    cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.width ?? Math.max(10, c.header.length + 2); });
    ws.addRow([]);
    const dl = ws.addRow([]); dl.getCell(Math.max(1, nCol - 2)).value = dateLine(); dl.getCell(Math.max(1, nCol - 2)).font = { ...font, italic: true };
    ws.views = [{ state: 'frozen', ySplit: head.number }];
  }
  if (!tables.length) wb.addWorksheet('Trong');
  const buf = await wb.xlsx.writeBuffer();
  return saveFile(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${safeFileName(fileBase)}.xlsx`);
}

// ------------------------------------------------------------------ WORD
export async function exportWord(doc: DocModel, fileBase: string) {
  const d = await import('docx');
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, PageOrientation, VerticalAlign } = d;
  const F = 'Times New Roman';
  const run = (text: string, o: { bold?: boolean; italics?: boolean; size?: number; color?: string } = {}) => new TextRun({ text, font: F, size: (o.size ?? 13) * 2, bold: o.bold, italics: o.italics, color: o.color });
  const para = (children: InstanceType<typeof TextRun>[], align: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT, after = 80) =>
    new Paragraph({ children, alignment: align, spacing: { after, line: 300 } });
  const noBorder = { top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } };
  const header = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE }, borders: { ...noBorder, insideHorizontal: noBorder.top, insideVertical: noBorder.top },
    rows: [new TableRow({ children: [
      new TableCell({ borders: noBorder, width: { size: 50, type: WidthType.PERCENTAGE }, children: [para([run(SCHOOL.schoolName, { size: 12 })], AlignmentType.CENTER, 0), para([run(SCHOOL.unionName, { bold: true, size: 12 })], AlignmentType.CENTER, 0), para([run('*****', { size: 11 })], AlignmentType.CENTER, 0)] }),
      new TableCell({ borders: noBorder, width: { size: 50, type: WidthType.PERCENTAGE }, children: [para([run('ĐỘI TNTP HỒ CHÍ MINH', { bold: true, size: 12 })], AlignmentType.CENTER, 0), para([run('———', { size: 11 })], AlignmentType.CENTER, 0), para([run(dateLine(), { italics: true, size: 12 })], AlignmentType.CENTER, 0)] }),
    ] })],
  });
  const body: (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[] = [header, para([run('')]),
    para([run(doc.title.toUpperCase(), { bold: true, size: 14 })], AlignmentType.CENTER, 40)];
  if (doc.subtitle) body.push(para([run(doc.subtitle, { italics: true })], AlignmentType.CENTER, 200));
  for (const s of doc.sections) {
    if (s.heading) body.push(new Paragraph({ children: [run(s.heading, { bold: true })], spacing: { before: 160, after: 80 } }));
    for (const p of s.paragraphs ?? []) for (const line of p.split('\n')) body.push(new Paragraph({ children: [run(line)], alignment: AlignmentType.JUSTIFIED, spacing: { after: 60, line: 300 }, indent: { firstLine: 567 } }));
    for (const b of s.bullets ?? []) body.push(new Paragraph({ children: [run('- ' + b)], alignment: AlignmentType.JUSTIFIED, spacing: { after: 40, line: 300 }, indent: { left: 284 } }));
    if (s.table) {
      const cols = s.table.columns; const totalW = cols.reduce((a, c) => a + (c.width ?? 12), 0);
      const cell = (text: string, col: DocColumn, head = false) => new TableCell({
        width: { size: Math.round(((col.width ?? 12) / totalW) * 100), type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlign.CENTER, shading: head ? { fill: 'EAF1F8' } : undefined,
        margins: { top: 40, bottom: 40, left: 80, right: 80 },
        children: [new Paragraph({ alignment: head ? AlignmentType.CENTER : col.align === 'center' ? AlignmentType.CENTER : col.numeric || col.align === 'right' ? AlignmentType.RIGHT : AlignmentType.LEFT, children: [run(text, { bold: head, size: 12 })] })],
      });
      body.push(new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [new TableRow({ tableHeader: true, children: cols.map(c => cell(c.header, c, true)) }),
          ...s.table.rows.map(r => new TableRow({ cantSplit: true, children: r.map((v, i) => cell(cellText(v, cols[i]?.numeric), cols[i])) }))],
      }));
      body.push(para([run('')]));
    }
  }
  if (doc.signers) {
    body.push(para([run('')]));
    body.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE }, borders: { ...noBorder, insideHorizontal: noBorder.top, insideVertical: noBorder.top },
      rows: [new TableRow({ children: doc.signers.map(sg => new TableCell({ borders: noBorder, width: { size: 50, type: WidthType.PERCENTAGE }, children: [para([run(sg, { bold: true })], AlignmentType.CENTER, 0), para([run('(Ký, ghi rõ họ tên)', { italics: true, size: 12 })], AlignmentType.CENTER, 0)] })) })],
    }));
  }
  const document = new Document({
    creator: SCHOOL.unionName, title: doc.title,
    sections: [{ properties: { page: { size: doc.landscape ? { orientation: PageOrientation.LANDSCAPE, width: 16838, height: 11906 } : { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1701, right: 1134 } } }, children: body }],
  });
  const blob = await Packer.toBlob(document);
  return saveFile(blob, `${safeFileName(fileBase)}.docx`);
}

// ------------------------------------------------------------------ PDF
let fontCache: { r: string; b: string } | null = null;
async function loadFonts() {
  if (fontCache) return fontCache;
  const get = async (f: string) => blobToBase64(await (await fetch(`${import.meta.env.BASE_URL}fonts/${f}`)).blob());
  fontCache = { r: await get('LiberationSerif-Regular.ttf'), b: await get('LiberationSerif-Bold.ttf') };
  return fontCache;
}

export async function exportPdf(doc: DocModel, fileBase: string) {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const f = await loadFonts();
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: doc.landscape ? 'landscape' : 'portrait' });
  pdf.addFileToVFS('LS-R.ttf', f.r); pdf.addFont('LS-R.ttf', 'LS', 'normal');
  pdf.addFileToVFS('LS-B.ttf', f.b); pdf.addFont('LS-B.ttf', 'LS', 'bold');
  const W = pdf.internal.pageSize.getWidth(); const H = pdf.internal.pageSize.getHeight();
  const ML = 25, MR = 15; const CW = W - ML - MR;
  let y = 15;
  const text = (s: string, x: number, size: number, bold = false, align: 'left' | 'center' | 'right' = 'left') => { pdf.setFont('LS', bold ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.text(s, x, y, { align }); };
  const leftC = ML + CW * 0.22, rightC = ML + CW * 0.72;
  text(SCHOOL.schoolName, leftC, 11, false, 'center'); text('ĐỘI TNTP HỒ CHÍ MINH', rightC, 11, true, 'center'); y += 5;
  text(SCHOOL.unionName, leftC, 11, true, 'center'); y += 4; text('*****', leftC, 10, false, 'center');
  y -= 4; pdf.setFont('LS', 'normal'); pdf.setFontSize(11); pdf.text(dateLine(), rightC, y + 4, { align: 'center' });
  y += 14;
  text(doc.title.toUpperCase(), W / 2, 14, true, 'center'); y += 6;
  if (doc.subtitle) { text(doc.subtitle, W / 2, 12, false, 'center'); y += 6; }
  y += 2;
  const ensure = (h: number) => { if (y + h > H - 18) { pdf.addPage(); y = 18; } };
  const wrap = (s: string, size: number, indent = 0, bold = false) => {
    pdf.setFont('LS', bold ? 'bold' : 'normal'); pdf.setFontSize(size);
    const lines = pdf.splitTextToSize(s, CW - indent) as string[];
    for (const ln of lines) { ensure(6); pdf.text(ln, ML + indent, y); y += size * 0.47; }
  };
  for (const s of doc.sections) {
    if (s.heading) { y += 2; wrap(s.heading, 12.5, 0, true); y += 1; }
    for (const p of s.paragraphs ?? []) for (const ln of p.split('\n')) { wrap(ln, 12.5, 0); y += 1; }
    for (const b of s.bullets ?? []) { wrap('- ' + b, 12.5, 4); }
    if (s.table) {
      const cols = s.table.columns; const totalW = cols.reduce((a, c) => a + (c.width ?? 12), 0);
      autoTable(pdf, {
        startY: y + 1, margin: { left: ML, right: MR },
        head: [cols.map(c => c.header)],
        body: s.table.rows.map(r => r.map((v, i) => cellText(v, cols[i]?.numeric))),
        styles: { font: 'LS', fontSize: 10.5, cellPadding: 1.4, lineColor: [120, 120, 120], lineWidth: 0.15, textColor: [20, 20, 20], valign: 'middle' },
        headStyles: { font: 'LS', fontStyle: 'bold', fillColor: [234, 241, 248], textColor: [23, 63, 112], halign: 'center' },
        columnStyles: Object.fromEntries(cols.map((c, i) => [i, { cellWidth: (CW * (c.width ?? 12)) / totalW, halign: c.align ?? (c.numeric ? 'right' : 'left') }])),
      });
      y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
    }
  }
  if (doc.signers) {
    ensure(35); y += 4;
    doc.signers.forEach((sg, i) => { const x = i === 0 ? leftC : rightC; pdf.setFont('LS', 'bold'); pdf.setFontSize(12); pdf.text(sg, x, y, { align: 'center' }); pdf.setFont('LS', 'normal'); pdf.setFontSize(10.5); pdf.text('(Ký, ghi rõ họ tên)', x, y + 5, { align: 'center' }); });
  }
  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) { pdf.setPage(i); pdf.setFont('LS', 'normal'); pdf.setFontSize(9); pdf.setTextColor(120); pdf.text(`Trang ${i}/${pages}`, W - MR, H - 8, { align: 'right' }); pdf.setTextColor(0); }
  return saveFile(pdf.output('blob'), `${safeFileName(fileBase)}.pdf`);
}

export async function exportAs(kind: 'xlsx' | 'docx' | 'pdf', doc: DocModel, fileBase: string) {
  if (kind === 'xlsx') return exportExcel(doc, fileBase);
  if (kind === 'docx') return exportWord(doc, fileBase);
  return exportPdf(doc, fileBase);
}
