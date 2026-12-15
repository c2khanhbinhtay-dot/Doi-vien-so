// Nhắc lịch dạy cho giáo viên bộ môn: 06:45 (các tiết buổi sáng) và 12:45 (các tiết buổi chiều) mỗi ngày.
//  - APK Android: hẹn sẵn thông báo hệ thống cho 7 ngày tới (báo cả khi không mở app); làm mới mỗi lần mở app.
//  - Windows / trình duyệt: báo khi app đang chạy (Windows: thu nhỏ xuống khay hệ thống vẫn báo).
//  - Máy chủ (pg_cron, xem supabase_update_1_5.sql) ghi thêm vào mục Thông báo trong app.
import { Capacitor } from '@capacitor/core';
import type { Db } from './db';
import type { ClassRow, Session, Subject, Timetable } from '../types';
import { addDays, todayVN, weekday, WEEKDAY_LABEL, viDate } from './dates';

export const REMIND_AT: Record<Session, { h: number; m: number; label: string }> = { sang: { h: 6, m: 45, label: '06:45' }, chieu: { h: 12, m: 45, label: '12:45' } };
const KEY = 'doivienso_remind_v1';

export interface DayLesson { session: Session; period: number; className: string; subject: string }

export function remindEnabled() { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } }
export function setRemindEnabled(on: boolean) { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* */ } }

export async function teacherTimetable(db: Db, teacherId: string) {
  return db.list<Timetable>('timetables', { eq: { teacher_id: teacherId } });
}

export function lessonsOn(tts: Timetable[], date: string, classes: ClassRow[], subjects: Subject[]): DayLesson[] {
  const wd = weekday(date);
  return tts.filter(t => t.weekday === wd && t.effective_from <= date && (!t.effective_to || t.effective_to >= date))
    .map(t => ({ session: t.session, period: t.period_number, className: classes.find(c => c.id === t.class_id)?.class_name ?? '?', subject: subjects.find(s => s.id === t.subject_id)?.subject_name ?? '' }))
    .sort((a, b) => (a.session === b.session ? 0 : a.session === 'sang' ? -1 : 1) || a.period - b.period);
}

export function reminderText(date: string, session: Session, ls: DayLesson[]) {
  const list = ls.filter(l => l.session === session);
  if (!list.length) return null;
  return {
    title: `Lịch dạy ${session === 'sang' ? 'buổi sáng' : 'buổi chiều'} – ${WEEKDAY_LABEL[weekday(date)]} ${viDate(date).slice(0, 5)}`,
    body: list.map(l => `Tiết ${l.period}: lớp ${l.className} – ${l.subject}`).join('\n'),
  };
}

/** APK Android: hẹn thông báo 7 ngày tới (xóa lịch cũ rồi hẹn lại theo TKB mới nhất) */
async function scheduleNative(tts: Timetable[], classes: ClassRow[], subjects: Subject[]) {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const perm = await LocalNotifications.checkPermissions();
  if (perm.display !== 'granted') { const r = await LocalNotifications.requestPermissions(); if (r.display !== 'granted') return 'Chưa cho phép thông báo'; }
  try { await LocalNotifications.createChannel({ id: 'lich-day', name: 'Nhắc lịch dạy', description: 'Báo các tiết dạy trong ngày lúc 06:45 và 12:45', importance: 4, visibility: 1 }); } catch { /* iOS */ }
  const pending = await LocalNotifications.getPending();
  const mine = pending.notifications.filter(n => n.id >= 70000 && n.id < 80000);
  if (mine.length) await LocalNotifications.cancel({ notifications: mine.map(n => ({ id: n.id })) });
  const now = Date.now(); const list = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(todayVN(), i); const ls = lessonsOn(tts, d, classes, subjects);
    for (const s of ['sang', 'chieu'] as Session[]) {
      const t = reminderText(d, s, ls); if (!t) continue;
      const at = new Date(`${d}T${String(REMIND_AT[s].h).padStart(2, '0')}:${String(REMIND_AT[s].m).padStart(2, '0')}:00+07:00`);
      if (at.getTime() <= now) continue;
      list.push({ id: 70000 + i * 10 + (s === 'sang' ? 1 : 2), title: t.title, body: t.body, largeBody: t.body, channelId: 'lich-day', schedule: { at, allowWhileIdle: true } });
    }
  }
  if (list.length) await LocalNotifications.schedule({ notifications: list });
  return `Đã hẹn ${list.length} lần nhắc trong 7 ngày tới`;
}

let timer: number | undefined;
/** Windows / web: kiểm tra mỗi 30 giây, báo một lần mỗi buổi */
function startInApp(get: () => { tts: Timetable[]; classes: ClassRow[]; subjects: Subject[] }, onShow: (title: string, body: string) => void) {
  if (timer) window.clearInterval(timer);
  const tick = () => {
    if (!remindEnabled()) return;
    const d = todayVN();
    const hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
    for (const s of ['sang', 'chieu'] as Session[]) {
      const at = REMIND_AT[s].label; const k = `doivienso_reminded_${d}_${s}`;
      // báo trong 3 giờ kể từ giờ hẹn, chỉ trước giờ vào buổi đó
      if (hm < at || hm > (s === 'sang' ? '09:45' : '15:45')) continue;
      try { if (localStorage.getItem(k)) continue; localStorage.setItem(k, '1'); } catch { /* */ }
      const { tts, classes, subjects } = get();
      const t = reminderText(d, s, lessonsOn(tts, d, classes, subjects)); if (!t) continue;
      onShow(t.title, t.body);
      try {
        if ('Notification' in window) {
          const show = () => new Notification(t.title, { body: t.body, icon: `${import.meta.env.BASE_URL}icons/icon-192.png`, tag: k });
          if (Notification.permission === 'granted') show(); else if (Notification.permission !== 'denied') Notification.requestPermission().then(p => p === 'granted' && show());
        }
      } catch { /* trình duyệt không hỗ trợ */ }
    }
  };
  tick(); timer = window.setInterval(tick, 30000);
}

export async function setupReminders(db: Db, teacherId: string, classes: ClassRow[], subjects: Subject[], onShow: (title: string, body: string) => void) {
  const tts = await teacherTimetable(db, teacherId);
  if (Capacitor.isNativePlatform()) {
    if (!remindEnabled()) { const { LocalNotifications } = await import('@capacitor/local-notifications'); const p = await LocalNotifications.getPending(); const mine = p.notifications.filter(n => n.id >= 70000 && n.id < 80000); if (mine.length) await LocalNotifications.cancel({ notifications: mine.map(n => ({ id: n.id })) }); return 'Đã tắt nhắc lịch dạy'; }
    return scheduleNative(tts, classes, subjects);
  }
  startInApp(() => ({ tts, classes, subjects }), onShow);
  return 'Nhắc khi app đang mở';
}
