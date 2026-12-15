import { Trophy, ClipboardCheck, BookOpenCheck, AlertTriangle, School, ShieldCheck, Star } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { useApp, useLoad } from '../lib/app';
import { computePeriodScores, fmt, sortByRank } from '../lib/scoring';
import { loadPeriod, ensureLessons } from '../lib/service';
import { Card, Stat, Btn, Spinner, Badge } from '../components/ui';
import { weekLabel } from '../components/WeekPicker';
import { dayLabel, todayVN } from '../lib/dates';
import { SCHOOL } from '../config';
import { ROLE_LABEL, type LessonRecord } from '../types';
import type { PageKey } from '../App';
import { bannerUrl, useUi, themeColors } from '../lib/theme';
import { lessonsOn, teacherTimetable, REMIND_AT } from '../lib/reminders';
import { CalendarClock } from 'lucide-react';

export default function Home({ go }: { go: (p: PageKey) => void }) {
  const { db, core, session, currentWeek, base, factor, has, myClassIds } = useApp();
  const today = todayVN();
  const ui = useUi(); const bg = bannerUrl(ui, true); const tc = themeColors();
  const [data] = useLoad(async () => {
    if (!currentWeek) return null;
    if (has('admin')) await ensureLessons(db, currentWeek.start_date, currentWeek.end_date).catch(() => 0);
    const p = await loadPeriod(db, currentWeek.start_date, currentWeek.end_date);
    const myLessons = has('gvbm') ? await db.list<LessonRecord>('lesson_records', { eq: { teacher_id: session!.profile.id, status: 'pending' }, lte: { lesson_date: today } }) : [];
    const todayLessons = has('gvbm') ? lessonsOn(await teacherTimetable(db, session!.profile.id), today, core.classes, core.subjects) : [];
    const todayRecs = has('gvbm') ? await db.list<LessonRecord>('lesson_records', { eq: { teacher_id: session!.profile.id, lesson_date: today } }) : [];
    return { ...p, myLessons, todayLessons, todayRecs };
  }, [currentWeek?.id]);

  if (!currentWeek) return <Card>Chưa có năm học/tuần học. Vào <b>Quản trị › Năm học & tuần</b> để tạo.</Card>;
  if (!data) return <Spinner />;

  const scores = sortByRank(computePeriodScores({ classes: core.classes, discipline: data.discipline, lessons: data.lessons, bonuses: data.bonuses, from: currentWeek.start_date, to: currentWeek.end_date, base, today }));
  const ranked = scores.filter(s => s.rank !== null);
  const allGraded = data.lessons.filter(l => l.status === 'graded');
  const schoolTdth = allGraded.length ? (allGraded.reduce((a, l) => a + Number(l.score), 0) / allGraded.length) * factor : null;
  const pending = data.discipline.filter(d => d.status === 'submitted').length;
  const disputed = data.discipline.filter(d => d.status === 'disputed').length;
  const missing = data.lessons.filter(l => l.status === 'pending' && l.lesson_date <= today).length;
  const mine = new Set(has('admin', 'ldt') ? [] : myClassIds('gvcn', 'bcs'));
  const byName = [...scores].sort((a, b) => a.class_name.localeCompare(b.class_name, 'vi', { numeric: true }));
  const hello = new Date().getHours() < 12 ? 'Chào buổi sáng' : 'Xin chào';

  return (
    <div className="space-y-4">
      <div className={`relative grid overflow-hidden rounded-2xl bg-doi-navy text-white ${bg ? 'sm:grid-cols-[minmax(0,1fr)_minmax(0,48%)]' : ''}`}>
        <div className="absolute inset-x-0 top-0 z-10 h-1.5 bg-doi-red" />
        <div className="relative p-5 sm:p-7">
          <p className="text-sm text-white/80">{dayLabel(today)} • {weekLabel(currentWeek)}</p>
          <h1 className="mt-1 text-2xl font-bold">{hello}, {session!.profile.full_name}</h1>
          <p className="text-sm text-white/80">{session!.roles.map(r => ROLE_LABEL[r]).join(' • ')}</p>
          {ui.showSlogan && <p className="mt-3 text-xs font-semibold uppercase tracking-widest text-doi-gold">{SCHOOL.slogan}</p>}
          <p className={`${ui.showSlogan ? 'mt-1' : 'mt-3'} text-xs text-white/80`}>{SCHOOL.responsible}</p>
        </div>
        {bg && (
          <div className="relative order-first min-h-[170px] sm:order-none sm:min-h-[190px]">
            <img src={bg} alt="Cổng Trường THCS 1 Đá Bạc" className="absolute inset-0 h-full w-full object-cover object-[50%_62%]" />
            <div className="absolute inset-y-0 left-0 hidden w-20 bg-gradient-to-r from-doi-navy to-transparent sm:block" />
          </div>
        )}
      </div>

      {has('gvbm') && (
        <Card title={<span className="flex items-center gap-2"><CalendarClock className="h-4 w-4 text-doi-red" />Lịch dạy hôm nay của bạn</span>} action={data.todayLessons.length > 0 && <Btn kind="ghost" onClick={() => go('tdth')}>Chấm sổ TDTH</Btn>}>
          {data.todayLessons.length === 0 ? <p className="text-sm text-slate-500">Hôm nay bạn không có tiết dạy theo thời khóa biểu.</p> : (
            <div className="grid gap-3 sm:grid-cols-2">{(['sang', 'chieu'] as const).filter(s => data.todayLessons.some(l => l.session === s)).map(s => (
              <div key={s} className="rounded-xl bg-doi-sky/60 p-3">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-doi-navy">{s === 'sang' ? 'Buổi sáng' : 'Buổi chiều'} <span className="font-normal normal-case text-slate-500">• nhắc lúc {REMIND_AT[s].label}</span></p>
                <ul className="space-y-1.5">{data.todayLessons.filter(l => l.session === s).map(l => {
                  const rec = data.todayRecs.find(r => r.session === s && r.period_number === l.period && core.classes.find(c => c.id === r.class_id)?.class_name === l.className);
                  return (<li key={`${s}${l.period}`} className="flex items-center gap-3 rounded-lg bg-white px-3 py-2 text-sm">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-doi-navy text-xs font-bold text-white">T{l.period}</span>
                    <span className="flex-1"><b>Lớp {l.className}</b> <span className="text-slate-500">– {l.subject}</span></span>
                    {rec?.status === 'graded' ? <Badge tone="green">Đã chấm {fmt(rec.score, rec.score % 1 ? 2 : 0)}</Badge> : rec ? <Badge tone="gold">Chưa chấm</Badge> : null}
                  </li>); })}</ul>
              </div>))}</div>
          )}
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Lớp tham gia" value={core.classes.filter(c => c.active).length} sub={`${ranked.length} lớp đã có điểm tuần`} icon={<School className="h-4 w-4" />} />
        <Stat label="TDTH toàn trường" value={fmt(schoolTdth)} sub={`${allGraded.length} tiết đã chấm`} tone="green" icon={<BookOpenCheck className="h-4 w-4" />} />
        <Stat label="Vi phạm chờ duyệt" value={pending} sub={disputed ? `${disputed} đang giải trình` : 'Không có giải trình'} tone="red" icon={<ShieldCheck className="h-4 w-4" />} />
        <Stat label="Tiết chưa chấm" value={missing} sub="Tính đến hôm nay" tone="gold" icon={<AlertTriangle className="h-4 w-4" />} />
      </div>

      <div className="flex flex-wrap gap-2">
        {has('codo', 'admin') && <Btn kind="red" onClick={() => go('nenep')}><ClipboardCheck className="h-4 w-4" />Kiểm tra nề nếp</Btn>}
        {has('gvbm') && <Btn onClick={() => go('tdth')}><BookOpenCheck className="h-4 w-4" />Chấm sổ TDTH{data.myLessons.length > 0 && <Badge tone="gold">{data.myLessons.length} tiết chờ</Badge>}</Btn>}
        {has('admin') && (pending + disputed) > 0 && <Btn kind="gold" onClick={() => go('duyet')}><ShieldCheck className="h-4 w-4" />Duyệt {pending + disputed} mục</Btn>}
        {has('gvcn', 'bcs') && <Btn kind="outline" onClick={() => go('lop')}><School className="h-4 w-4" />Lớp của tôi</Btn>}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-2" title={<span className="flex items-center gap-2"><Trophy className="h-4 w-4 text-doi-gold" />Dẫn đầu tuần (tạm tính)</span>} action={<Btn kind="ghost" onClick={() => go('xephang')}>Xem tất cả</Btn>}>
          {ranked.length === 0 ? <p className="text-sm text-slate-500">Chưa có dữ liệu.</p> : (
            <ol className="space-y-2">
              {ranked.slice(0, 5).map(s => (
                <li key={s.class_id} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${mine.has(s.class_id) ? 'bg-doi-sky' : 'bg-slate-50'}`}>
                  <span className={`grid h-8 w-8 place-items-center rounded-full text-sm font-bold ${s.rank === 1 ? 'bg-doi-gold text-slate-900' : 'bg-white text-doi-navy ring-1 ring-slate-200'}`}>{s.rank === 1 ? <Star className="h-4 w-4" /> : s.rank}</span>
                  <span className="flex-1 font-semibold">{s.class_name}</span>
                  <span className="text-right text-sm tabular-nums"><b>{fmt(s.total)}</b><span className="block text-xs text-slate-500">NN {fmt(s.nenep_score)} • TDTH {fmt(s.tdth_score)}</span></span>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-3 text-xs text-slate-500">Điểm tuần = {base} − điểm trừ đã xác nhận + TDTH × {factor}. Bản ghi chưa duyệt chưa được tính.</p>
        </Card>
        <Card className="lg:col-span-3" title="Điểm tuần các lớp">
          <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={byName} margin={{ left: -18, right: 6 }}>
                <XAxis dataKey="class_name" tick={{ fontSize: 10 }} interval={0} />
                <YAxis domain={[100, 200]} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => fmt(Number(v))} labelFormatter={l => `Lớp ${l}`} />
                <Bar dataKey="total" name="Điểm tuần" radius={[6, 6, 0, 0]}>
                  {byName.map(s => <Cell key={s.class_id} fill={s.rank === 1 ? tc.gold : mine.has(s.class_id) ? tc.red : tc.navy} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </div>
  );
}
