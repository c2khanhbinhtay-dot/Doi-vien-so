import { useState } from 'react';
import { Trophy, Star } from 'lucide-react';
import { useApp, useLoad } from '../lib/app';
import { computeMonthScores, computePeriodScores, fmt, sortByRank } from '../lib/scoring';
import { loadPeriod } from '../lib/service';
import { Card, ExportButtons, PageHead, Seg, Spinner, Badge } from '../components/ui';
import { WeekPicker, monthsOfYear, weekLabel } from '../components/WeekPicker';
import { weekRankingDoc, monthRankingDoc } from '../lib/reports';
import { todayVN } from '../lib/dates';
import type { Week } from '../types';

export default function Ranking() {
  const { core, currentWeek, db, base, factor, myClassIds } = useApp();
  const [mode, setMode] = useState<'week' | 'month'>('week');
  const [week, setWeek] = useState<Week | null>(currentWeek);
  const months = monthsOfYear(core.weeks.filter(w => w.start_date <= todayVN()));
  const [month, setMonth] = useState(months[months.length - 1]?.[0] ?? '');
  const [grade, setGrade] = useState<number | 0>(0);
  const { has } = useApp();
  const mine = new Set(has('admin', 'ldt') ? [] : myClassIds('gvcn', 'bcs'));

  const mWeeks = core.weeks.filter(w => w.start_date.slice(0, 7) === month);
  const from = mode === 'week' ? week?.start_date : mWeeks[0]?.start_date;
  const to = mode === 'week' ? week?.end_date : mWeeks[mWeeks.length - 1]?.end_date;
  const [data] = useLoad(async () => (from && to ? loadPeriod(db, from, to) : null), [from, to]);

  const classes = core.classes.filter(c => !grade || c.grade === grade);
  const wk = data && week && mode === 'week' ? sortByRank(computePeriodScores({ classes, ...data, from: week.start_date, to: week.end_date, base })) : [];
  const mo = data && mode === 'month' ? sortByRank(computeMonthScores({ classes, ...data, weeks: mWeeks, base })) : [];
  const label = months.find(m => m[0] === month)?.[1] ?? '';

  return (
    <div>
      <PageHead title="Bảng xếp hạng" sub="Đồng điểm xếp đồng hạng • Chỉ tính bản ghi đã xác nhận" icon={<Trophy className="h-5 w-5" />}
        action={data && <ExportButtons fileBase={mode === 'week' ? `Xep_hang_tuan_${week?.week_number}` : `Xep_hang_${label}`}
          build={() => mode === 'week' ? weekRankingDoc({ ...core, classes }, week!, wk, data.discipline.filter(d => classes.some(c => c.id === d.class_id)), data.lessons.filter(l => classes.some(c => c.id === l.class_id))) : monthRankingDoc({ ...core, classes }, label, mWeeks, data.discipline, data.lessons, base)} />} />
      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-3">
          <Seg value={mode} onChange={setMode} options={[['week', 'Theo tuần'], ['month', 'Theo tháng']]} />
          {mode === 'week' ? <WeekPicker value={week} onChange={setWeek} /> : <select value={month} onChange={e => setMonth(e.target.value)}>{months.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
          <select value={grade} onChange={e => setGrade(Number(e.target.value))}><option value={0}>Toàn trường</option>{[6, 7, 8, 9].map(g => <option key={g} value={g}>Khối {g}</option>)}</select>
          {mode === 'week' && week && !week.locked && <Badge tone="gold">Tạm tính – tuần chưa khóa</Badge>}
        </div>
      </Card>
      {!data ? <Spinner /> : (
        <Card>
          <div className="overflow-x-auto">
            {mode === 'week' ? (
              <table className="tbl">
                <thead><tr><th className="text-center">Hạng</th><th>Lớp</th><th className="num">Trừ NN</th><th className="num">Nề nếp</th><th className="num">Tiết chấm</th><th className="num">TB TDTH</th><th className="num">TDTH×{factor}</th><th className="num">Tổng</th><th className="num">Chưa chấm</th></tr></thead>
                <tbody>{wk.map(s => (
                  <tr key={s.class_id} className={mine.has(s.class_id) ? 'bg-doi-sky/60' : ''}>
                    <td className="text-center"><RankBadge r={s.rank} /></td>
                    <td className="font-semibold">{s.class_name}{s.pending_count + s.disputed_count > 0 && <span className="ml-1 text-xs font-normal text-amber-600">({s.pending_count + s.disputed_count} chờ)</span>}</td>
                    <td className="num text-doi-red">{fmt(s.discipline_total)}</td><td className="num">{fmt(s.nenep_score)}</td><td className="num">{s.lesson_count}</td>
                    <td className="num">{fmt(s.lesson_average)}</td><td className="num">{fmt(s.tdth_score)}</td><td className="num text-base font-bold text-doi-navy">{fmt(s.total)}</td><td className="num">{s.missing_count || ''}</td>
                  </tr>))}</tbody>
              </table>
            ) : (
              <table className="tbl">
                <thead><tr><th className="text-center">Hạng</th><th>Lớp</th>{mWeeks.map(w => <th key={w.id} className="num" title={weekLabel(w)}>Tuần {w.week_number}</th>)}<th className="num">TDTH tháng</th><th className="num">Điểm tháng</th></tr></thead>
                <tbody>{mo.map(s => (
                  <tr key={s.class_id} className={mine.has(s.class_id) ? 'bg-doi-sky/60' : ''}>
                    <td className="text-center"><RankBadge r={s.rank} /></td><td className="font-semibold">{s.class_name}</td>
                    {s.week_totals.map((t, i) => <td key={i} className="num">{fmt(t)}</td>)}
                    <td className="num">{fmt(s.tdth_month)}</td><td className="num text-base font-bold text-doi-navy">{fmt(s.total)}</td>
                  </tr>))}</tbody>
              </table>
            )}
          </div>
          <p className="mt-3 text-xs text-slate-500">{mode === 'week' ? `Điểm tuần = ${base} − điểm trừ nề nếp + TB điểm tiết đã chấm × ${factor}.` : 'Điểm tháng = trung bình cộng điểm các tuần (tuần tính vào tháng theo ngày thứ Hai đầu tuần). TDTH tháng tính trên tổng số tiết đã chấm cả tháng.'}</p>
        </Card>
      )}
    </div>
  );
}

function RankBadge({ r }: { r: number | null }) {
  if (r === null) return <span className="text-slate-400">—</span>;
  const cls = r === 1 ? 'bg-doi-gold text-slate-900' : r === 2 ? 'bg-slate-200 text-slate-800' : r === 3 ? 'bg-orange-200 text-orange-900' : 'bg-white text-slate-600 ring-1 ring-slate-200';
  return <span className={`inline-grid h-7 w-7 place-items-center rounded-full text-sm font-bold ${cls}`}>{r === 1 ? <Star className="h-3.5 w-3.5" /> : r}</span>;
}
