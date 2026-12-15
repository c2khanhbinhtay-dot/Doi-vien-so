import { useState } from 'react';
import { Upload, FileSpreadsheet, Users, CheckCircle2, AlertTriangle, UserMinus, UserCheck, CalendarRange } from 'lucide-react';
import { useApp, useLoad } from '../lib/app';
import { Btn, Card, Empty, Modal, Spinner, Badge } from './ui';
import { applyStudents, downloadStudentTemplate, loadClassStudents, parseStudents, type StuPlan } from '../lib/classStudents';
import { TkbGridCard } from './TkbGrid';
import type { Timetable } from '../types';
import { todayVN } from '../lib/dates';

const vn = (iso?: string | null) => (iso ? iso.split('-').reverse().join('/') : '');

/** GVCN: danh sách học sinh lớp mình + nhập/xuất Excel */
export function StudentsPanel({ classId }: { classId: string }) {
  const { db, core, toast } = useApp();
  const [list, reload] = useLoad(() => loadClassStudents(db, classId), [classId]);
  const [busy, setBusy] = useState<string | null>(null);
  const [plan, setPlan] = useState<StuPlan | null>(null);
  const [showOff, setShowOff] = useState(false);
  const cls = core.classes.find(c => c.id === classId);
  const tpl = async (k: string, withData: boolean) => { setBusy(k); try { toast(await downloadStudentTemplate(core, db, classId, withData)); } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(null); } };
  const open = async (f: File) => { setBusy('parse'); try { setPlan(await parseStudents(f, db, classId)); } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(null); } };
  const run = async () => {
    if (!plan) return; setBusy('apply');
    try { await applyStudents(db, plan, classId); toast(`Đã thêm ${plan.add.length}, cập nhật ${plan.update.length} học sinh`); setPlan(null); reload(); }
    catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(null); }
  };
  const toggle = async (id: string, active: boolean) => {
    if (!active && !confirm('Chuyển học sinh này sang “Nghỉ học / chuyển đi”? Dữ liệu cũ vẫn được giữ.')) return;
    try { await db.update('students', id, { active }); reload(); } catch (e) { toast((e as Error).message, 'err'); }
  };
  const errors = plan?.issues.filter(i => !i.warn) ?? [];
  const shown = (list ?? []).filter(s => showOff || s.active);
  const off = (list ?? []).filter(s => !s.active).length;
  return (
    <Card className="mt-3" title={<span className="flex items-center gap-2"><Users className="h-4 w-4" />Danh sách học sinh lớp {cls?.class_name} ({(list ?? []).filter(s => s.active).length})</span>}>
      <div className="flex flex-wrap gap-2">
        <label className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-doi-navy px-4 text-sm font-semibold text-white hover:brightness-110 ${busy === 'parse' ? 'opacity-60' : ''}`}>
          <Upload className="h-4 w-4" />{busy === 'parse' ? 'Đang đọc…' : 'Nhập danh sách từ Excel'}
          <input type="file" accept=".xlsx" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) open(f); e.target.value = ''; }} />
        </label>
        <Btn kind="outline" busy={busy === 'blank'} onClick={() => tpl('blank', false)}><FileSpreadsheet className="h-4 w-4 text-emerald-600" />Tải mẫu trống</Btn>
        <Btn kind="outline" busy={busy === 'data'} onClick={() => tpl('data', true)}><FileSpreadsheet className="h-4 w-4 text-slate-500" />Xuất danh sách hiện tại</Btn>
      </div>
      <p className="mt-2 text-xs text-slate-500">Mẫu gồm: Mã số định danh, Họ và tên, Ngày sinh, Giới tính, Địa chỉ. Nhập lại nhiều lần được: trùng mã định danh thì cập nhật, mã mới thì thêm, học sinh không có trong file vẫn giữ nguyên. Thông tin cá nhân chỉ GVCN lớp, Tổng phụ trách và Liên đội trưởng xem được.</p>
      {!list ? <Spinner /> : !list.length ? <Empty>Lớp chưa có học sinh. Tải mẫu trống, điền danh sách rồi bấm “Nhập danh sách từ Excel”.</Empty> : (
        <>
          {off > 0 && <label className="mt-3 flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={showOff} onChange={e => setShowOff(e.target.checked)} />Hiện cả {off} học sinh đã nghỉ / chuyển đi</label>}
          <div className="mt-3 overflow-x-auto"><table className="tbl">
            <thead><tr><th className="num">STT</th><th>Mã số định danh</th><th>Họ và tên</th><th>Ngày sinh</th><th>Giới tính</th><th>Địa chỉ</th><th /></tr></thead>
            <tbody>{shown.map((s, i) => (
              <tr key={s.id} className={s.active ? '' : 'opacity-50'}>
                <td className="num">{i + 1}</td><td className="font-mono text-xs">{s.priv?.ma_dinh_danh ?? '—'}</td>
                <td className="font-medium">{s.full_name}{!s.active && <Badge tone="slate"> nghỉ học</Badge>}</td>
                <td>{vn(s.priv?.dob)}</td><td>{s.gender ?? ''}</td><td className="text-xs">{s.priv?.address ?? ''}</td>
                <td>{s.active ? <Btn kind="ghost" className="min-h-8 px-2 text-xs" onClick={() => toggle(s.id, false)}><UserMinus className="h-4 w-4" />Nghỉ học</Btn>
                  : <Btn kind="ghost" className="min-h-8 px-2 text-xs" onClick={() => toggle(s.id, true)}><UserCheck className="h-4 w-4" />Đi học lại</Btn>}</td>
              </tr>))}</tbody>
          </table></div>
        </>
      )}
      {plan && (
        <Modal open wide onClose={() => setPlan(null)} title={`Nhập danh sách lớp ${cls?.class_name}`}
          footer={<><Btn kind="outline" onClick={() => setPlan(null)}>Hủy</Btn><Btn kind="green" busy={busy === 'apply'} disabled={!plan.add.length && !plan.update.length} onClick={run}><CheckCircle2 className="h-4 w-4" />Thêm {plan.add.length}, cập nhật {plan.update.length}</Btn></>}>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl bg-doi-sky p-3"><div className="text-xs text-slate-500">Dòng hợp lệ</div><div className="text-xl font-bold text-doi-navy">{plan.total}</div></div>
              <div className="rounded-xl bg-emerald-50 p-3"><div className="text-xs text-slate-500">Thêm mới</div><div className="text-xl font-bold text-emerald-700">{plan.add.length}</div></div>
              <div className="rounded-xl bg-amber-50 p-3"><div className="text-xs text-slate-500">Cập nhật</div><div className="text-xl font-bold text-amber-700">{plan.update.length}</div></div>
              <div className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">Không đổi</div><div className="text-xl font-bold text-slate-600">{plan.same}</div></div>
            </div>
            {plan.issues.length > 0 && <div className="max-h-40 overflow-y-auto rounded-xl border border-amber-200 bg-amber-50 p-3">
              <p className="mb-1 flex items-center gap-1 font-semibold text-amber-800"><AlertTriangle className="h-4 w-4" />{errors.length ? `${errors.length} dòng lỗi bị bỏ qua – sửa file rồi nhập lại nếu cần` : 'Lưu ý'}</p>
              <ul className="space-y-0.5">{plan.issues.map((i, k) => <li key={k} className={i.warn ? 'text-slate-700' : 'text-doi-red'}><b>Dòng {i.row}:</b> {i.msg}</li>)}</ul>
            </div>}
            {plan.add.length > 0 && <div><p className="mb-1 font-semibold text-doi-navy">Thêm mới</p>
              <div className="max-h-48 overflow-y-auto rounded-xl border"><table className="tbl"><tbody>{plan.add.map(r => <tr key={r.row}><td className="font-mono text-xs">{r.mdd ?? '—'}</td><td>{r.name}</td><td>{vn(r.dob)}</td><td>{r.gender ?? ''}</td></tr>)}</tbody></table></div></div>}
            {plan.update.length > 0 && <div><p className="mb-1 font-semibold text-doi-navy">Cập nhật</p>
              <div className="max-h-48 overflow-y-auto rounded-xl border"><table className="tbl"><tbody>{plan.update.map(u => <tr key={u.r.row}><td>{u.r.name}</td><td className="text-xs text-slate-600">{u.changes.join('; ')}</td></tr>)}</tbody></table></div></div>}
          </div>
        </Modal>
      )}
    </Card>
  );
}

/** GVCN: xem và nhập thời khóa biểu lớp mình */
export function ClassTkbPanel({ classId }: { classId: string }) {
  const { db, core } = useApp();
  const [tts, reload] = useLoad(() => db.list<Timetable>('timetables', { eq: { class_id: classId } }), [classId]);
  const today = todayVN();
  const cur = (tts ?? []).filter(t => t.effective_from <= today && (!t.effective_to || t.effective_to >= today));
  const next = (tts ?? []).filter(t => t.effective_from > today);
  const subj = (id: string) => core.subjects.find(s => s.id === id)?.subject_name ?? '';
  const tname = (id: string) => { const p = core.profiles.find(x => x.id === id); return p ? p.full_name.split(' ').pop() : ''; };
  const nextFrom = next.map(t => t.effective_from).sort()[0];
  const grid = (rows: Timetable[]) => (['sang', 'chieu'] as const).filter(s => rows.some(t => t.session === s)).map(s => (
    <div key={s} className="mb-3 overflow-x-auto">
      <p className="mb-1 text-sm font-semibold text-doi-navy">{s === 'sang' ? 'Buổi sáng' : 'Buổi chiều'}</p>
      <table className="tbl text-xs"><thead><tr><th>Tiết</th>{[1, 2, 3, 4, 5, 6].map(d => <th key={d}>Thứ {d + 1}</th>)}</tr></thead>
        <tbody>{[1, 2, 3, 4, 5].map(p => <tr key={p}><td className="font-semibold">{p}</td>{[1, 2, 3, 4, 5, 6].map(d => { const t = rows.find(x => x.session === s && x.weekday === d && x.period_number === p); return <td key={d}>{t ? <><b>{subj(t.subject_id)}</b><br /><span className="text-slate-500">{tname(t.teacher_id)}</span></> : ''}</td>; })}</tr>)}</tbody></table>
    </div>));
  return (
    <div className="mt-3">
      <TkbGridCard classId={classId} onDone={reload} />
      {next.length > 0 && <Card className="mb-4" title={<span className="flex items-center gap-2"><CalendarRange className="h-4 w-4" />Thời khóa biểu mới – áp dụng từ {vn(nextFrom)}</span>}>{grid(next)}</Card>}
      <Card title={<span className="flex items-center gap-2"><CalendarRange className="h-4 w-4" />Thời khóa biểu đang áp dụng</span>}>
        {!tts ? <Spinner /> : !cur.length ? <Empty>Hiện chưa có thời khóa biểu đang áp dụng.</Empty> : grid(cur)}
      </Card>
    </div>
  );
}
