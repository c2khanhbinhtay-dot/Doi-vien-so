import { useMemo, useState } from 'react';
import { BookOpenCheck, AlertTriangle, Minus, Plus, ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp, useLoad } from '../lib/app';
import { ensureLessons, gradeLesson, isLocked, submitViolations } from '../lib/service';
import { fmt } from '../lib/scoring';
import { Btn, Card, Empty, Modal, PageHead, Spinner, StatusBadge, Badge } from '../components/ui';
import { addDays, dayLabel, mondayOf, todayVN, viDate } from '../lib/dates';
import { LESSON_STATUS_LABEL, type LessonRecord, type LessonStatus, type DisciplineRecord } from '../types';

const GVBM_CODES = ['YT-03', 'YT-04', 'YT-05', 'YT-06', 'YT-14', 'CC-04', 'PH-01', 'PH-02', 'PH-03', 'PH-04'];

export default function Tdth() {
  const { db, core, session, isAdmin, className } = useApp();
  const [date, setDate] = useState(todayVN());
  const [classId, setClassId] = useState<string>('');
  const [open, setOpen] = useState<LessonRecord | null>(null);
  const me = session!.profile.id;
  const today = todayVN();

  const [data, reload] = useLoad(async () => {
    const mon = mondayOf(date);
    const filter = isAdmin ? (classId ? { classIds: [classId] } : {}) : { teacherId: me };
    await ensureLessons(db, mon, addDays(mon, 5), filter);
    const q = isAdmin ? (classId ? { eq: { class_id: classId } } : {}) : { eq: { teacher_id: me } };
    const [day, overdue] = await Promise.all([
      db.list<LessonRecord>('lesson_records', { ...q, eq: { ...(q.eq ?? {}), lesson_date: date } }),
      isAdmin ? Promise.resolve([] as LessonRecord[]) : db.list<LessonRecord>('lesson_records', { eq: { teacher_id: me, status: 'pending' }, gte: { lesson_date: addDays(today, -21) }, lte: { lesson_date: addDays(today, -1) }, order: ['lesson_date'] }),
    ]);
    day.sort((a, b) => a.session.localeCompare(b.session) * -1 || a.period_number - b.period_number || className(a.class_id).localeCompare(className(b.class_id), 'vi', { numeric: true }));
    return { day, overdue };
  }, [date, classId]);

  const subj = (id: string) => core.subjects.find(s => s.id === id)?.subject_name ?? '';
  const pendingToday = data?.day.filter(l => l.status === 'pending').length ?? 0;

  return (
    <div>
      <PageHead title="Sổ theo dõi tiết học" sub="Chấm điểm 0–10, ghi ưu – khuyết điểm từng tiết" icon={<BookOpenCheck className="h-5 w-5" />} />
      {data && data.overdue.length > 0 && (
        <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <p className="flex items-center gap-2 font-semibold text-amber-800"><AlertTriangle className="h-4 w-4" />Còn {data.overdue.length} tiết chưa chấm những ngày trước</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {data.overdue.slice(0, 12).map(l => <button key={l.id} onClick={() => setOpen(l)} className="rounded-lg bg-white px-2.5 py-1 text-sm ring-1 ring-amber-200 hover:bg-amber-100">{viDate(l.lesson_date).slice(0, 5)} • T{l.period_number} • {className(l.class_id)}</button>)}
          </div>
        </div>
      )}
      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex items-end gap-1">
            <Btn kind="outline" className="px-2" onClick={() => setDate(addDays(date, -1))} aria-label="Ngày trước"><ChevronLeft className="h-4 w-4" /></Btn>
            <label className="fld">Ngày dạy<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
            <Btn kind="outline" className="px-2" onClick={() => setDate(addDays(date, 1))} aria-label="Ngày sau"><ChevronRight className="h-4 w-4" /></Btn>
          </div>
          {isAdmin && (
            <label className="fld">Lớp<select value={classId} onChange={e => setClassId(e.target.value)}><option value="">Tất cả các lớp</option>{core.classes.map(c => <option key={c.id} value={c.id}>{c.class_name}</option>)}</select></label>
          )}
          <div className="ml-auto text-right text-sm"><div className="font-semibold text-doi-navy">{dayLabel(date)}</div><div className="text-slate-500">{data ? `${data.day.length} tiết • ${pendingToday} chưa chấm` : ''}</div></div>
        </div>
      </Card>

      {!data ? <Spinner /> : data.day.length === 0 ? <Empty>Không có tiết dạy theo thời khóa biểu trong ngày này.</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.day.map(l => (
            <button key={l.id} onClick={() => setOpen(l)} className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-doi-navy">
              <div className="flex items-start justify-between gap-2">
                <div><div className="text-xs font-semibold uppercase text-slate-500">{l.session === 'sang' ? 'Sáng' : 'Chiều'} • Tiết {l.period_number}</div>
                  <div className="text-lg font-bold text-doi-navy">{className(l.class_id)} <span className="text-sm font-medium text-slate-600">• {subj(l.subject_id)}</span></div></div>
                {l.status === 'graded' ? <span className="grid h-11 w-11 place-items-center rounded-xl bg-doi-sky text-lg font-bold text-doi-navy">{fmt(l.score, l.score % 1 ? 2 : 0)}</span> : <StatusBadge s={l.status === 'pending' ? 'pending' : 'draft'} label={LESSON_STATUS_LABEL[l.status]} />}
              </div>
              {(l.strengths || l.weaknesses) && <p className="mt-2 line-clamp-2 text-sm text-slate-500">{l.strengths ? `+ ${l.strengths} ` : ''}{l.weaknesses ? `− ${l.weaknesses}` : ''}</p>}
              {isAdmin && <p className="mt-1 text-xs text-slate-400">GV: {core.profiles.find(p => p.id === l.teacher_id)?.full_name}</p>}
            </button>
          ))}
        </div>
      )}
      {open && <GradeModal lesson={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} />}
      <p className="mt-4 text-xs text-slate-500">Tiết chưa chấm có trạng thái riêng (lưu điểm 0 nhưng <b>không</b> tính vào mẫu số). Tiết chấm 0 điểm vẫn được tính. Tiết hủy/không tổ chức không tính.</p>
    </div>
  );
}

