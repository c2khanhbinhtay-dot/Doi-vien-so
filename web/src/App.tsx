import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  House, ClipboardCheck, BookOpenCheck, Trophy, School, ShieldCheck, FileText, CalendarDays, MessageSquareText,
  Bell, Settings, UserCircle, Menu, LogOut, ClipboardList, X,
} from 'lucide-react';
import { AppProvider, useApp } from './lib/app';
import { SCHOOL } from './config';
import { Emblem } from './components/Emblem';
import { Spinner } from './components/ui';
import type { Role } from './types';
import { ROLE_LABEL } from './types';
import Login from './pages/Login';
import Home from './pages/Home';
import NeNep from './pages/NeNep';
import Tdth from './pages/Tdth';
import MyClass from './pages/MyClass';
import Review from './pages/Review';
import Ranking from './pages/Ranking';
import WeeklyReportPage from './pages/WeeklyReport';
import { SelfReportPage as SelfReport, PlansPage as Plans, FeedbackPage as Feedback, NotificationsPage as Notifications, AccountPage as Account } from './pages/Misc';
import Admin from './pages/Admin';
import { setupReminders } from './lib/reminders';
import { pollNotices, markCatRead, catOf, initNoticeTap } from './lib/notices';
import { Capacitor } from '@capacitor/core';

export type PageKey = 'home' | 'nenep' | 'tdth' | 'lop' | 'duyet' | 'xephang' | 'nhanxet' | 'tubaocao' | 'kehoach' | 'gopy' | 'thongbao' | 'quantri' | 'taikhoan';

interface NavItem { key: PageKey; label: string; icon: ReactNode; roles: Role[] | 'all'; main?: boolean }
const NAV: NavItem[] = [
  { key: 'home', label: 'Trang chủ', icon: <House />, roles: 'all', main: true },
  { key: 'nenep', label: 'Kiểm tra nề nếp', icon: <ClipboardCheck />, roles: ['admin', 'codo'], main: true },
  { key: 'tdth', label: 'Sổ theo dõi tiết học', icon: <BookOpenCheck />, roles: ['admin', 'gvbm'], main: true },
  { key: 'lop', label: 'Lớp của tôi', icon: <School />, roles: ['admin', 'gvcn', 'bcs'], main: true },
  { key: 'duyet', label: 'Duyệt & giải trình', icon: <ShieldCheck />, roles: ['admin'], main: true },
  { key: 'xephang', label: 'Bảng xếp hạng', icon: <Trophy />, roles: 'all', main: true },
  { key: 'nhanxet', label: 'Nhận xét tuần', icon: <FileText />, roles: 'all' },
  { key: 'tubaocao', label: 'Tự báo cáo lớp', icon: <ClipboardList />, roles: ['admin', 'ldt', 'gvcn', 'bcs'] },
  { key: 'kehoach', label: 'Kế hoạch công tác Đội', icon: <CalendarDays />, roles: 'all' },
  { key: 'gopy', label: 'Góp ý', icon: <MessageSquareText />, roles: 'all' },
  { key: 'thongbao', label: 'Thông báo', icon: <Bell />, roles: 'all' },
  { key: 'quantri', label: 'Quản trị hệ thống', icon: <Settings />, roles: ['admin'] },
  { key: 'taikhoan', label: 'Tài khoản & giao diện', icon: <UserCircle />, roles: 'all' },
];

