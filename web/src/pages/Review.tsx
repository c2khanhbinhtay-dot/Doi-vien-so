import { useState } from 'react';
import { ShieldCheck, Check, X, Lock, Unlock } from 'lucide-react';
import { useApp, useLoad } from '../lib/app';
import { fmt, computeDeduction } from '../lib/scoring';
import { isLocked, lockWeek, resolveAppeal, setRecordStatus, unlockWeek, submitViolations } from '../lib/service';
import { Btn, Card, Empty, PageHead, Seg, Spinner, StatusBadge, Badge } from '../components/ui';
import { EvidenceThumbs } from './NeNep';
import { weekLabel } from '../components/WeekPicker';
import { todayVN, viDate, viDateTime, addDays } from '../lib/dates';
import type { Appeal, DisciplineRecord, LessonRecord, BonusPoint, Week } from '../types';
import { WeekPicker } from '../components/WeekPicker';

export default function Review() {
  const [tab, setTab] = useState<'duyet' | 'gt' | 'cong' | 'khoa' | 'dacbiet'>('duyet');
  return (
    <div>
      <PageHead title="Duyệt điểm & giải trình" sub="Chỉ bản ghi đã xác nhận mới được tính vào điểm chính thức" icon={<ShieldCheck className="h-5 w-5" />} />
      <Seg value={tab} onChange={setTab} options={[['duyet', 'Chờ duyệt'], ['gt', 'Giải trình'], ['cong', 'Điểm đặc thù / cộng'], ['khoa', 'Khóa tuần'], ['dacbiet', 'Ghi gian lận']]} />
      <div className="mt-4">{tab === 'duyet' ? <Pending /> : tab === 'gt' ? <Appeals /> : tab === 'cong' ? <Bonus /> : tab === 'khoa' ? <Locking /> : <Fraud />}</div>
    </div>
  );
}

function Pending() {
  const { db, core, session, toast, className, userName } = useApp();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [recs, reload] = useLoad(() => db.list<DisciplineRecord>('discipline_records', { in: { status: ['submitted', 'under_review'] }, order: ['occurrence_date', false] }), []);
  const crit = (id: string) => core.criteria.find(c => c.id === id);
  const act = async (status: 'approved' | 'rejected') => {
    const list = (recs ?? []).filter(r => sel.has(r.id)); if (!list.length) return;
    if (status === 'rejected' && !confirm(`Không chấp nhận ${list.length} ghi nhận? Các ghi nhận này sẽ không bị trừ điểm.`)) return;
    setBusy(true);
    try { await setRecordStatus(db, core.weeks, list, status, session!.profile.id); toast(`Đã ${status === 'approved' ? 'xác nhận' : 'bác'} ${list.length} ghi nhận`); setSel(new Set()); reload(); }
    catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  if (!recs) return <Spinner />;
  const visible = recs.filter(r => !isLocked(core.weeks, r.occurrence_date));
  if (!visible.length) return <Empty>Không có ghi nhận nào chờ duyệt.</Empty>;
  const allSel = visible.every(r => sel.has(r.id));
  return (
    <Card title={`${visible.length} ghi nhận chờ duyệt`} action={<div className="flex gap-2">
      <Btn kind="outline" busy={busy} disabled={!sel.size} onClick={() => act('rejected')}><X className="h-4 w-4" />Không chấp nhận</Btn>
      <Btn kind="green" busy={busy} disabled={!sel.size} onClick={() => act('approved')}><Check className="h-4 w-4" />Xác nhận ({sel.size})</Btn></div>}>
      <div className="overflow-x-auto"><table className="tbl">
        <thead><tr><th><input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(visible.map(r => r.id)))} /></th><th>Ngày</th><th>Lớp</th><th>Lỗi</th><th className="num">SL</th><th className="num">Trừ</th><th>Người ghi</th></tr></thead>
        <tbody>{visible.map(r => (
          <tr key={r.id} onClick={() => setSel(s => { const n = new Set(s); n.has(r.id) ? n.delete(r.id) : n.add(r.id); return n; })} className="cursor-pointer">
            <td><input type="checkbox" checked={sel.has(r.id)} readOnly /></td>
            <td className="whitespace-nowrap">{viDate(r.occurrence_date).slice(0, 5)} <span className="text-xs text-slate-500">{r.session === 'sang' ? 'S' : 'C'}</span></td>
            <td className="font-semibold">{className(r.class_id)}</td>
            <td>{crit(r.criterion_id)?.name}{r.description && <div className="text-xs text-slate-500">{r.description}</div>}<EvidenceThumbs recordId={r.id} /></td>
            <td className="num">{r.quantity}</td><td className="num font-semibold text-doi-red">{fmt(r.total_deduction)}</td>
            <td className="text-xs">{userName(r.recorded_by)}<div className="text-slate-400">{r.source === 'gvbm' ? 'GVBM' : r.source === 'codo' ? 'Cờ đỏ' : 'Admin'}</div></td>
          </tr>))}</tbody>
      </table></div>
    </Card>
  );
}

