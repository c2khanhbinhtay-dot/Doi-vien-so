import { useEffect, useState } from 'react';
import { School, MessageCircleWarning, TrendingUp } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { useApp, useLoad } from '../lib/app';
import { computePeriodScores, fmt } from '../lib/scoring';
import { createAppeal, loadPeriod, isLocked } from '../lib/service';
import { Btn, Card, Empty, Modal, PageHead, Spinner, Stat, StatusBadge, Seg } from '../components/ui';
import { WeekPicker } from '../components/WeekPicker';
import { EvidenceThumbs } from './NeNep';
import { StudentsPanel, ClassTkbPanel } from '../components/ClassPanels';
import { viDate } from '../lib/dates';
import { LESSON_STATUS_LABEL, type Appeal, type DisciplineRecord, type LessonRecord, type Week } from '../types';

export default function MyClass() {
  const { core, myClassIds, currentWeek, db, base, has } = useApp();
  const ids = myClassIds('gvcn', 'bcs');
  const [classId, setClassId] = useState(ids[0] ?? '');
  const [week, setWeek] = useState<Week | null>(currentWeek);
  const [tab, setTab] = useState<'vp' | 'tiet' | 'gt' | 'hs' | 'tkb'>('vp');
  const [appeal, setAppeal] = useState<{ type: 'discipline' | 'lesson'; rec: DisciplineRecord | LessonRecord } | null>(null);
  useEffect(() => { if (!classId && ids[0]) setClassId(ids[0]); }, [ids, classId]);
  const canAppeal = has('gvcn', 'bcs', 'admin');
  const gvcnIds = myClassIds('gvcn');
  const isHomeroom = has('admin') || gvcnIds.includes(classId);

  const [data, reload] = useLoad(async () => {
    if (!week || !classId) return null;
    const p = await loadPeriod(db, week.start_date, week.end_date);
    const appeals = await db.list<Appeal>('appeals', { eq: { class_id: classId }, order: ['created_at', false] });
    const recent = core.weeks.filter(w => w.start_date <= week.start_date).slice(-8);
    const trendData = recent.length ? await loadPeriod(db, recent[0].start_date, recent[recent.length - 1].end_date, [classId]) : { discipline: [], lessons: [] };
    const cls = core.classes.filter(c => c.id === classId);
    const trend = recent.map(w => {
      const [s] = computePeriodScores({ classes: cls, ...trendData, from: w.start_date, to: w.end_date, base });
      return { name: `T${w.week_number}`, total: s?.total ?? null, nenep: s?.nenep_score ?? null, tdth: s?.tdth_score ?? null };
    });
    return { ...p, appeals, trend };
  }, [week?.id, classId]);

  if (!ids.length) return <Empty>Bạn chưa được phân công lớp nào.</Empty>;
  if (!week) return <Spinner />;
  const cls = core.classes.find(c => c.id === classId);
  const scores = data ? computePeriodScores({ classes: core.classes, discipline: data.discipline, lessons: data.lessons, bonuses: data.bonuses, from: week.start_date, to: week.end_date, base }) : [];
  const me = scores.find(s => s.class_id === classId);
  const disc = data?.discipline.filter(d => d.class_id === classId) ?? [];
  const lessons = data?.lessons.filter(l => l.class_id === classId) ?? [];
  const locked = isLocked(core.weeks, week.start_date);
  const crit = (id: string) => core.criteria.find(c => c.id === id);
  const subj = (id: string) => core.subjects.find(s => s.id === id)?.subject_name;
  const hasPendingAppeal = (rid: string) => data?.appeals.some(a => a.record_id === rid && a.status === 'pending');

  return (
    <div>
      <PageHead title={`Lớp ${cls?.class_name ?? ''}`} sub={`GVCN: ${core.profiles.find(p => p.id === cls?.homeroom_teacher_id && p.status === 'active')?.full_name ?? '—'}`} icon={<School className="h-5 w-5" />}
        action={<div className="flex flex-wrap gap-2">
          {ids.length > 1 && <select value={classId} onChange={e => setClassId(e.target.value)}>{ids.map(i => <option key={i} value={i}>{core.classes.find(c => c.id === i)?.class_name}</option>)}</select>}
          <WeekPicker value={week} onChange={setWeek} />
        </div>} />
      {!data ? <Spinner /> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Điểm tuần" value={fmt(me?.total)} sub={me?.rank ? `Hạng ${me.rank}/${scores.filter(s => s.rank).length}` : 'Chưa xếp hạng'} tone="gold" />
            <Stat label="Nề nếp" value={fmt(me?.nenep_score)} sub={`Trừ ${fmt(me?.discipline_total)} • ${me?.pending_count ?? 0} chờ duyệt`} tone="red" />
            <Stat label="Điểm TDTH" value={fmt(me?.tdth_score)} sub={`TB ${fmt(me?.lesson_average)} / ${me?.lesson_count ?? 0} tiết`} tone="green" />
            <Stat label="Tiết chưa chấm" value={me?.missing_count ?? 0} sub="Không tính vào mẫu số" />
          </div>
          <Card className="mt-4" title={<span className="flex items-center gap-2"><TrendingUp className="h-4 w-4" />Biểu đồ tiến bộ 8 tuần</span>}>
            <div className="h-56"><ResponsiveContainer>
              <LineChart data={data.trend} margin={{ left: -18, right: 8 }}>
                <CartesianGrid stroke="#eef2f7" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis domain={['auto', 'auto']} tick={{ fontSize: 11 }} />
                <Tooltip formatter={v => fmt(Number(v))} />
                <Line dataKey="total" name="Điểm tuần" stroke="#C92735" strokeWidth={2.5} dot />
                <Line dataKey="tdth" name="Điểm TDTH" stroke="#18845D" strokeWidth={1.5} dot={false} />
                <Line dataKey="nenep" name="Nề nếp" stroke="#173F70" strokeWidth={1.5} dot={false} />
              </LineChart>
            </ResponsiveContainer></div>
          </Card>
          <div className="mt-4"><Seg value={tab} onChange={setTab} options={[['vp', `Vi phạm (${disc.length})`], ['tiet', `Tiết học (${lessons.length})`], ['gt', `Giải trình (${data.appeals.length})`], ...(isHomeroom ? [['hs', 'Học sinh'], ['tkb', 'Thời khóa biểu']] as [typeof tab, string][] : [])]} /></div>
          {tab === 'hs' && isHomeroom && <StudentsPanel classId={classId} />}
          {tab === 'tkb' && isHomeroom && <ClassTkbPanel classId={classId} />}
          <Card className="mt-3">
            {tab === 'vp' && (disc.length === 0 ? <Empty>Tuần này lớp không có ghi nhận vi phạm.</Empty> : (
              <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Ngày</th><th>Lỗi</th><th className="num">SL</th><th className="num">Trừ</th><th>Trạng thái</th><th /></tr></thead>
                <tbody>{disc.map(d => (
                  <tr key={d.id}>
                    <td className="whitespace-nowrap">{viDate(d.occurrence_date).slice(0, 5)}</td>
                    <td>{crit(d.criterion_id)?.name}<div className="text-xs text-slate-500">{d.source === 'gvbm' ? 'GVBM ghi sổ TDTH' : 'Cờ đỏ'}{d.description ? ` • ${d.description}` : ''}</div><EvidenceThumbs recordId={d.id} /></td>
                    <td className="num">{d.quantity}</td><td className="num">{fmt(d.total_deduction)}</td><td><StatusBadge s={d.status} /></td>
                    <td>{canAppeal && !locked && ['submitted', 'approved'].includes(d.status) && d.total_deduction > 0 && !hasPendingAppeal(d.id) &&
                      <Btn kind="ghost" className="min-h-8 px-2 text-xs" onClick={() => setAppeal({ type: 'discipline', rec: d })}><MessageCircleWarning className="h-4 w-4" />Giải trình</Btn>}</td>
                  </tr>))}</tbody></table></div>))}
            {tab === 'tiet' && (lessons.length === 0 ? <Empty>Chưa có tiết học.</Empty> : (
              <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Ngày</th><th>Tiết</th><th>Môn</th><th className="num">Điểm</th><th>Nhận xét</th><th /></tr></thead>
                <tbody>{lessons.map(l => (
                  <tr key={l.id} className={l.status === 'pending' ? 'bg-amber-50/50' : ''}>
                    <td className="whitespace-nowrap">{viDate(l.lesson_date).slice(0, 5)}</td><td>{l.period_number}</td><td>{subj(l.subject_id)}</td>
                    <td className="num">{l.status === 'graded' ? fmt(l.score) : <StatusBadge s="pending" label={LESSON_STATUS_LABEL[l.status]} />}</td>
                    <td className="max-w-xs text-xs text-slate-600">{l.strengths && <div>+ {l.strengths}</div>}{l.weaknesses && <div>− {l.weaknesses}</div>}</td>
                    <td>{has('gvcn', 'admin') && !locked && l.status === 'graded' && !hasPendingAppeal(l.id) && <Btn kind="ghost" className="min-h-8 px-2 text-xs" onClick={() => setAppeal({ type: 'lesson', rec: l })}>Đề nghị chấm lại</Btn>}</td>
                  </tr>))}</tbody></table></div>))}
            {tab === 'gt' && (data.appeals.length === 0 ? <Empty>Chưa có giải trình.</Empty> : (
              <ul className="divide-y">{data.appeals.map(a => (
                <li key={a.id} className="py-3 text-sm">
                  <div className="flex items-center justify-between gap-2"><b>{a.record_type === 'lesson' ? `Đề nghị chấm lại (đề xuất ${fmt(a.proposed_score)})` : 'Giải trình vi phạm'}</b><StatusBadge s={a.status} label={{ pending: 'Chờ xử lý', accepted: 'Chấp nhận', rejected: 'Không chấp nhận' }[a.status]} /></div>
                  <p className="text-slate-600">{a.reason}</p>{a.resolution && <p className="mt-1 rounded-lg bg-slate-50 px-2 py-1 text-slate-600">Kết quả: {a.resolution}</p>}
                  <p className="text-xs text-slate-400">{viDate(a.created_at)}</p>
                </li>))}</ul>))}
          </Card>
        </>
      )}
      {appeal && <AppealModal {...appeal} classId={classId} onClose={() => setAppeal(null)} onSaved={() => { setAppeal(null); reload(); }} />}
    </div>
  );
}

