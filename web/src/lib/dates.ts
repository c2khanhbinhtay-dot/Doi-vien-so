// Ngày tháng theo giờ Việt Nam (Asia/Ho_Chi_Minh), lưu dạng 'YYYY-MM-DD'
export function todayVN(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}
export function toDate(s: string) { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
export function toStr(d: Date) { return d.toISOString().slice(0, 10); }
export function addDays(s: string, n: number) { const d = toDate(s); d.setUTCDate(d.getUTCDate() + n); return toStr(d); }
/** 1 = Thứ Hai … 6 = Thứ Bảy, 7 = Chủ nhật */
export function weekday(s: string) { const w = toDate(s).getUTCDay(); return w === 0 ? 7 : w; }
export function mondayOf(s: string) { return addDays(s, 1 - weekday(s)); }
export function datesBetween(from: string, to: string) { const out: string[] = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; }
export const WEEKDAY_LABEL = ['', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];
export function viDate(s: string | null | undefined) { if (!s) return ''; const [y, m, d] = s.slice(0, 10).split('-'); return `${d}/${m}/${y}`; }
export function viDateTime(s: string | null | undefined) {
  if (!s) return '';
  return new Date(s).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
}
export function dayLabel(s: string) { return `${WEEKDAY_LABEL[weekday(s)]}, ${viDate(s)}`; }