function Appeals() {
  const { db, core, session, toast, className, userName } = useApp();
  const [items, reload] = useLoad(async () => {
    const aps = await db.list<Appeal>('appeals', { eq: { status: 'pending' }, order: ['created_at'] });
    const dIds = aps.filter(a => a.record_type === 'discipline').map(a => a.record_id);
    const lIds = aps.filter(a => a.record_type === 'lesson').map(a => a.record_id);
    const [d, l] = await Promise.all([
      dIds.length ? db.list<DisciplineRecord>('discipline_records', { in: { id: dIds } }) : [],
      lIds.length ? db.list<LessonRecord>('lesson_records', { in: { id: lIds } }) : [],
    ]);
    return aps.map(a => ({ a, d: d.find(x => x.id === a.record_id), l: l.find(x => x.id === a.record_id) }));
  }, []);
  const [res, setRes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const decide = async (a: Appeal, accept: boolean) => {
    const text = (res[a.id] ?? '').trim();
    if (text.length < 5) return toast('Nhập nội dung trả lời (kết quả xử lý)', 'err');
    setBusy(a.id);
    try { await resolveAppeal(db, a, accept, text, session!.profile.id, core.weeks); toast('Đã xử lý giải trình'); reload(); }
    catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(null); }
  };
  if (!items) return <Spinner />;
  if (!items.length) return <Empty>Không có giải trình chờ xử lý.</Empty>;
  return (
    <div className="space-y-3">{items.map(({ a, d, l }) => (
      <Card key={a.id}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="font-semibold text-doi-navy">Lớp {className(a.class_id)} • {a.record_type === 'lesson' ? 'Đề nghị chấm lại tiết học' : 'Giải trình vi phạm'}</div>
            <div className="text-xs text-slate-500">Gửi bởi {userName(a.submitted_by)} lúc {viDateTime(a.created_at)}</div>
          </div>
          {d && <Badge tone="red">{core.criteria.find(c => c.id === d.criterion_id)?.name} • −{fmt(d.total_deduction)} • {viDate(d.occurrence_date)}</Badge>}
          {l && <Badge tone="navy">Tiết {l.period_number} {viDate(l.lesson_date)} • {fmt(l.score)} → đề xuất {fmt(a.proposed_score)}</Badge>}
        </div>
        <p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm">{a.reason}</p>
        {d && <EvidenceThumbs recordId={d.id} />}
        <textarea className="mt-3 w-full" rows={2} placeholder="Kết quả xử lý / trả lời…" value={res[a.id] ?? ''} onChange={e => setRes({ ...res, [a.id]: e.target.value })} />
        <div className="mt-2 flex justify-end gap-2">
          <Btn kind="outline" busy={busy === a.id} onClick={() => decide(a, false)}>Không chấp nhận{a.record_type === 'discipline' ? ' (giữ điểm trừ)' : ''}</Btn>
          <Btn kind="green" busy={busy === a.id} onClick={() => decide(a, true)}>Chấp nhận{a.record_type === 'discipline' ? ' (hủy điểm trừ)' : ' (sửa điểm)'}</Btn>
        </div>
      </Card>))}</div>
  );
}