function Shell() {
  const { session, loading, has, db, setSession, toastMsg } = useApp();
  const [page, setPage] = useState<PageKey>(() => (location.hash.slice(1) as PageKey) || 'home');
  const [menu, setMenu] = useState(false);
  const [unread, setUnread] = useState(0);
  const items = useMemo(() => NAV.filter(n => n.roles === 'all' || has(...n.roles)), [has]);

  useEffect(() => { location.hash = page; window.scrollTo(0, 0); setMenu(false); }, [page]);
  useEffect(() => { if (session && !items.some(i => i.key === page)) setPage('home'); }, [session, items, page]);
  useEffect(() => {
    const onHash = () => { const h = location.hash.slice(1) as PageKey; if (h && NAV.some(n => n.key === h)) setPage(h); };
    window.addEventListener('hashchange', onHash); return () => window.removeEventListener('hashchange', onHash);
  }, []);
  // Nhắc lịch dạy cho GVBM (06:45 và 12:45)
  const { core, toast } = useApp();
  useEffect(() => {
    if (!session || !has('gvbm') || !core.classes.length) return;
    const run = () => setupReminders(db, session.profile.id, core.classes, core.subjects, (t, b) => toast(`${t}: ${b.replace(/\n/g, '; ')}`)).catch(() => undefined);
    run();
    let off: (() => void) | undefined;
    if (Capacitor.isNativePlatform()) import('@capacitor/app').then(({ App }) => App.addListener('resume', run).then(h => { off = () => h.remove(); }));
    return () => off?.();
  }, [db, session, has, core.classes, core.subjects, toast]);
  const [catUnread, setCatUnread] = useState({ kehoach: 0, gopy: 0 });
  useEffect(() => {
    if (!session) return;
    let stop = false; let off: (() => void) | undefined;
    const run = async () => {
      try {
        let rows = await pollNotices(db, session.profile.id);
        if (page === 'kehoach' || page === 'gopy') { await markCatRead(db, rows, page); rows = rows.filter(r => catOf(r.title) !== page); }
        if (stop) return;
        setUnread(rows.length);
        setCatUnread({ kehoach: rows.filter(r => catOf(r.title) === 'kehoach').length, gopy: rows.filter(r => catOf(r.title) === 'gopy').length });
      } catch { /* mất mạng: thử lại lần sau */ }
    };
    run(); initNoticeTap().catch(() => undefined);
    const t = setInterval(run, 60_000);
    const vis = () => { if (document.visibilityState === 'visible') run(); };
    document.addEventListener('visibilitychange', vis);
    if (Capacitor.isNativePlatform()) import('@capacitor/app').then(({ App }) => App.addListener('resume', run).then(h => { off = () => h.remove(); }));
    return () => { stop = true; clearInterval(t); document.removeEventListener('visibilitychange', vis); off?.(); };
  }, [db, session, page]);

  if (loading) return <div className="grid h-full place-items-center"><Spinner /></div>;
  if (!session) return <Login />;

  const go = (k: PageKey) => setPage(k);
  const view: Record<PageKey, ReactNode> = {
    home: <Home go={go} />, nenep: <NeNep />, tdth: <Tdth />, lop: <MyClass />, duyet: <Review />, xephang: <Ranking />,
    nhanxet: <WeeklyReportPage />, tubaocao: <SelfReport />, kehoach: <Plans />, gopy: <Feedback />, thongbao: <Notifications onRead={() => setUnread(0)} />,
    quantri: <Admin />, taikhoan: <Account />,
  };
  const mains = items.filter(i => i.main).slice(0, 4);
  const NavList = (
    <nav className="flex flex-col gap-1">
      {items.map(i => (
        <button key={i.key} onClick={() => go(i.key)}
          className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14.5px] font-medium transition [&>svg]:h-5 [&>svg]:w-5 ${page === i.key ? 'bg-white text-doi-navy shadow-sm' : 'text-white/85 hover:bg-white/10'}`}>
          {i.icon}<span className="flex-1">{i.label}</span>
          {i.key === 'thongbao' && unread > 0 && <span className="rounded-full bg-doi-red px-1.5 text-xs text-white">{unread}</span>}
          {(i.key === 'kehoach' || i.key === 'gopy') && catUnread[i.key] > 0 && <span className="rounded-full bg-doi-gold px-1.5 text-xs font-semibold text-doi-navy">{catUnread[i.key]} mới</span>}
        </button>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-full">
      {/* Thanh điều hướng máy tính / máy tính bảng */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-y-auto bg-doi-navy p-3 lg:flex">
        <Brand />
        <div className="mt-2 mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-white/50">Menu điều hướng</div>
        {NavList}
        <div className="mt-auto rounded-xl bg-white/10 p-3 text-xs text-white/80">
          <div className="font-semibold text-white">{session.profile.full_name}</div>
          <div>{session.roles.map(r => ROLE_LABEL[r]).join(', ') || 'Chưa phân vai trò'}</div>
          <button onClick={async () => { await db.signOut(); setSession(null); }} className="mt-2 inline-flex items-center gap-1 text-white hover:underline"><LogOut className="h-3.5 w-3.5" />Đăng xuất</button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Thanh trên điện thoại */}
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b-4 border-doi-red bg-doi-navy px-3 py-2 text-white lg:hidden">
          <Emblem size={36} />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[11px] font-normal">{SCHOOL.schoolName}</div>
            <div className="truncate text-[13px] font-bold">{SCHOOL.unionName}</div>
          </div>
          <button onClick={() => go('thongbao')} className="relative rounded-lg p-2 hover:bg-white/10" aria-label="Thông báo">
            <Bell className="h-5 w-5" />{unread > 0 && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-doi-gold" />}
          </button>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-3 pb-24 sm:p-5 lg:pb-8">{view[page]}</main>

        {/* Thanh dưới điện thoại */}
        <nav className="safe-b fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-white lg:hidden">
          {mains.map(i => (
            <button key={i.key} onClick={() => go(i.key)} className={`flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium [&>svg]:h-5 [&>svg]:w-5 ${page === i.key ? 'text-doi-red' : 'text-slate-500'}`}>
              {i.icon}<span className="max-w-full truncate px-1">{i.label.replace('Sổ theo dõi tiết học', 'Sổ TDTH').replace('Kiểm tra nề nếp', 'Nề nếp').replace('Bảng xếp hạng', 'Xếp hạng').replace('Duyệt & giải trình', 'Duyệt')}</span>
            </button>
          ))}
          <button onClick={() => setMenu(true)} className="relative flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium text-slate-500"><Menu className="h-5 w-5" />Thêm{catUnread.kehoach + catUnread.gopy > 0 && <span className="absolute right-[30%] top-1.5 h-2.5 w-2.5 rounded-full bg-doi-red" />}</button>
        </nav>
        {menu && (
          <div className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden" onClick={() => setMenu(false)}>
            <div className="absolute inset-y-0 right-0 flex w-72 flex-col overflow-y-auto bg-doi-navy p-3" onClick={e => e.stopPropagation()}>
              <div className="mb-2 flex justify-end"><button onClick={() => setMenu(false)} className="p-1 text-white"><X /></button></div>
              {NavList}
              <button onClick={async () => { await db.signOut(); setSession(null); }} className="mt-4 flex items-center gap-2 rounded-xl px-3 py-2 text-white/85 hover:bg-white/10"><LogOut className="h-5 w-5" />Đăng xuất</button>
            </div>
          </div>
        )}
      </div>
      {toastMsg && (
        <div className={`fixed bottom-20 left-1/2 z-[60] max-w-[92vw] -translate-x-1/2 rounded-xl px-4 py-2.5 text-sm font-medium text-white shadow-lg lg:bottom-6 ${toastMsg.kind === 'err' ? 'bg-doi-red' : 'bg-slate-800'}`}>{toastMsg.msg}</div>
      )}
    </div>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-3 rounded-xl border-b-4 border-doi-red bg-white/5 p-3 text-white">
      <Emblem size={44} />
      <div className="leading-tight">
        <div className="text-[11px] font-normal">{SCHOOL.schoolName}</div>
        <div className="text-[13px] font-bold">{SCHOOL.unionName}</div>
        <div className="mt-0.5 text-[11px] font-semibold text-doi-gold">{SCHOOL.appName}</div>
      </div>
    </div>
  );
}

export default function App() { return <AppProvider><Shell /></AppProvider>; }