function AppealModal({ type, rec, classId, onClose, onSaved }: { type: 'discipline' | 'lesson'; rec: DisciplineRecord | LessonRecord; classId: string; onClose: () => void; onSaved: () => void }) {
  const { db, core, session, toast } = useApp();
  const [reason, setReason] = useState(''); const [score, setScore] = useState(''); const [busy, setBusy] = useState(false);
  const date = type === 'lesson' ? (rec as LessonRecord).lesson_date : (rec as DisciplineRecord).occurrence_date;
  const submit = async () => {
    const s = Number(score.replace(',', '.'));
    if (type === 'lesson' && (score === '' || Number.isNaN(s) || s < 0 || s > 10)) return toast('Nhập điểm đề xuất từ 0 đến 10', 'err');
    setBusy(true);
    try {
      await createAppeal(db, { record_type: type, record_id: rec.id, class_id: classId, submitted_by: session!.profile.id, reason, proposed_score: type === 'lesson' ? s : null }, core.weeks, date);
      toast('Đã gửi, chờ Liên đội xử lý'); onSaved();
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={type === 'lesson' ? 'Đề nghị chấm lại tiết học' : 'Gửi giải trình vi phạm'} footer={<><Btn kind="outline" onClick={onClose}>Hủy</Btn><Btn busy={busy} onClick={submit}>Gửi</Btn></>}>
      <div className="space-y-3 text-sm">
        {type === 'lesson' ? <>
          <p>Điểm hiện tại: <b>{fmt((rec as LessonRecord).score)}</b>. Theo quy định, GVCN được chấm lại nhưng phải kèm văn bản giải trình, công khai trên nhóm GV trước khi Liên đội quyết định điểm sửa.</p>
          <label className="fld">Điểm đề xuất<input inputMode="decimal" value={score} onChange={e => setScore(e.target.value)} /></label>
        </> : <p>Lỗi: <b>{core.criteria.find(c => c.id === (rec as DisciplineRecord).criterion_id)?.name}</b> – trừ {fmt((rec as DisciplineRecord).total_deduction)}. Trong thời gian giải trình, bản ghi không được tính vào điểm chính thức.</p>}
        <label className="fld">Nội dung giải trình<textarea rows={4} value={reason} onChange={e => setReason(e.target.value)} placeholder="Nêu rõ lý do, minh chứng…" /></label>
      </div>
    </Modal>
  );
}