function Locking() {
  const { db, core, base, toast, reloadCore } = useApp();
  const today = todayVN();
  const weeks = core.weeks.filter(w => w.start_date <= today).slice(-8).reverse();
  const [counts, reload] = useLoad(async () => {
    const from = weeks.length ? weeks[weeks.length - 1].start_date : today;
    const d = await db.list<DisciplineRecord>('discipline_records', { gte: { occurrence_date: from }, in: { status: ['submitted', 'under_review', 'disputed'] } });
    return Object.fromEntries(weeks.map(w => [w.id, d.filter(x => x.occurrence_date >= w.start_date && x.occurrence_date <= w.end_date).length]));
  }, [core.weeks.length]);
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>, id: string, msg: string) => {
    setBusy(id); try { await fn(); await reloadCore(); reload(); toast(msg); } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(null); }
  };
  if (!counts) return <Spinner />;
  return (
    <Card title="Khóa dữ liệu theo tuần">
      <p className="mb-3 text-sm text-slate-500">Khóa tuần sẽ chốt bảng điểm và xếp hạng, không cho sửa trực tiếp dữ liệu. Cần xử lý hết bản ghi chờ duyệt và giải trình trước khi khóa.</p>
      <ul className="divide-y">{weeks.map(w => (
        <li key={w.id} className="flex flex-wrap items-center gap-3 py-3">
          <div className="flex-1"><div className="font-medium">{weekLabel(w)}</div><div className="text-xs text-slate-500">{counts[w.id] ? `${counts[w.id]} bản ghi chưa xử lý` : 'Đã xử lý hết'}</div></div>
          {w.locked ? <><StatusBadge s="locked" /><Btn kind="outline" busy={busy === w.id} onClick={() => confirm('Mở khóa tuần? Mọi thao tác sẽ được ghi nhật ký.') && run(() => unlockWeek(db, w), w.id, 'Đã mở khóa')}><Unlock className="h-4 w-4" />Mở khóa</Btn></>
            : <Btn busy={busy === w.id} disabled={w.end_date >= today && !confirm} onClick={() => confirm(`Khóa ${weekLabel(w)}?`) && run(() => lockWeek(db, w, core.classes, base), w.id, 'Đã khóa tuần và chốt điểm')}><Lock className="h-4 w-4" />Khóa tuần</Btn>}
        </li>))}</ul>
    </Card>
  );
}

