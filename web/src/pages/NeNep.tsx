import { useMemo, useState } from 'react';
import { ClipboardCheck, Camera, Minus, Plus, CheckCircle2, Clock, History, Trash2, Search, ImageIcon } from 'lucide-react';
import { useApp, useLoad } from '../lib/app';
import { submitViolations, isLocked, type NewViolation } from '../lib/service';
import { computeDeduction, fmt } from '../lib/scoring';
import { Btn, Card, Empty, Modal, PageHead, Seg, Spinner, StatusBadge, Badge } from '../components/ui';
import { todayVN, viDate, weekday, addDays, dayLabel } from '../lib/dates';
import type { Criterion, DisciplineRecord, Session, Student, ClassRow, Timetable } from '../types';

interface Inspection { id: string; class_id: string; inspect_date: string; session: Session; inspector_id: string; violation_count: number }

export default function NeNep() {
  const app = useApp();
  const { db, core, session, isAdmin } = app;
  const [date, setDate] = useState(todayVN());
  const [ses, setSes] = useState<Session>(() => (Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: 'numeric', hour12: false }).format(new Date())) >= 12 ? 'chieu' : 'sang'));
  const [tts] = useLoad(() => db.list<Timetable>('timetables'), []);
  const [open, setOpen] = useState<ClassRow | null>(null);
  const [hist, setHist] = useState<ClassRow | null>(null);
  const uidv = session!.profile.id;

  // Buổi học của từng lớp lấy từ thời khóa biểu (sáng: khối 7, 9; chiều: khối 6, 8). Lớp chưa có TKB hiện ở cả hai buổi.
  const studies = useMemo(() => {
    const m = new Map<string, Set<Session>>();
    (tts ?? []).filter(t => t.effective_from <= date && (!t.effective_to || t.effective_to >= date)).forEach(t => { if (!m.has(t.class_id)) m.set(t.class_id, new Set()); m.get(t.class_id)!.add(t.session); });
    return (cid: string) => !m.has(cid) || m.get(cid)!.has(ses);
  }, [tts, date, ses]);
  const classes = useMemo(() => {
    if (isAdmin) return core.classes.filter(c => c.active && studies(c.id));
    const wd = weekday(date);
    const mine = core.assignments.filter(a => a.user_id === uidv && a.assignment_type === 'codo' && a.valid_from <= date && (!a.valid_to || a.valid_to >= date) && (a.weekday === null || a.weekday === wd) && (a.session === null || a.session === ses));
    // Lịch trực ghi rõ buổi (từ Lịch trực Cờ đỏ) thì luôn hiện; phân công "cả hai buổi" thì theo buổi học của lớp
    const explicit = new Set(mine.filter(a => a.session === ses).map(a => a.class_id));
    const ids = new Set(mine.map(a => a.class_id));
    return core.classes.filter(c => ids.has(c.id) && (explicit.has(c.id) || studies(c.id)));
  }, [core, isAdmin, uidv, date, ses, studies]);

  const [state, reload] = useLoad(async () => {
    const [recs, insp] = await Promise.all([
      db.list<DisciplineRecord>('discipline_records', { eq: { occurrence_date: date, session: ses } }),
      db.list<Inspection>('inspections', { eq: { inspect_date: date, session: ses } }),
    ]);
    return { recs, insp };
  }, [date, ses]);

  const locked = isLocked(core.weeks, date);
  const done = (c: ClassRow) => state?.insp.some(i => i.class_id === c.id) || state?.recs.some(r => r.class_id === c.id && r.source === 'codo');
  const doneCount = classes.filter(done).length;

  return (
    <div>
      <PageHead title="Kiểm tra nề nếp" sub={isAdmin ? 'Tất cả các lớp' : 'Danh sách lớp được phân công trực'} icon={<ClipboardCheck className="h-5 w-5" />} />
      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="fld">Ngày trực<input type="date" value={date} max={todayVN()} onChange={e => setDate(e.target.value)} /></label>
          <Seg value={ses} onChange={setSes} options={[['sang', 'Buổi sáng'], ['chieu', 'Buổi chiều']]} />
          <div className="ml-auto text-right text-sm"><div className="font-semibold text-doi-navy">{dayLabel(date)}</div><div className="text-slate-500">Đã kiểm tra {doneCount}/{classes.length} lớp</div></div>
        </div>
        {locked && <p className="mt-3 rounded-lg bg-doi-sky px-3 py-2 text-sm text-doi-navy">Tuần này đã khóa – chỉ xem, không ghi thêm.</p>}
      </Card>

      {!state ? <Spinner /> : classes.length === 0 ? <Empty>Bạn chưa được phân công trực lớp nào trong ngày/buổi này. Liên hệ Tổng phụ trách Đội.</Empty> : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {classes.map(c => {
            const recs = state.recs.filter(r => r.class_id === c.id && r.status !== 'rejected');
            const ok = done(c);
            const ded = recs.reduce((a, r) => a + Number(r.total_deduction), 0);
            return (
              <div key={c.id} className={`rounded-2xl border bg-white p-3 shadow-sm ${ok ? 'border-emerald-200' : 'border-slate-200'}`}>
                <div className="flex items-start justify-between">
                  <span className="text-xl font-bold text-doi-navy">{c.class_name}</span>
                  {ok ? <Badge tone="green"><CheckCircle2 className="h-3.5 w-3.5" />Đã kiểm tra</Badge> : <Badge tone="gold"><Clock className="h-3.5 w-3.5" />Chờ kiểm tra</Badge>}
                </div>
                <p className="mt-1 text-sm text-slate-500">{recs.length ? `${recs.length} lỗi • trừ ${fmt(ded)}` : ok ? 'Không vi phạm' : '—'}</p>
                <div className="mt-3 flex gap-2">
                  <Btn kind={ok ? 'outline' : 'red'} className="flex-1 px-2" disabled={locked} onClick={() => setOpen(c)}>{ok ? 'Ghi thêm' : 'Kiểm tra'}</Btn>
                  <Btn kind="ghost" className="px-2" onClick={() => setHist(c)} aria-label="Lịch sử"><History className="h-4 w-4" /></Btn>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {open && <EntryModal cls={open} date={date} ses={ses} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} />}
      {hist && <HistoryModal cls={hist} onClose={() => { setHist(null); reload(); }} />}
      <p className="mt-4 text-xs text-slate-500">Mỗi ghi nhận được gửi ở trạng thái <b>Đã gửi</b>, GVCN nhận thông báo; chỉ khi Tổng phụ trách xác nhận mới được tính vào điểm chính thức. {app.db.mode === 'local' && 'Ảnh minh chứng ở chế độ dùng thử được nén và lưu trên máy.'}</p>
    </div>
  );
}

function EntryModal({ cls, date, ses, onClose, onSaved }: { cls: ClassRow; date: string; ses: Session; onClose: () => void; onSaved: () => void }) {
  const { db, core, session, isAdmin, toast } = useApp();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [val, setVal] = useState<Record<string, number>>({});
  const [stu, setStu] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [students] = useLoad(() => db.list<Student>('students', { eq: { class_id: cls.id, active: true }, order: ['full_name'] }), [cls.id]);

  const crit = core.criteria.filter(c => c.active && c.source === 'QC_NENEP' && !['multiplier', 'manual'].includes(c.calculation_type) && c.effective_from <= date && (!c.effective_to || c.effective_to >= date));
  const filtered = q ? crit.filter(c => (c.name + c.code).toLowerCase().includes(q.toLowerCase())) : crit;
  const selected = crit.filter(c => (qty[c.id] ?? 0) > 0);
  const items: (NewViolation & { calc: ReturnType<typeof computeDeduction> })[] = selected.map(c => ({
    class_id: cls.id, criterion: c, quantity: qty[c.id], chosen_value: val[c.id] ?? null, student_id: stu[c.id] || null,
    description: note || null, date, session: ses, source: isAdmin ? 'admin' : 'codo',
    calc: computeDeduction(c, qty[c.id], val[c.id] ?? null),
  }));
  const total = items.reduce((a, i) => a + (i.calc.total || 0), 0);
  const needPhoto = selected.some(c => c.requires_evidence) && photos.length === 0;

  const setQ1 = (c: Criterion, d: number) => setQty(s => ({ ...s, [c.id]: Math.max(0, (s[c.id] ?? 0) + d) }));

  const save = async () => {
    setBusy(true);
    try {
      if (items.length) {
        const bad = items.find(i => i.calc.error); if (bad) throw new Error(`${bad.criterion.name}: ${bad.calc.error}`);
        if (needPhoto) throw new Error('Có lỗi cần ảnh minh chứng. Chụp hoặc chọn ảnh trước khi gửi.');
        const saved = await submitViolations(db, session!.profile.id, core.weeks, items, core.classes, new Set(core.profiles.filter(p => p.status === 'active').map(p => p.id)));
        for (const f of photos) {
          const path = await db.uploadEvidence(f, f.name);
          await db.insert('evidence', saved.map(s => ({ record_type: 'discipline', record_id: s.id, file_path: path, uploaded_by: session!.profile.id })));
        }
      }
      await db.insert('inspections', { class_id: cls.id, inspect_date: date, session: ses, inspector_id: session!.profile.id, violation_count: items.length });
      toast(items.length ? `Đã gửi ${items.length} ghi nhận cho lớp ${cls.class_name}` : `Lớp ${cls.class_name}: không vi phạm`);
      onSaved();
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} wide title={`Lớp ${cls.class_name} • ${viDate(date)} • ${ses === 'sang' ? 'Sáng' : 'Chiều'}`}
      footer={<div className="flex w-full flex-wrap items-center gap-2">
        <div className="mr-auto text-sm">Tổng trừ: <b className="text-doi-red tabular-nums">{fmt(total)}</b> • {items.length} lỗi</div>
        <Btn kind="outline" onClick={onClose}>Hủy</Btn>
        <Btn kind={items.length ? 'red' : 'green'} busy={busy} onClick={save}>{items.length ? 'Gửi phiếu ghi nhận' : 'Lớp không vi phạm'}</Btn>
      </div>}>
      <div className="relative mb-3"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input className="w-full pl-9" placeholder="Tìm lỗi…" value={q} onChange={e => setQ(e.target.value)} /></div>
      <div className="space-y-4">
        {core.groups.map(g => {
          const list = filtered.filter(c => c.group_id === g.id); if (!list.length) return null;
          return (
            <div key={g.id}>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{g.name}</h4>
              <div className="divide-y rounded-xl border">
                {list.map(c => {
                  const n = qty[c.id] ?? 0; const it = items.find(i => i.criterion.id === c.id);
                  return (
                    <div key={c.id} className={`p-3 ${n ? 'bg-red-50/50' : ''}`}>
                      <div className="flex items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="text-[14.5px] font-medium">{c.name}</div>
                          <div className="text-xs text-slate-500">
                            {c.calculation_type === 'range' ? `Từ ${c.min_deduction} đến ${c.max_deduction} điểm` : c.calculation_type === 'stepped' ? `Nhắc 1/2/3 lần trừ 1/2/3 (tối đa ${c.max_per_session})` : `${fmt(c.deduction_rate)} điểm/${c.unit}`}
                            {c.requires_evidence && <span className="ml-1 text-doi-red">• cần ảnh</span>}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button className="grid h-9 w-9 place-items-center rounded-lg border bg-white disabled:opacity-30" disabled={!n} onClick={() => setQ1(c, -1)} aria-label="Giảm"><Minus className="h-4 w-4" /></button>
                          <span className="w-8 text-center text-lg font-bold tabular-nums">{n}</span>
                          <button className="grid h-9 w-9 place-items-center rounded-lg bg-doi-navy text-white" onClick={() => setQ1(c, 1)} aria-label="Tăng"><Plus className="h-4 w-4" /></button>
                        </div>
                      </div>
                      {n > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                          {c.calculation_type === 'range' && (
                            <div className="flex flex-wrap gap-1">{rangeSteps(c).map(v => (
                              <button key={v} onClick={() => setVal(s => ({ ...s, [c.id]: v }))} className={`rounded-lg border px-2.5 py-1 ${val[c.id] === v ? 'border-doi-red bg-doi-red text-white' : 'bg-white'}`}>{fmt(v)}</button>
                            ))}</div>
                          )}
                          {c.calculation_type === 'per_student' && n === 1 && students && (
                            <select value={stu[c.id] ?? ''} onChange={e => setStu(s => ({ ...s, [c.id]: e.target.value }))} className="py-1 text-sm">
                              <option value="">Chưa xác định học sinh</option>
                              {students.map(s => <option key={s.id} value={s.id}>{s.full_name}</option>)}
                            </select>
                          )}
                          <span className="ml-auto font-semibold text-doi-red">{it?.calc.error ?? `−${fmt(it?.calc.total)}`}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-4 space-y-3">
        <label className="fld">Ghi chú<textarea rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="Mô tả sự việc (không bắt buộc)" /></label>
        <div>
          <label className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium ${needPhoto ? 'border-doi-red text-doi-red' : 'text-doi-navy'}`}>
            <Camera className="h-4 w-4" />Chụp / chọn ảnh minh chứng
            <input type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={e => setPhotos(p => [...p, ...Array.from(e.target.files ?? [])].slice(0, 4))} />
          </label>
          {photos.length > 0 && <div className="mt-2 flex gap-2">{photos.map((f, i) => <img key={i} src={URL.createObjectURL(f)} className="h-16 w-16 rounded-lg object-cover" onClick={() => setPhotos(p => p.filter((_, j) => j !== i))} alt="minh chứng" />)}</div>}
        </div>
      </div>
    </Modal>
  );
}

function rangeSteps(c: Criterion) {
  const mn = Number(c.min_deduction ?? 0), mx = Number(c.max_deduction ?? 0);
  const step = mx - mn <= 1 ? 0.25 : 1; const out: number[] = [];
  for (let v = mn === 0 ? step : mn; v <= mx + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

export function EvidenceThumbs({ recordId }: { recordId: string }) {
  const { db } = useApp();
  const [urls] = useLoad(async () => {
    const ev = await db.list<{ file_path: string }>('evidence', { eq: { record_id: recordId } });
    return Promise.all(ev.map(e => db.evidenceUrl(e.file_path)));
  }, [recordId]);
  if (!urls?.length) return null;
  return <div className="mt-1 flex gap-1">{urls.map((u, i) => <a key={i} href={u} target="_blank" rel="noreferrer"><img src={u} className="h-12 w-12 rounded object-cover" alt="minh chứng" /></a>)}</div>;
}

function HistoryModal({ cls, onClose }: { cls: ClassRow; onClose: () => void }) {
  const { db, core, session, toast } = useApp();
  const from = addDays(todayVN(), -14);
  const [recs, reload] = useLoad(() => db.list<DisciplineRecord>('discipline_records', { eq: { class_id: cls.id }, gte: { occurrence_date: from }, order: ['occurrence_date', false] }), [cls.id]);
  const del = async (r: DisciplineRecord) => {
    if (r.status !== 'submitted' || r.recorded_by !== session!.profile.id) return toast('Chỉ được xóa ghi nhận do mình nhập và chưa được duyệt', 'err');
    if (!confirm('Xóa ghi nhận này?')) return;
    try { await db.remove('discipline_records', r.id); reload(); } catch (e) { toast((e as Error).message, 'err'); }
  };
  return (
    <Modal open onClose={onClose} wide title={`Lịch sử vi phạm lớp ${cls.class_name} (14 ngày)`}>
      {!recs ? <Spinner /> : recs.length === 0 ? <Empty>Không có ghi nhận.</Empty> : (
        <div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th>Ngày</th><th>Lỗi</th><th className="num">SL</th><th className="num">Trừ</th><th>Trạng thái</th><th /></tr></thead>
          <tbody>{recs.map(r => {
            const c = core.criteria.find(x => x.id === r.criterion_id);
            return (
              <tr key={r.id}>
                <td className="whitespace-nowrap">{viDate(r.occurrence_date)}<div className="text-xs text-slate-500">{r.session === 'sang' ? 'Sáng' : 'Chiều'}</div></td>
                <td>{c?.name}{r.description && <div className="text-xs text-slate-500">{r.description}</div>}<EvidenceThumbs recordId={r.id} /></td>
                <td className="num">{r.quantity}</td><td className="num">{fmt(r.total_deduction)}</td>
                <td><StatusBadge s={r.status} /></td>
                <td>{r.status === 'submitted' && r.recorded_by === session!.profile.id && <button onClick={() => del(r)} className="p-1 text-slate-400 hover:text-doi-red" aria-label="Xóa"><Trash2 className="h-4 w-4" /></button>}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
      <p className="mt-3 flex items-center gap-1 text-xs text-slate-500"><ImageIcon className="h-3.5 w-3.5" />Bấm vào ảnh để xem lớn.</p>
    </Modal>
  );
}
