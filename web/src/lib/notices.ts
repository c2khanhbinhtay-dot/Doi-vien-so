// Thông báo hệ thống (hiện ra màn hình điện thoại / máy tính) khi có thông báo mới trong app:
// kế hoạch công tác Đội, góp ý, giải trình, yêu cầu cấp lại mật khẩu…
import { Capacitor } from '@capacitor/core';
import type { Db } from './db';

const KEY_ON = 'dvs_sys_notice';
const KEY_SEEN = 'dvs_notice_seen';
export const sysNoticeEnabled = () => { try { return localStorage.getItem(KEY_ON) !== '0'; } catch { return true; } };
export async function setSysNotice(on: boolean): Promise<string> {
  try { localStorage.setItem(KEY_ON, on ? '1' : '0'); } catch { /* ignore */ }
  if (!on) return 'Đã tắt báo ra màn hình';
  if (Capacitor.isNativePlatform()) {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const p = await LocalNotifications.requestPermissions();
    return p.display === 'granted' ? 'Đã bật báo ra màn hình' : 'Điện thoại chưa cho phép thông báo – vào Cài đặt › Ứng dụng › Đội viên số › Thông báo để bật';
  }
  if ('Notification' in window) {
    const r = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
    return r === 'granted' ? 'Đã bật báo ra màn hình' : 'Trình duyệt chưa cho phép thông báo – bấm biểu tượng ổ khóa cạnh địa chỉ trang để cho phép';
  }
  return 'Thiết bị này chỉ hiện thông báo trong app';
}

export type NoticeCat = 'kehoach' | 'gopy' | 'khac';
export const catOf = (title: string): NoticeCat => (/^Kế hoạch/i.test(title) ? 'kehoach' : /^Góp ý/i.test(title) ? 'gopy' : 'khac');

interface Row { id: string; title: string; body: string | null; is_read: boolean; created_at: string }
const seen = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY_SEEN) ?? '[]'); } catch { return []; } };
const hash = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return 80000 + (Math.abs(h) % 9999); };
let channelMade = false;

async function show(n: Row) {
  const body = (n.body ?? '').slice(0, 300);
  if (Capacitor.isNativePlatform()) {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    if (!channelMade) { try { await LocalNotifications.createChannel({ id: 'thong-bao', name: 'Thông báo Liên đội', description: 'Kế hoạch công tác Đội, góp ý, giải trình…', importance: 4, visibility: 1 }); } catch { /* iOS */ } channelMade = true; }
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;
    await LocalNotifications.schedule({ notifications: [{ id: hash(n.id), title: n.title, body, largeBody: body, channelId: 'thong-bao', extra: { page: 'thongbao' } }] });
    return;
  }
  if ('Notification' in window && Notification.permission === 'granted') {
    const x = new Notification(n.title, { body, icon: `${import.meta.env.BASE_URL}icons/icon-192.png`, tag: n.id });
    x.onclick = () => { window.focus(); location.hash = 'thongbao'; };
  }
}

/** Đọc thông báo chưa đọc; báo ra màn hình những cái mới (lần đầu chỉ báo cái tạo trong 30 phút gần đây). */
export async function pollNotices(db: Db, userId: string): Promise<Row[]> {
  const rows = await db.list<Row>('notifications', { eq: { user_id: userId, is_read: false }, order: ['created_at', false], limit: 50 });
  const s = seen(); const first = !s.length;
  const fresh = rows.filter(r => !s.includes(r.id) && (!first || Date.now() - new Date(r.created_at).getTime() < 30 * 60e3));
  if (sysNoticeEnabled()) for (const n of fresh.slice(0, 3).reverse()) await show(n).catch(() => undefined);
  try { localStorage.setItem(KEY_SEEN, JSON.stringify([...rows.map(r => r.id), ...s].slice(0, 300))); } catch { /* ignore */ }
  return rows;
}

/** Đánh dấu đã đọc các thông báo thuộc một mục (khi mở mục Kế hoạch / Góp ý) */
export async function markCatRead(db: Db, rows: Row[], cat: NoticeCat) {
  for (const r of rows.filter(x => catOf(x.title) === cat)) await db.update('notifications', r.id, { is_read: true }).catch(() => undefined);
}

/** Bấm vào thông báo trên điện thoại → mở mục Thông báo */
let tapInit = false;
export async function initNoticeTap() {
  if (tapInit || !Capacitor.isNativePlatform()) return; tapInit = true;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  await LocalNotifications.addListener('localNotificationActionPerformed', a => { const pg = (a.notification.extra as { page?: string } | undefined)?.page; if (pg) location.hash = pg; });
}