function Fraud() {
  const { db, core, session, toast, className } = useApp();
  const [classId, setClassId] = useState(core.classes[0]?.id ?? '');
  const [baseId, setBaseId] = useState(''); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const [recs] = useLoad(() => db.list<DisciplineRecord>('discipline_records', { eq: { class_id: classId }, gte: { occurrence_date: addDays(todayVN(), -30) }, in: { status: ['approved', 'submitted'] }, order: ['occurrence_date', false] }), [classId]);
  const fraud = core.criteria.find(c => c.calculation_type === 'multiplier');
  const base = recs?.find(r => r.id === baseId);
  const calc = fraud && base ? computeDeduction(fraud, 1, null, base.total_deduction) : null;
  const save = async () => {
    if (!fraud || !base) return;
    setBusy(true);
    try {
      await submitViolations(db, session!.profile.id, core.weeks, [{ class_id: classId, criterion: fraud, quantity: 1, base_deduction: base.total_deduction, base_record_id: base.id, description: note || `Gian lận liên quan lỗi ngày ${viDate(base.occurrence_date)}`, date: todayVN(), session: 'sang', source: 'admin' }], core.classes, new Set(core.profiles.filter(p => p.status === 'active').map(p => p.id)));
      toast('Đã ghi nhận gian lận (chờ xác nhận ở tab Chờ duyệt)'); setBaseId(''); setNote('');
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  return (
    <Card title="Ghi nhận gian lận trong thi đua (mục V.21)">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="fld">Lớp<select value={classId} onChange={e => { setClassId(e.target.value); setBaseId(''); }}>{core.classes.map(c => <option key={c.id} value={c.id}>{c.class_name}</option>)}</select></label>
        <label className="fld">Lỗi gốc bị gian lận (30 ngày)<select value={baseId} onChange={e => setBaseId(e.target.value)}><option value="">— Chọn —</option>
          {recs?.map(r => <option key={r.id} value={r.id}>{viDate(r.occurrence_date)} • {core.criteria.find(c => c.id === r.criterion_id)?.name} • −{fmt(r.total_deduction)}</option>)}</select></label>
      </div>
      <label className="fld mt-3">Ghi chú<textarea rows={2} value={note} onChange={e => setNote(e.target.value)} /></label>
      <div className="mt-3 flex items-center justify-between"><span className="text-sm">Lớp {className(classId)} • trừ: <b className="text-doi-red">{calc ? fmt(calc.total) : '—'}</b> (gấp {fraud?.deduction_rate} lần)</span>
        <Btn kind="red" busy={busy} disabled={!base} onClick={save}>Ghi nhận</Btn></div>
    </Card>
  );
}

function Bonus() {
  const { db, core, session, toast, currentWeek } = useApp();
  const [week, setWeek] = useState<Week | null>(currentWeek);
  const [form, setForm] = useState<Record<string, { dac: string; cong: string; reason: string }>>({});
  const [busy, setBusy] = useState(false);
  const [rows, reload] = useLoad(async () => {
    if (!week) return [];
    const r = await db.list<BonusPoint>('bonus_points', { eq: { week_start: week.start_date } });
    const f: typeof form = {};
    core.classes.forEach(c => {
      const d = r.find(x => x.class_id === c.id && x.kind === 'dac_thu'); const g = r.find(x => x.class_id === c.id && x.kind === 'cong');
      f[c.id] = { dac: d ? String(d.points).replace('.', ',') : '', cong: g ? String(g.points).replace('.', ',') : '', reason: g?.reason ?? d?.reason ?? '' };
    });
    setForm(f); return r;
  }, [week?.id]);
  const locked = !!week?.locked;
  const save = async () => {
    if (!week || !rows) return;
    setBusy(true);
    try {
      for (const c of core.classes) {
        const v = form[c.id]; if (!v) continue;
        for (const [kind, raw] of [['dac_thu', v.dac], ['cong', v.cong]] as const) {
          const n = raw.trim() === '' ? 0 : Number(raw.replace(',', '.'));
          if (Number.isNaN(n)) throw new Error(`Lớp ${c.class_name}: điểm không hợp lệ`);
          const ex = rows.find(x => x.class_id === c.id && x.kind === kind);
          if (n === 0) { if (ex) await db.remove('bonus_points', ex.id); continue; }
          if (!v.reason.trim()) throw new Error(`Lớp ${c.class_name}: nhập lý do cho điểm ${kind === 'cong' ? 'cộng' : 'đặc thù'}`);
          if (ex) { if (Number(ex.points) !== n || ex.reason !== v.reason.trim()) await db.update<BonusPoint>('bonus_points', ex.id, { points: n, reason: v.reason.trim() }); }
          else await db.insert<BonusPoint>('bonus_points', { class_id: c.id, week_start: week.start_date, kind, points: n, reason: v.reason.trim(), created_by: session!.profile.id });
        }
      }
      toast('Đã lưu điểm đặc thù / điểm cộng'); reload();
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  const set = (id: string, k: 'dac' | 'cong' | 'reason', val: string) => setForm(f => ({ ...f, [id]: { ...(f[id] ?? { dac: '', cong: '', reason: '' }), [k]: val } }));
  return (
    <Card title="Điểm đặc thù và điểm cộng theo tuần" action={<WeekPicker value={week} onChange={setWeek} />}>
      <p className="mb-3 text-sm text-slate-500">Điểm được cộng thẳng vào Tổng điểm tuần (cột “Điểm đặc thù”, “Điểm cộng” trong mẫu tổng hợp). Có thể nhập số âm cho điểm đặc thù. Bắt buộc ghi lý do; mọi thay đổi được ghi nhật ký.</p>
      {locked && <p className="mb-3 rounded-lg bg-doi-sky px-3 py-2 text-sm text-doi-navy">Tuần đã khóa – mở khóa tuần nếu cần sửa.</p>}
      {!rows ? <Spinner /> : <div className="overflow-x-auto"><table className="tbl">
        <thead><tr><th>Lớp</th><th className="num">Điểm đặc thù</th><th className="num">Điểm cộng</th><th>Lý do</th></tr></thead>
        <tbody>{core.classes.filter(c => c.active).map(c => { const v = form[c.id] ?? { dac: '', cong: '', reason: '' }; return (
          <tr key={c.id}><td className="font-semibold">{c.class_name}</td>
            <td><input inputMode="decimal" className="w-24 py-1 text-right" disabled={locked} value={v.dac} onChange={e => set(c.id, 'dac', e.target.value)} /></td>
            <td><input inputMode="decimal" className="w-24 py-1 text-right" disabled={locked} value={v.cong} onChange={e => set(c.id, 'cong', e.target.value)} /></td>
            <td><input className="w-full min-w-48 py-1" disabled={locked} value={v.reason} placeholder="vd: Đạt giải Nhất hội thi…" onChange={e => set(c.id, 'reason', e.target.value)} /></td></tr>); })}</tbody>
      </table></div>}
      <div className="mt-3 flex justify-end"><Btn busy={busy} disabled={locked} onClick={save}><Check className="h-4 w-4" />Lưu</Btn></div>
    </Card>
  );
}