function GradeModal({ lesson, onClose, onSaved }: { lesson: LessonRecord; onClose: () => void; onSaved: () => void }) {
  const { db, core, session, toast, className, isAdmin } = useApp();
  const [status, setStatus] = useState<LessonStatus>(lesson.status === 'pending' ? 'graded' : lesson.status);
  const [score, setScore] = useState<string>(lesson.status === 'graded' ? String(lesson.score) : '');
  const [f, setF] = useState({ strengths: lesson.strengths ?? '', weaknesses: lesson.weaknesses ?? '', recommendation: lesson.recommendation ?? '' });
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const locked = isLocked(core.weeks, lesson.lesson_date);
  const canEdit = !locked && (isAdmin || lesson.teacher_id === session!.profile.id);
  const crit = useMemo(() => core.criteria.filter(c => c.active && (c.gvbm_can_record ?? GVBM_CODES.includes(c.code))), [core.criteria]);
  const tt = core.criteria.filter(c => c.source === 'TDTH_TRU_TIET' && c.active);
  const step = Number(core.configs.filter(c => c.config_key === 'tdth_buoc_diem').sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0]?.config_value.value ?? 1) || 1;
  const [prev] = useLoad(() => db.list<DisciplineRecord>('discipline_records', { eq: { lesson_record_id: lesson.id } }), [lesson.id]);

  const save = async () => {
    const s = Number(String(score).replace(',', '.'));
    if (status === 'graded' && (score === '' || Number.isNaN(s) || s < 0 || s > 10)) return toast('Nhập điểm từ 0 đến 10', 'err');
    setBusy(true);
    try {
      await gradeLesson(db, core.weeks, lesson, { status, score: s, ...f });
      const items = crit.filter(c => (qty[c.id] ?? 0) > 0).map(c => ({
        class_id: lesson.class_id, criterion: c, quantity: qty[c.id], date: lesson.lesson_date, session: lesson.session,
        source: 'gvbm' as const, lesson_record_id: lesson.id, description: `Ghi sổ TDTH tiết ${lesson.period_number}`,
      }));
      if (items.length) await submitViolations(db, session!.profile.id, core.weeks, items, core.classes, new Set(core.profiles.filter(p => p.status === 'active').map(p => p.id)));
      toast('Đã lưu sổ TDTH'); onSaved();
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title={`${className(lesson.class_id)} • Tiết ${lesson.period_number} • ${viDate(lesson.lesson_date)}`}
      footer={canEdit ? <><Btn kind="outline" onClick={onClose}>Hủy</Btn><Btn busy={busy} onClick={save}>Gửi kết quả</Btn></> : <Btn kind="outline" onClick={onClose}>Đóng</Btn>}>
      {locked && <p className="mb-3 rounded-lg bg-doi-sky px-3 py-2 text-sm text-doi-navy">Tuần đã khóa – không sửa trực tiếp được. GVCN có thể gửi giải trình trước khi khóa.</p>}
      <fieldset disabled={!canEdit} className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {(['graded', 'cancelled', 'not_held'] as LessonStatus[]).map(s => (
            <button key={s} onClick={() => setStatus(s)} className={`rounded-lg border px-3 py-1.5 text-sm ${status === s ? 'border-doi-navy bg-doi-navy text-white' : 'bg-white'}`}>{s === 'graded' ? 'Chấm điểm' : LESSON_STATUS_LABEL[s]}</button>
          ))}
        </div>
        {status === 'graded' && (
          <div>
            <p className="mb-2 text-sm font-medium text-slate-600">Điểm tiết học (thang 10)</p>
            <div className={`grid gap-2 ${step < 1 ? 'grid-cols-7 sm:grid-cols-11' : 'grid-cols-6 sm:grid-cols-11'}`}>
              {scoreSteps(step).map(v => (
                <button key={v} onClick={() => setScore(String(v))} className={`h-11 rounded-xl border text-lg font-bold ${Number(score) === v && score !== '' ? 'border-doi-red bg-doi-red text-white' : 'bg-white text-doi-navy'}`}>{fmt(v, v % 1 ? (v * 4) % 2 ? 2 : 1 : 0)}</button>
              ))}
            </div>
            <div className="mt-2 flex items-center gap-2 text-sm">
              <span className="text-slate-500">Điểm lẻ:</span>
              <input inputMode="decimal" className="w-24" value={score} onChange={e => setScore(e.target.value)} placeholder="vd 8,75" />
              {tt.map(c => (
                <button key={c.id} onClick={() => { const cur = Number(String(score || '10').replace(',', '.')); setScore(String(Math.max(0, cur - Number(c.max_deduction)))); setF(x => ({ ...x, weaknesses: (x.weaknesses ? x.weaknesses + '; ' : '') + c.name })); }}
                  className="rounded-lg border bg-white px-2 py-1 text-xs" title={c.note ?? ''}>−{fmt(c.max_deduction)} {c.code}</button>
              ))}
            </div>
          </div>
        )}
        <label className="fld">Ưu điểm<textarea rows={2} value={f.strengths} onChange={e => setF({ ...f, strengths: e.target.value })} /></label>
        <label className="fld">Khuyết điểm<textarea rows={2} value={f.weaknesses} onChange={e => setF({ ...f, weaknesses: e.target.value })} /></label>
        <label className="fld">Đề nghị / phối hợp GVCN<textarea rows={2} value={f.recommendation} onChange={e => setF({ ...f, recommendation: e.target.value })} /></label>
        <div>
          <p className="mb-1 text-sm font-medium text-slate-600">Ghi lỗi học sinh vào sổ TDTH <span className="font-normal text-slate-400">(không trừ điểm tiết – Liên đội xét trừ thi đua riêng)</span></p>
          <div className="divide-y rounded-xl border">
            {crit.map(c => (
              <div key={c.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                <span className="flex-1">{c.name} {c.source === 'TDTH_PHOI_HOP' ? <Badge>phối hợp</Badge> : <Badge tone="red">−{fmt(c.deduction_rate)}/{c.unit}</Badge>}</span>
                <button className="grid h-8 w-8 place-items-center rounded-lg border" onClick={() => setQty(s => ({ ...s, [c.id]: Math.max(0, (s[c.id] ?? 0) - 1) }))}><Minus className="h-3.5 w-3.5" /></button>
                <span className="w-6 text-center font-bold">{qty[c.id] ?? 0}</span>
                <button className="grid h-8 w-8 place-items-center rounded-lg bg-doi-navy text-white" onClick={() => setQty(s => ({ ...s, [c.id]: (s[c.id] ?? 0) + 1 }))}><Plus className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </div>
          {prev && prev.length > 0 && <p className="mt-2 text-xs text-slate-500">Đã ghi trước đó: {prev.map(p => `${core.criteria.find(c => c.id === p.criterion_id)?.code} ×${p.quantity}`).join(', ')}</p>}
        </div>
      </fieldset>
    </Modal>
  );
}

function scoreSteps(step: number) { const out: number[] = []; for (let v = 10; v >= -1e-9; v -= step) out.push(Math.round(v * 100) / 100); return step < 1 ? out.filter(v => v >= 5 || v % 1 === 0) : out; }
