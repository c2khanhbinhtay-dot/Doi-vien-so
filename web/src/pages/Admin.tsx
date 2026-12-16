import { useMemo, useState } from 'react';
import { Settings, Plus, Trash2, Save, Download, Upload, RotateCcw } from 'lucide-react';
import { useApp, useLoad } from '../lib/app';
import { LocalDb, nowIso } from '../lib/db';
import { buildDemoSeed } from '../data/demoSeed';
import { Btn, Card, Empty, Modal, PageHead, Seg, Spinner, StatusBadge, Badge } from '../components/ui';
import { addDays, mondayOf, viDate, viDateTime, WEEKDAY_LABEL, todayVN } from '../lib/dates';
import { fmt } from '../lib/scoring';
import { saveFile } from '../lib/export';
import { ROLE_LABEL, type StudentPrivate, type AuditLog, type ClassAssignment, type ClassRow, type Criterion, type Profile, type Role, type Session, type Student, type Timetable, type Week } from '../types';
import { REPORT_COLUMNS, type CalcType } from '../data/criteria';
import { ALL_SHEETS } from '../lib/importer';
import { ExcelIO } from '../components/ExcelIO';
import { TkbGridCard, SubjectsCard } from '../components/TkbGrid';
import { KeyRound } from 'lucide-react';
import { CodoRosterCard } from '../components/CodoRoster';

type Tab = 'tk' | 'codo' | 'lop' | 'tc' | 'tkb' | 'nam' | 'cfg' | 'xl' | 'log' | 'data';
export default function Admin() {
  const [tab, setTab] = useState<Tab>('tk');
  return (
    <div>
      <PageHead title="Quản trị hệ thống" icon={<Settings className="h-5 w-5" />} />
      <div className="overflow-x-auto pb-1"><Seg value={tab} onChange={setTab} options={[['tk', 'Tài khoản'], ['codo', 'Lịch trực Cờ đỏ'], ['lop', 'Lớp & học sinh'], ['tc', 'Tiêu chí'], ['tkb', 'Thời khóa biểu'], ['nam', 'Năm học & tuần'], ['cfg', 'Cấu hình điểm'], ['xl', 'Nhập Excel'], ['log', 'Nhật ký'], ['data', 'Dữ liệu']]} /></div>
      <div className="mt-4">{{ tk: <Accounts />, codo: <CodoRosterCard />, lop: <Classes />, tc: <CriteriaAdmin />, tkb: <TimetableAdmin />, nam: <Years />, cfg: <Config />, xl: <ImportExcel />, log: <Logs />, data: <DataTools /> }[tab]}</div>
    </div>
  );
}

const ROLES: Role[] = ['admin', 'ldt', 'gvcn', 'gvbm', 'codo', 'bcs'];
const AT_LABEL: Record<ClassAssignment['assignment_type'], string> = { gvcn: 'Chủ nhiệm', gvbm: 'Giảng dạy', codo: 'Cờ đỏ trực', bcs: 'Ban cán sự' };

function Accounts() {
  const { core } = useApp();
  const [q, setQ] = useState(''); const [filter, setFilter] = useState<'active' | 'pending' | 'disabled' | 'all'>('active');
  const [edit, setEdit] = useState<Profile | null>(null); const [create, setCreate] = useState(false);
  const rolesOf = (id: string) => core.userRoles.filter(r => r.user_id === id).map(r => r.role);
  const list = core.profiles.filter(p => (filter === 'all' || p.status === filter) && (p.full_name + p.username).toLowerCase().includes(q.toLowerCase()));
  const pendingN = core.profiles.filter(p => p.status === 'pending').length; const lockedN = core.profiles.filter(p => p.status === 'disabled').length; const activeN = core.profiles.length - pendingN - lockedN;
  return (
    <Card title={`${core.profiles.length} tài khoản`} action={<Btn kind="red" onClick={() => setCreate(true)}><Plus className="h-4 w-4" />Tạo tài khoản</Btn>}>
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3"><span className="text-sm font-medium text-slate-600">Excel tài khoản:</span><ExcelIO sheets={['TaiKhoan']} label="tài khoản" /></div>
      <div className="mb-3 flex flex-wrap gap-2"><input placeholder="Tìm tên…" value={q} onChange={e => setQ(e.target.value)} /><Seg value={filter} onChange={setFilter} options={[['active', `Hoạt động (${activeN})`], ['pending', `Chờ duyệt (${pendingN})`], ['disabled', `Đã khóa (${lockedN})`], ['all', 'Tất cả']]} /></div>
      <p className="mb-3 rounded-lg bg-doi-sky p-2 text-sm text-doi-navy">Tạo tài khoản tại đây (từng người hoặc bằng Excel) – tài khoản được kích hoạt ngay. Người dùng cũng có thể tự bấm “Đăng ký tài khoản”, khi đó Admin duyệt và phân vai trò. Tài khoản <b>Đã khóa</b> không đăng nhập được và không hiện ở các danh sách chọn (phân công, GVCN, thời khóa biểu, nhắc lịch, thông báo); phiếu và điểm cũ vẫn giữ tên người ghi.</p>
      <div className="overflow-x-auto"><table className="tbl">
        <thead><tr><th>Họ tên</th><th>Đăng nhập</th><th>Vai trò</th><th>Phân công</th><th>Trạng thái</th><th /></tr></thead>
        <tbody>{list.map(p => (
          <tr key={p.id}>
            <td className="font-medium">{p.full_name}{p.short_name && <div className="text-xs text-slate-400">TKB: {p.short_name}</div>}</td><td>{p.username}</td>
            <td className="text-xs">{rolesOf(p.id).map(r => ROLE_LABEL[r]).join(', ') || '—'}</td>
            <td className="text-xs">{core.assignments.filter(a => a.user_id === p.id).map(a => `${AT_LABEL[a.assignment_type]} ${core.classes.find(c => c.id === a.class_id)?.class_name ?? ''}`).join(', ')}</td>
            <td><StatusBadge s={p.status === 'active' ? 'approved' : p.status === 'pending' ? 'pending' : 'rejected'} label={{ active: 'Hoạt động', pending: 'Chờ duyệt', disabled: 'Đã khóa' }[p.status]} /></td>
            <td><Btn kind="ghost" className="min-h-8 px-2" onClick={() => setEdit(p)}>Phân quyền</Btn></td>
          </tr>))}</tbody>
      </table></div>
      {edit && <UserModal p={edit} onClose={() => setEdit(null)} />}
      {create && <CreateUser onClose={() => setCreate(false)} />}
    </Card>
  );
}

function CreateUser({ onClose }: { onClose: () => void }) {
  const { db, reloadCore, toast } = useApp();
  const [f, setF] = useState({ name: '', user: '', pass: '', phone: '', short: '' });
  const [roles, setRoles] = useState<Role[]>([]);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const u = f.user.trim().toLowerCase();
    if (f.name.trim().length < 3) return toast('Nhập họ tên', 'err');
    if (!/^[a-z0-9._]{3,30}$/.test(u)) return toast('Tên đăng nhập 3–30 ký tự: chữ thường không dấu, số, dấu chấm, gạch dưới', 'err');
    if (f.pass.length < 6) return toast('Mật khẩu tối thiểu 6 ký tự', 'err');
    setBusy(true);
    try { const id = await db.rpc<string>('admin_create_user', { p_username: u, p_password: f.pass, p_full_name: f.name.trim(), p_roles: roles, p_phone: f.phone || null }); if (f.short.trim()) await db.update('profiles', id, { short_name: f.short.trim() }); await reloadCore(); toast('Đã tạo tài khoản. Bấm “Phân quyền” để phân lớp.'); onClose(); }
    catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Tạo tài khoản" footer={<Btn busy={busy} onClick={save}>Tạo</Btn>}>
      <div className="space-y-3"><label className="fld">Họ tên<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
        <label className="fld">Tên đăng nhập<input value={f.user} autoCapitalize="none" onChange={e => setF({ ...f, user: e.target.value })} placeholder="vd nguyenvanan" /></label>
        <label className="fld">Mật khẩu ban đầu<input value={f.pass} onChange={e => setF({ ...f, pass: e.target.value })} /></label>
        <label className="fld">Số điện thoại<input inputMode="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
        <label className="fld">Tên trong thời khóa biểu (vd T.Toàn)<input value={f.short} onChange={e => setF({ ...f, short: e.target.value })} /></label>
        <div className="grid grid-cols-2 gap-2">{ROLES.map(r => <label key={r} className="flex items-center gap-2 rounded-lg border p-2 text-sm"><input type="checkbox" checked={roles.includes(r)} onChange={() => setRoles(s => s.includes(r) ? s.filter(x => x !== r) : [...s, r])} />{ROLE_LABEL[r]}</label>)}</div>
      </div>
    </Modal>
  );
}

function UserModal({ p, onClose }: { p: Profile; onClose: () => void }) {
  const { db, core, reloadCore, toast, session } = useApp();
  const [roles, setRoles] = useState<Role[]>(core.userRoles.filter(r => r.user_id === p.id).map(r => r.role));
  const [status, setStatus] = useState(p.status);
  const [shortName, setShortName] = useState(p.short_name ?? '');
  const [na, setNa] = useState<{ type: ClassAssignment['assignment_type']; class_id: string; weekday: string; session: string }>({ type: 'codo', class_id: '', weekday: '', session: '' });
  const asg = core.assignments.filter(a => a.user_id === p.id);
  const save = async () => {
    try {
      if (p.id === session!.profile.id && !roles.includes('admin')) throw new Error('Không thể tự bỏ quyền Admin của chính mình');
      await db.update('profiles', p.id, { status, short_name: shortName.trim() || null });
      const cur = core.userRoles.filter(r => r.user_id === p.id);
      for (const r of cur) if (!roles.includes(r.role)) await db.remove('user_roles', r.id!);
      const add = roles.filter(r => !cur.some(c => c.role === r));
      if (add.length) await db.insert('user_roles', add.map(role => ({ user_id: p.id, role })));
      await reloadCore(); toast('Đã lưu phân quyền'); onClose();
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  const resetPw = async () => {
    const pw = prompt(`Mật khẩu mới cho ${p.username} (tối thiểu 6 ký tự):`);
    if (!pw) return; if (pw.length < 6) return toast('Mật khẩu tối thiểu 6 ký tự', 'err');
    try { await db.rpc('admin_set_password', { p_username: p.username, p_password: pw }); toast('Đã đặt lại mật khẩu'); } catch (e) { toast((e as Error).message, 'err'); }
  };
  const addAsg = async () => {
    if (!na.class_id) return toast('Chọn lớp', 'err');
    try {
      await db.insert('class_assignments', { user_id: p.id, class_id: na.class_id, assignment_type: na.type, weekday: na.weekday ? Number(na.weekday) : null, session: (na.session || null) as Session | null, valid_from: todayVN(), valid_to: null });
      if (na.type === 'gvcn') await db.update('classes', na.class_id, { homeroom_teacher_id: p.id });
      await reloadCore();
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  return (
    <Modal open onClose={onClose} wide title={`Phân quyền: ${p.full_name}`} footer={<><Btn kind="outline" onClick={resetPw}><KeyRound className="h-4 w-4" />Đặt lại mật khẩu</Btn><Btn onClick={save}><Save className="h-4 w-4" />Lưu</Btn></>}>
      <div className="space-y-4">
        <label className="fld">Tên trong thời khóa biểu (tên ngắn, vd T.Toàn; nhiều tên cách nhau dấu phẩy)<input value={shortName} onChange={e => setShortName(e.target.value)} /></label>
        <label className="fld">Trạng thái<select value={status} onChange={e => setStatus(e.target.value as Profile['status'])}><option value="pending">Chờ duyệt</option><option value="active">Hoạt động</option><option value="disabled">Khóa</option></select></label>
        <div><p className="mb-2 text-sm font-medium text-slate-600">Vai trò</p><div className="grid gap-2 sm:grid-cols-2">
          {ROLES.map(r => <label key={r} className="flex items-center gap-2 rounded-lg border p-2 text-sm"><input type="checkbox" checked={roles.includes(r)} onChange={() => setRoles(s => s.includes(r) ? s.filter(x => x !== r) : [...s, r])} />{ROLE_LABEL[r]}</label>)}
        </div></div>
        <div>
          <p className="mb-2 text-sm font-medium text-slate-600">Phân công lớp (giới hạn phạm vi truy cập)</p>
          <ul className="mb-2 space-y-1">{asg.map(a => (
            <li key={a.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-sm">
              <span className="flex-1">{AT_LABEL[a.assignment_type]} lớp <b>{core.classes.find(c => c.id === a.class_id)?.class_name}</b>{a.weekday ? ` • ${WEEKDAY_LABEL[a.weekday]}` : ''}{a.session ? ` • ${a.session === 'sang' ? 'sáng' : 'chiều'}` : ''}</span>
              <button onClick={async () => { await db.remove('class_assignments', a.id); await reloadCore(); }} className="text-slate-400 hover:text-doi-red"><Trash2 className="h-4 w-4" /></button>
            </li>))}</ul>
          <div className="flex flex-wrap gap-2">
            <select value={na.type} onChange={e => setNa({ ...na, type: e.target.value as ClassAssignment['assignment_type'] })}>{Object.entries(AT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <select value={na.class_id} onChange={e => setNa({ ...na, class_id: e.target.value })}><option value="">Lớp…</option>{core.classes.map(c => <option key={c.id} value={c.id}>{c.class_name}</option>)}</select>
            {na.type === 'codo' && <><select value={na.weekday} onChange={e => setNa({ ...na, weekday: e.target.value })}><option value="">Mọi ngày</option>{[1, 2, 3, 4, 5, 6].map(d => <option key={d} value={d}>{WEEKDAY_LABEL[d]}</option>)}</select>
              <select value={na.session} onChange={e => setNa({ ...na, session: e.target.value })}><option value="">Cả 2 buổi</option><option value="sang">Sáng</option><option value="chieu">Chiều</option></select></>}
            <Btn kind="outline" onClick={addAsg}><Plus className="h-4 w-4" />Thêm</Btn>
          </div>
          <p className="mt-1 text-xs text-slate-500">GVBM được giới hạn theo thời khóa biểu; phân công “Giảng dạy” chỉ cần khi GV dạy thay.</p>
        </div>
      </div>
    </Modal>
  );
}

function Classes() {
  const { db, core, reloadCore, toast } = useApp();
  const [sel, setSel] = useState<string>(core.classes[0]?.id ?? '');
  const [nc, setNc] = useState({ name: '', grade: 6 });
  const [edit, setEdit] = useState<(Partial<Student> & Partial<Pick<StudentPrivate, 'dob' | 'address' | 'phone'>> & { pid?: string }) | null>(null);
  const [data, reload] = useLoad(async () => {
    if (!sel) return { st: [] as Student[], pv: [] as StudentPrivate[] };
    const st = await db.list<Student>('students', { eq: { class_id: sel }, order: ['full_name'] });
    const pv = st.length ? await db.list<StudentPrivate>('student_private', { in: { student_id: st.map(x => x.id) } }).catch(() => [] as StudentPrivate[]) : [];
    return { st, pv };
  }, [sel]);
  const teachers = core.profiles.filter(p => p.status === 'active' && core.userRoles.some(r => r.user_id === p.id && (r.role === 'gvcn' || r.role === 'gvbm')));
  const lockedName = (id: string | null) => { const p = id ? core.profiles.find(x => x.id === id) : undefined; return p && p.status !== 'active' ? p : undefined; };
  const addClass = async () => {
    if (!nc.name.trim() || !core.year) return;
    try { await db.insert('classes', { school_year_id: core.year.id, class_name: nc.name.trim().toUpperCase().replace(/^LỚP\s*/, ''), grade: nc.grade, homeroom_teacher_id: null, active: true }); setNc({ ...nc, name: '' }); await reloadCore(); }
    catch (e) { toast((e as Error).message, 'err'); }
  };
  const saveStudent = async () => {
    if (!edit?.full_name?.trim()) return toast('Nhập họ tên', 'err');
    try {
      const base = { full_name: edit.full_name.trim(), code: edit.code || null, gender: edit.gender || null, active: edit.active ?? true };
      const id = edit.id ? (await db.update<Student>('students', edit.id, base)).id : (await db.insert<Student>('students', { ...base, class_id: sel }))[0].id;
      const pv = { student_id: id, dob: edit.dob || null, address: edit.address || null, phone: edit.phone || null };
      if (edit.pid) await db.update('student_private', edit.pid, pv); else if (pv.dob || pv.address || pv.phone) await db.insert('student_private', pv);
      setEdit(null); reload(); toast('Đã lưu học sinh');
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  const vd = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
  const cls = core.classes.find(c => c.id === sel);
  return (
    <div className="grid gap-4 xl:grid-cols-5">
      <Card className="xl:col-span-2" title={`Lớp học – năm học ${core.year?.name ?? ''}`}>
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3"><span className="text-sm font-medium text-slate-600">Excel lớp:</span><ExcelIO sheets={['Lop']} label="lớp" /></div>
        <div className="mb-3 flex gap-2"><input className="w-24" placeholder="vd 6F" value={nc.name} onChange={e => setNc({ ...nc, name: e.target.value })} />
          <select value={nc.grade} onChange={e => setNc({ ...nc, grade: Number(e.target.value) })}>{[6, 7, 8, 9].map(g => <option key={g} value={g}>Khối {g}</option>)}</select><Btn onClick={addClass}><Plus className="h-4 w-4" />Thêm lớp</Btn></div>
        <table className="tbl"><thead><tr><th>Lớp</th><th>GVCN</th><th>Hoạt động</th></tr></thead><tbody>{core.classes.map((c: ClassRow) => (
          <tr key={c.id} className={sel === c.id ? 'bg-doi-sky' : ''} onClick={() => setSel(c.id)}>
            <td className="cursor-pointer font-semibold">{c.class_name}</td>
            <td><select className="py-1 text-sm" value={c.homeroom_teacher_id ?? ''} onChange={async e => { await db.update('classes', c.id, { homeroom_teacher_id: e.target.value || null }); await reloadCore(); }}><option value="">—</option>{lockedName(c.homeroom_teacher_id) && <option value={c.homeroom_teacher_id!} disabled>{lockedName(c.homeroom_teacher_id)!.full_name} (đã khóa – chọn GV khác)</option>}{teachers.map(t => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select></td>
            <td><input type="checkbox" checked={c.active} onChange={async () => { await db.update('classes', c.id, { active: !c.active }); await reloadCore(); }} /></td>
          </tr>))}</tbody></table>
        <p className="mt-2 text-xs text-slate-500">Bấm tên lớp để xem học sinh. Đổi GVCN ở đây chỉ đổi người hiển thị; cấp quyền bằng phân công “Chủ nhiệm” trong Tài khoản (hoặc cột GVCN trong file Excel lớp).</p>
      </Card>
      <Card className="xl:col-span-3" title={`Học sinh lớp ${cls?.class_name ?? ''} (${data?.st.length ?? 0})`} action={sel && <Btn kind="red" onClick={() => setEdit({ active: true })}><Plus className="h-4 w-4" />Thêm</Btn>}>
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3"><span className="text-sm font-medium text-slate-600">Excel học sinh (có ngày sinh, nơi ở, SĐT):</span><ExcelIO sheets={['HocSinh']} label="học sinh" onDone={reload} /></div>
        {!data ? <Spinner /> : data.st.length === 0 ? <Empty>Lớp chưa có học sinh.</Empty> : <div className="max-h-[32rem] overflow-auto"><table className="tbl">
          <thead><tr><th>Họ và tên</th><th>Mã</th><th>Ngày sinh</th><th>Nơi ở</th><th>SĐT</th><th /></tr></thead>
          <tbody>{data.st.map(st => { const p = data.pv.find(x => x.student_id === st.id); return (
            <tr key={st.id} className={st.active ? '' : 'opacity-50'}>
              <td className="font-medium">{st.full_name}<div className="text-xs text-slate-400">{st.gender}</div></td><td className="text-xs">{st.code}</td>
              <td className="whitespace-nowrap">{vd(p?.dob)}</td><td className="max-w-56 text-xs">{p?.address}</td><td className="whitespace-nowrap text-xs">{p?.phone}</td>
              <td><button className="text-xs text-doi-navy hover:underline" onClick={() => setEdit({ ...st, dob: p?.dob ?? null, address: p?.address ?? null, phone: p?.phone ?? null, pid: p?.id })}>Sửa</button></td>
            </tr>); })}</tbody></table></div>}
        <p className="mt-2 text-xs text-slate-500">Ngày sinh, nơi ở, số điện thoại chỉ Tổng phụ trách, Liên đội trưởng và GVCN lớp xem được.</p>
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Sửa học sinh' : `Thêm học sinh lớp ${cls?.class_name ?? ''}`} footer={<Btn onClick={saveStudent}><Save className="h-4 w-4" />Lưu</Btn>}>
        {edit && <div className="grid gap-3 sm:grid-cols-2">
          <label className="fld sm:col-span-2">Họ và tên<input value={edit.full_name ?? ''} onChange={e => setEdit({ ...edit, full_name: e.target.value })} /></label>
          <label className="fld">Mã học sinh<input value={edit.code ?? ''} onChange={e => setEdit({ ...edit, code: e.target.value })} /></label>
          <label className="fld">Giới tính<select value={edit.gender ?? ''} onChange={e => setEdit({ ...edit, gender: e.target.value })}><option value="">—</option><option>Nam</option><option>Nữ</option></select></label>
          <label className="fld">Ngày sinh<input type="date" value={edit.dob ?? ''} onChange={e => setEdit({ ...edit, dob: e.target.value || null })} /></label>
          <label className="fld">Số điện thoại<input inputMode="tel" value={edit.phone ?? ''} onChange={e => setEdit({ ...edit, phone: e.target.value })} /></label>
          <label className="fld sm:col-span-2">Nơi ở hiện tại<input value={edit.address ?? ''} onChange={e => setEdit({ ...edit, address: e.target.value })} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.active ?? true} onChange={e => setEdit({ ...edit, active: e.target.checked })} />Đang học</label>
        </div>}
      </Modal>
    </div>
  );
}

const CALC_LABEL: Record<CalcType, string> = { per_student: 'Theo học sinh', per_occurrence: 'Theo lần', per_session: 'Theo buổi', per_item: 'Theo loại', fixed: 'Cố định × lần', range: 'Theo khoảng', stepped: 'Bậc thang (nhắc)', multiplier: 'Hệ số (gian lận)', manual: 'Admin xác định' };
const SOURCE_LABEL: Record<Criterion['source'], string> = { QC_NENEP: 'Thi đua nề nếp (cờ đỏ ghi)', TDTH_GHI: 'GVBM ghi sổ – Liên đội trừ thi đua', TDTH_TRU_TIET: 'Trừ trực tiếp vào điểm tiết học', TDTH_PHOI_HOP: 'Chỉ ghi sổ để phối hợp (không trừ)' };
const NN_SRC: Criterion['source'][] = ['QC_NENEP', 'TDTH_GHI'];
const TD_SRC: Criterion['source'][] = ['TDTH_TRU_TIET', 'TDTH_PHOI_HOP'];

function CriteriaAdmin() {
  const [tab, setTab] = useState<'nn' | 'td' | 'nhom'>('nn');
  return (
    <div className="space-y-4">
      <Seg value={tab} onChange={setTab} options={[['nn', 'Tiêu chí thi đua nề nếp'], ['td', 'Tiêu chí sổ theo dõi tiết học'], ['nhom', 'Nhóm tiêu chí']]} />
      {tab === 'nn' ? <CriteriaList sources={NN_SRC} title="Tiêu chí thi đua nề nếp" /> : tab === 'td' ? <><TdthSettings /><CriteriaList sources={TD_SRC} title="Lỗi trên tiết học (trừ vào điểm tiết / ghi phối hợp)" /><GvbmList /></> : <GroupsAdmin />}
      <p className="text-xs text-slate-500">Sửa mức trừ chỉ áp dụng cho ghi nhận mới; bản ghi cũ giữ nguyên mức trừ đã áp dụng. Muốn nhập/sửa hàng loạt: dùng tab <b>Nhập Excel</b>.</p>
    </div>
  );
}

function CriteriaList({ sources, title }: { sources: Criterion['source'][]; title: string }) {
  const { db, core, reloadCore, toast } = useApp();
  const [edit, setEdit] = useState<Partial<Criterion> | null>(null);
  const [q, setQ] = useState(''); const [showOff, setShowOff] = useState(true);
  const list = core.criteria.filter(c => sources.includes(c.source) && (showOff || c.active) && (c.code + c.name).toLowerCase().includes(q.toLowerCase()));
  const quick = async (c: Criterion, patch: Partial<Criterion>) => { try { await db.update('criteria', c.id, patch); await reloadCore(); } catch (e) { toast((e as Error).message, 'err'); } };
  const groups = core.groups.filter(g => list.some(c => c.group_id === g.id) || (!list.length && false));
  return (
    <Card title={`${title} (${list.length})`} action={<Btn kind="red" onClick={() => setEdit({ group_id: core.groups.find(g => core.criteria.some(c => c.group_id === g.id && sources.includes(c.source)))?.id ?? core.groups[0]?.id, calculation_type: sources[0] === 'TDTH_TRU_TIET' ? 'range' : 'per_occurrence', active: true, source: sources[0], unit: 'lần', effective_from: todayVN() })}><Plus className="h-4 w-4" />Thêm tiêu chí</Btn>}>
      <div className="mb-3 flex flex-wrap items-center gap-3"><input placeholder="Tìm mã hoặc tên lỗi…" value={q} onChange={e => setQ(e.target.value)} /><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showOff} onChange={e => setShowOff(e.target.checked)} />Hiện cả tiêu chí đã ngưng</label></div>
      {groups.map(g => (
        <div key={g.id} className="mb-4"><h4 className="mb-1 text-xs font-bold uppercase text-slate-500">{g.name}</h4>
          <div className="overflow-x-auto"><table className="tbl">
            <thead><tr><th>Mã</th><th>Nội dung</th><th>Cách tính</th><th className="num">Mức trừ</th><th className="text-center">Cần ảnh</th><th className="text-center">GVBM ghi</th><th className="text-center">Áp dụng</th></tr></thead>
            <tbody>{list.filter(c => c.group_id === g.id).map(c => (
              <tr key={c.id} className={c.active ? '' : 'opacity-50'}>
                <td className="w-20 cursor-pointer font-mono text-xs text-doi-navy underline-offset-2 hover:underline" onClick={() => setEdit(c)}>{c.code}</td>
                <td className="cursor-pointer" onClick={() => setEdit(c)}>{c.name}{c.note && <div className="text-xs text-slate-500">{c.note}</div>}</td>
                <td className="whitespace-nowrap text-xs text-slate-500">{CALC_LABEL[c.calculation_type]}<div>/{c.unit}</div></td>
                <td className="num whitespace-nowrap">{c.calculation_type === 'range' ? `${fmt(c.min_deduction)}–${fmt(c.max_deduction)}` : c.calculation_type === 'multiplier' ? `×${fmt(c.deduction_rate, 0)}` : fmt(c.deduction_rate)}</td>
                <td className="text-center"><input type="checkbox" checked={c.requires_evidence} onChange={e => quick(c, { requires_evidence: e.target.checked })} /></td>
                <td className="text-center"><input type="checkbox" checked={!!c.gvbm_can_record} onChange={e => quick(c, { gvbm_can_record: e.target.checked })} /></td>
                <td className="text-center"><input type="checkbox" checked={c.active} onChange={e => quick(c, { active: e.target.checked })} /></td>
              </tr>))}</tbody>
          </table></div></div>
      ))}
      {!list.length && <Empty>Không có tiêu chí phù hợp.</Empty>}
      {edit && <CriterionModal value={edit} onClose={() => setEdit(null)} onSaved={async () => { await reloadCore(); setEdit(null); }} />}
    </Card>
  );
}

function CriterionModal({ value, onClose, onSaved }: { value: Partial<Criterion>; onClose: () => void; onSaved: () => void }) {
  const { db, core, toast } = useApp();
  const [edit, setEdit] = useState<Partial<Criterion>>(value);
  const num = (v: string) => (v === '' ? null : Number(v.replace(',', '.')));
  const save = async () => {
    if (!edit.code || !edit.name || !edit.group_id) return toast('Nhập đủ mã, tên, nhóm', 'err');
    const code = edit.code.trim().toUpperCase();
    if (core.criteria.some(c => c.code === code && c.id !== edit.id)) return toast('Mã tiêu chí đã tồn tại', 'err');
    if (edit.calculation_type === 'range' && (edit.min_deduction == null || edit.max_deduction == null || Number(edit.min_deduction) > Number(edit.max_deduction))) return toast('Nhập mức thấp nhất và cao nhất hợp lệ', 'err');
    const row = { group_id: edit.group_id, code, name: edit.name.trim(), calculation_type: edit.calculation_type ?? 'per_occurrence', deduction_rate: Number(edit.deduction_rate ?? 0), min_deduction: edit.min_deduction ?? null, max_deduction: edit.max_deduction ?? null, unit: edit.unit || 'lần', max_per_session: edit.max_per_session ?? null, requires_evidence: !!edit.requires_evidence, active: edit.active ?? true, effective_from: edit.effective_from || todayVN(), effective_to: edit.effective_to || null, note: edit.note || null, source: edit.source ?? 'QC_NENEP', gvbm_can_record: !!edit.gvbm_can_record, report_col: edit.report_col || null };
    try { if (edit.id) await db.update('criteria', edit.id, row); else await db.insert('criteria', row); toast('Đã lưu tiêu chí'); onSaved(); }
    catch (e) { toast((e as Error).message, 'err'); }
  };
  const remove = async () => {
    if (!edit.id) return;
    const used = await db.list<{ id: string }>('discipline_records', { eq: { criterion_id: edit.id }, limit: 1 });
    if (used.length) { if (!confirm('Tiêu chí đã có ghi nhận nên không xóa được. Chuyển sang "ngưng áp dụng"?')) return; await db.update('criteria', edit.id, { active: false, effective_to: todayVN() }); toast('Đã ngưng áp dụng'); return onSaved(); }
    if (!confirm(`Xóa tiêu chí ${edit.code}?`)) return;
    try { await db.remove('criteria', edit.id); toast('Đã xóa'); onSaved(); } catch (e) { toast((e as Error).message, 'err'); }
  };
  const ct = edit.calculation_type;
  return (
    <Modal open onClose={onClose} wide title={edit.id ? `Sửa tiêu chí ${edit.code}` : 'Thêm tiêu chí'} footer={<>{edit.id && <Btn kind="outline" onClick={remove}><Trash2 className="h-4 w-4" />Xóa</Btn>}<Btn kind="outline" onClick={onClose}>Hủy</Btn><Btn onClick={save}><Save className="h-4 w-4" />Lưu</Btn></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="fld">Mã (không trùng)<input value={edit.code ?? ''} onChange={e => setEdit({ ...edit, code: e.target.value })} placeholder="vd YT-16" /></label>
        <label className="fld">Nhóm<select value={edit.group_id} onChange={e => setEdit({ ...edit, group_id: e.target.value })}>{core.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
        <label className="fld sm:col-span-2">Nội dung lỗi<input value={edit.name ?? ''} onChange={e => setEdit({ ...edit, name: e.target.value })} /></label>
        <label className="fld sm:col-span-2">Nơi ghi nhận / tác dụng<select value={edit.source} onChange={e => setEdit({ ...edit, source: e.target.value as Criterion['source'] })}>{Object.entries(SOURCE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="fld">Cách tính<select value={ct} onChange={e => setEdit({ ...edit, calculation_type: e.target.value as CalcType })}>{Object.entries(CALC_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="fld">Đơn vị<input value={edit.unit ?? ''} onChange={e => setEdit({ ...edit, unit: e.target.value })} placeholder="học sinh, lần, buổi…" /></label>
        {ct === 'range' ? <>
          <label className="fld">Mức trừ thấp nhất<input inputMode="decimal" value={edit.min_deduction ?? ''} onChange={e => setEdit({ ...edit, min_deduction: num(e.target.value) })} /></label>
          <label className="fld">Mức trừ cao nhất<input inputMode="decimal" value={edit.max_deduction ?? ''} onChange={e => setEdit({ ...edit, max_deduction: num(e.target.value) })} /></label>
        </> : ct !== 'manual' && <label className="fld">{ct === 'multiplier' ? 'Hệ số nhân (vd 2 = gấp đôi)' : ct === 'stepped' ? 'Điểm mỗi lần nhắc' : 'Mức trừ mỗi đơn vị'}<input inputMode="decimal" value={edit.deduction_rate ?? ''} onChange={e => setEdit({ ...edit, deduction_rate: num(e.target.value) ?? 0 })} /></label>}
        <label className="fld">Cột trong mẫu Tổng hợp thi đua tuần<select value={edit.report_col ?? ''} onChange={e => setEdit({ ...edit, report_col: e.target.value || null })}><option value="">— Không đưa vào cột riêng —</option>{REPORT_COLUMNS.map(rc => <option key={rc.key} value={rc.key}>Cột {rc.col}: {rc.label}</option>)}</select></label>
        <label className="fld">Trừ tối đa mỗi buổi (để trống = không giới hạn)<input inputMode="decimal" value={edit.max_per_session ?? ''} onChange={e => setEdit({ ...edit, max_per_session: num(e.target.value) })} /></label>
        <label className="fld">Hiệu lực từ<input type="date" value={edit.effective_from ?? ''} onChange={e => setEdit({ ...edit, effective_from: e.target.value })} /></label>
        <label className="fld">Đến ngày (để trống = còn hiệu lực)<input type="date" value={edit.effective_to ?? ''} onChange={e => setEdit({ ...edit, effective_to: e.target.value || null })} /></label>
        <div className="flex flex-col gap-2 sm:col-span-2 sm:flex-row sm:gap-6">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.requires_evidence} onChange={e => setEdit({ ...edit, requires_evidence: e.target.checked })} />Bắt buộc ảnh minh chứng</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.gvbm_can_record} onChange={e => setEdit({ ...edit, gvbm_can_record: e.target.checked })} />GVBM được ghi trong sổ TDTH</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.active ?? true} onChange={e => setEdit({ ...edit, active: e.target.checked })} />Đang áp dụng</label>
        </div>
        <label className="fld sm:col-span-2">Ghi chú (hiện cho người chấm)<input value={edit.note ?? ''} onChange={e => setEdit({ ...edit, note: e.target.value })} /></label>
        <p className="rounded-lg bg-doi-sky p-2 text-xs text-doi-navy sm:col-span-2">Ví dụ: “Theo học sinh, 1 điểm” → 3 HS vi phạm trừ 3 điểm. “Theo khoảng 1–5” → người chấm chọn mức. “Bậc thang, 1 điểm, tối đa 3” → nhắc 1/2/3 lần trừ 1/2/3. “Hệ số 2” → trừ gấp đôi lỗi gốc.</p>
      </div>
    </Modal>
  );
}

function TdthSettings() {
  const { db, core, reloadCore, toast, factor } = useApp();
  const stepNow = Number(core.configs.filter(c => c.config_key === 'tdth_buoc_diem').sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0]?.config_value.value ?? 1) || 1;
  const [f, setF] = useState(String(factor)); const [step, setStep] = useState(String(stepNow)); const [from, setFrom] = useState(todayVN());
  const save = async () => {
    const nf = Number(f.replace(',', '.')); const ns = Number(step);
    if (!(nf > 0)) return toast('Hệ số không hợp lệ', 'err');
    try {
      if (nf !== factor) await db.insert('scoring_configs', { config_key: 'tdth_he_so', config_value: { value: nf, note: `Điểm TDTH = trung bình × ${nf}` }, effective_from: from });
      if (ns !== stepNow) await db.insert('scoring_configs', { config_key: 'tdth_buoc_diem', config_value: { value: ns, note: 'Bước điểm khi chấm nhanh' }, effective_from: '2000-01-01' });
      await reloadCore(); toast('Đã lưu cấu hình sổ TDTH');
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  return (
    <Card title="Quy tắc chấm sổ theo dõi tiết học">
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="fld">Thang điểm mỗi tiết<input value="0 – 10" disabled /></label>
        <label className="fld">Hệ số quy đổi điểm TDTH<input inputMode="decimal" value={f} onChange={e => setF(e.target.value)} /></label>
        <label className="fld">Áp dụng hệ số từ ngày<input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label className="fld">Nút chấm nhanh<select value={step} onChange={e => setStep(e.target.value)}><option value="1">Điểm nguyên (10, 9, 8…)</option><option value="0.5">Bước 0,5 (10; 9,5; 9…)</option><option value="0.25">Bước 0,25</option></select></label>
      </div>
      <p className="mt-2 text-sm text-slate-600">Điểm TDTH = Σ điểm tiết đã chấm ÷ số tiết đã chấm × <b>{factor}</b>. Tiết chưa chấm, tiết hủy không tính vào mẫu số; tiết chấm 0 vẫn tính.</p>
      <div className="mt-3 flex justify-end"><Btn onClick={save}><Save className="h-4 w-4" />Lưu</Btn></div>
    </Card>
  );
}

function GvbmList() {
  const { db, core, reloadCore, toast } = useApp();
  const list = core.criteria.filter(c => NN_SRC.includes(c.source) && c.active);
  return (
    <Card title="Lỗi GVBM được ghi khi chấm sổ TDTH">
      <p className="mb-3 text-sm text-slate-500">Đánh dấu các lỗi nề nếp mà giáo viên bộ môn được ghi trong tiết học. Ghi nhận của GVBM chờ Tổng phụ trách xác nhận rồi mới trừ thi đua.</p>
      <div className="grid gap-1 sm:grid-cols-2">{list.map(c => (
        <label key={c.id} className="flex items-start gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50"><input type="checkbox" className="mt-0.5" checked={!!c.gvbm_can_record} onChange={async e => { try { await db.update('criteria', c.id, { gvbm_can_record: e.target.checked }); await reloadCore(); } catch (er) { toast((er as Error).message, 'err'); } }} /><span><span className="font-mono text-xs text-slate-500">{c.code}</span> {c.name}</span></label>))}</div>
    </Card>
  );
}

function GroupsAdmin() {
  const { db, core, reloadCore, toast } = useApp();
  const [n, setN] = useState({ code: '', name: '' });
  const upd = async (id: string, patch: object) => { try { await db.update('criteria_groups', id, patch); await reloadCore(); } catch (e) { toast((e as Error).message, 'err'); } };
  return (
    <Card title="Nhóm tiêu chí">
      <table className="tbl"><thead><tr><th>Thứ tự</th><th>Mã</th><th>Tên nhóm</th><th className="num">Số tiêu chí</th><th /></tr></thead><tbody>{core.groups.map(g => {
        const cnt = core.criteria.filter(c => c.group_id === g.id).length;
        return (<tr key={g.id}>
          <td><input type="number" className="w-16 py-1" defaultValue={g.sort_order} onBlur={e => Number(e.target.value) !== g.sort_order && upd(g.id, { sort_order: Number(e.target.value) })} /></td>
          <td className="font-mono text-xs">{g.code}</td>
          <td><input className="w-full py-1" defaultValue={g.name} onBlur={e => e.target.value.trim() && e.target.value !== g.name && upd(g.id, { name: e.target.value.trim() })} /></td>
          <td className="num">{cnt}</td>
          <td>{cnt === 0 && <button className="text-slate-400 hover:text-doi-red" onClick={async () => { if (confirm('Xóa nhóm trống này?')) { await db.remove('criteria_groups', g.id); await reloadCore(); } }}><Trash2 className="h-4 w-4" /></button>}</td>
        </tr>); })}</tbody></table>
      <div className="mt-3 flex flex-wrap gap-2"><input className="w-28" placeholder="Mã, vd HD" value={n.code} onChange={e => setN({ ...n, code: e.target.value })} /><input className="flex-1" placeholder="Tên nhóm, vd VII. Hoạt động phong trào" value={n.name} onChange={e => setN({ ...n, name: e.target.value })} />
        <Btn onClick={async () => { if (!n.code.trim() || !n.name.trim()) return toast('Nhập mã và tên nhóm', 'err'); try { await db.insert('criteria_groups', { code: n.code.trim().toUpperCase(), name: n.name.trim(), sort_order: Math.max(0, ...core.groups.map(g => g.sort_order)) + 1 }); setN({ code: '', name: '' }); await reloadCore(); } catch (e) { toast((e as Error).message, 'err'); } }}><Plus className="h-4 w-4" />Thêm nhóm</Btn></div>
      <p className="mt-2 text-xs text-slate-500">Sửa tên hoặc thứ tự rồi bấm ra ngoài ô để lưu. Chỉ xóa được nhóm chưa có tiêu chí.</p>
    </Card>
  );
}

function TimetableAdmin() {
  const { db, core, toast } = useApp();
  const [classId, setClassId] = useState(core.classes[0]?.id ?? '');
  const [ses, setSes] = useState<Session>('sang');
  const [periods, setPeriods] = useState(5);
  const [grid, setGrid] = useState<Record<string, { subject_id: string; teacher_id: string }>>({});
  const [rows, reload] = useLoad(async () => {
    const t = await db.list<Timetable>('timetables', { eq: { class_id: classId } });
    const today = todayVN();
    const cur = t.filter(x => x.effective_from <= today && (!x.effective_to || x.effective_to >= today) || x.effective_from > today);
    const g: typeof grid = {}; cur.forEach(x => { g[`${x.session}|${x.weekday}|${x.period_number}`] = { subject_id: x.subject_id, teacher_id: x.teacher_id }; });
    setGrid(g); return cur;
  }, [classId]);
  const teachers = useMemo(() => core.profiles.filter(p => p.status === 'active' && core.userRoles.some(r => r.user_id === p.id && r.role === 'gvbm')), [core]);
  const save = async () => {
    const today = todayVN(); const from = mondayOf(today) < today ? addDays(mondayOf(today), 7) : today;
    if (!confirm(`TKB mới áp dụng từ ${viDate(from)} (đầu tuần sau). Tiếp tục?`)) return;
    try {
      for (const r of rows ?? []) { if (r.effective_from >= from) await db.remove('timetables', r.id); else await db.update('timetables', r.id, { effective_to: addDays(from, -1) }); }
      const ins = Object.entries(grid).filter(([, v]) => v.subject_id && v.teacher_id).map(([k, v]) => { const [s, wd, p] = k.split('|'); return { class_id: classId, session: s as Session, weekday: Number(wd), period_number: Number(p), subject_id: v.subject_id, teacher_id: v.teacher_id, effective_from: from, effective_to: null }; });
      if (ins.length) await db.insert('timetables', ins);
      toast(`Đã lưu ${ins.length} tiết`); reload();
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  const set = (k: string, f: 'subject_id' | 'teacher_id', v: string) => setGrid(g => ({ ...g, [k]: { ...(g[k] ?? { subject_id: '', teacher_id: '' }), [f]: v } }));
  return (
    <>
    <TkbGridCard onDone={reload} />
    <Card title="Thời khóa biểu" action={<Btn onClick={save}><Save className="h-4 w-4" />Lưu TKB</Btn>}>
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3"><span className="text-sm font-medium text-slate-600">Excel TKB (tất cả các lớp):</span><ExcelIO sheets={['TKB']} label="thời khóa biểu" onDone={reload} /></div>
      <div className="mb-3 flex flex-wrap gap-2">
        <select value={classId} onChange={e => setClassId(e.target.value)}>{core.classes.map(c => <option key={c.id} value={c.id}>{c.class_name}</option>)}</select>
        <Seg value={ses} onChange={setSes} options={[['sang', 'Sáng'], ['chieu', 'Chiều']]} />
        <select value={periods} onChange={e => setPeriods(Number(e.target.value))}>{[4, 5].map(n => <option key={n} value={n}>{n} tiết/buổi</option>)}</select>
      </div>
      {!rows ? <Spinner /> : <div className="overflow-x-auto"><table className="tbl">
        <thead><tr><th>Tiết</th>{[1, 2, 3, 4, 5, 6].map(d => <th key={d}>{WEEKDAY_LABEL[d]}</th>)}</tr></thead>
        <tbody>{Array.from({ length: periods }, (_, i) => i + 1).map(p => (
          <tr key={p}><td className="font-semibold">{p}</td>{[1, 2, 3, 4, 5, 6].map(d => { const k = `${ses}|${d}|${p}`; const v = grid[k]; return (
            <td key={d} className="min-w-36"><select className="mb-1 w-full py-1 text-xs" value={v?.subject_id ?? ''} onChange={e => set(k, 'subject_id', e.target.value)}><option value="">— Môn —</option>{core.subjects.map(s => <option key={s.id} value={s.id}>{s.subject_name}</option>)}</select>
              <select className="w-full py-1 text-xs" value={v?.teacher_id ?? ''} onChange={e => set(k, 'teacher_id', e.target.value)}><option value="">— GV —</option>{v?.teacher_id && !teachers.some(t => t.id === v.teacher_id) && <option value={v.teacher_id} disabled>{core.profiles.find(p => p.id === v.teacher_id)?.full_name ?? '?'} (đã khóa)</option>}{teachers.map(t => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select></td>); })}</tr>))}</tbody>
      </table></div>}
      <p className="mt-2 text-xs text-slate-500">Hệ thống tự tạo lịch tiết học (trạng thái “chưa chấm”) từ thời khóa biểu – trừ các môn không chấm sổ TDTH (SHDC, SHL). TKB cũ được giữ cho các tuần đã qua.</p>
    </Card>
    <SubjectsCard />
    </>
  );
}

function Years() {
  const { db, core, reloadCore, toast } = useApp();
  const [f, setF] = useState({ name: '', start: '', end: '' });
  const create = async () => {
    if (!/^\d{4}-\d{4}$/.test(f.name) || !f.start || !f.end) return toast('Nhập tên dạng 2027-2028 và ngày bắt đầu/kết thúc', 'err');
    try {
      const start = mondayOf(f.start);
      const [y] = await db.insert<{ id: string; name: string; start_date: string; end_date: string; is_active: boolean }>('school_years', { name: f.name, start_date: start, end_date: f.end, is_active: false });
      const weeks: Partial<Week>[] = []; for (let s = start, i = 1; s <= f.end; s = addDays(s, 7), i++) weeks.push({ school_year_id: y.id, week_number: i, start_date: s, end_date: addDays(s, 5), locked: false });
      await db.insert('weeks', weeks); toast(`Đã tạo năm học với ${weeks.length} tuần`); await reloadCore();
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  const [years, reload] = useLoad(() => db.list<{ id: string; name: string; start_date: string; end_date: string; is_active: boolean }>('school_years', { order: ['start_date', false] }), []);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Năm học">
        {!years ? <Spinner /> : <ul className="divide-y">{years.map(y => (
          <li key={y.id} className="flex items-center gap-2 py-2"><span className="flex-1"><b>{y.name}</b> <span className="text-sm text-slate-500">{viDate(y.start_date)} – {viDate(y.end_date)}</span></span>
            {y.is_active ? <Badge tone="green">Đang dùng</Badge> : <Btn kind="outline" className="min-h-8" onClick={async () => { for (const o of years) if (o.is_active) await db.update('school_years', o.id, { is_active: false }); await db.update('school_years', y.id, { is_active: true }); reload(); await reloadCore(); }}>Chọn dùng</Btn>}</li>))}</ul>}
        <div className="mt-4 grid gap-2 sm:grid-cols-3"><input placeholder="2027-2028" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /><input type="date" value={f.start} onChange={e => setF({ ...f, start: e.target.value })} /><input type="date" value={f.end} onChange={e => setF({ ...f, end: e.target.value })} /></div>
        <Btn className="mt-2" onClick={create}><Plus className="h-4 w-4" />Tạo năm học & tự sinh tuần</Btn>
        <p className="mt-2 text-xs text-slate-500">Năm học cũ được giữ nguyên để tra cứu. Có thể chỉnh ngày từng tuần (nghỉ lễ, thi) ở bảng bên.</p>
      </Card>
      <Card title={`Tuần học ${core.year?.name ?? ''}`}>
        <div className="max-h-[28rem] overflow-y-auto"><table className="tbl"><thead><tr><th>Tuần</th><th>Từ</th><th>Đến</th><th /></tr></thead><tbody>{core.weeks.map(w => (
          <tr key={w.id}><td>{w.week_number}</td>
            <td><input type="date" className="py-1 text-sm" defaultValue={w.start_date} disabled={w.locked} onBlur={async e => { if (e.target.value !== w.start_date) { await db.update('weeks', w.id, { start_date: e.target.value }); await reloadCore(); } }} /></td>
            <td><input type="date" className="py-1 text-sm" defaultValue={w.end_date} disabled={w.locked} onBlur={async e => { if (e.target.value !== w.end_date) { await db.update('weeks', w.id, { end_date: e.target.value }); await reloadCore(); } }} /></td>
            <td>{w.locked && <StatusBadge s="locked" />}</td></tr>))}</tbody></table></div>
      </Card>
    </div>
  );
}

function Config() {
  const { db, core, reloadCore, toast, base, factor } = useApp();
  const [v, setV] = useState(String(base)); const [from, setFrom] = useState(todayVN());
  const hist = core.configs.filter(c => c.config_key === 'diem_nen_tuan').sort((a, b) => b.effective_from.localeCompare(a.effective_from));
  return (
    <Card title="Cấu hình tính điểm">
      <div className="mb-4 rounded-xl bg-doi-sky p-4 text-sm text-doi-navy">
        <p><b>Điểm tuần</b> = Điểm nền nề nếp − Σ điểm trừ đã xác nhận + TDTH tuần × {factor}</p>
        <p><b>TDTH tuần</b> = Σ điểm tiết đã chấm ÷ số tiết đã chấm (không lấy TB của TB ngày)</p>
        <p><b>Điểm tháng</b> = trung bình cộng điểm các tuần trong tháng • Đồng điểm → đồng hạng • Không áp dụng điểm sàn</p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="fld">Điểm nền nề nếp/tuần<input inputMode="decimal" className="w-28" value={v} onChange={e => setV(e.target.value)} /></label>
        <label className="fld">Áp dụng từ ngày<input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
        <Btn onClick={async () => { const n = Number(v); if (!(n > 0)) return toast('Giá trị không hợp lệ', 'err'); await db.insert('scoring_configs', { config_key: 'diem_nen_tuan', config_value: { value: n, note: 'Điểm nền nề nếp mỗi tuần' }, effective_from: from }); await reloadCore(); toast('Đã lưu cấu hình'); }}>Lưu</Btn>
      </div>
      <ul className="mt-4 text-sm text-slate-600">{hist.map(h => <li key={h.id}>{viDate(h.effective_from)}: {String(h.config_value.value)} điểm</li>)}</ul>
    </Card>
  );
}

const TABLE_VI: Record<string, string> = { discipline_records: 'Vi phạm', lesson_records: 'Sổ TDTH', appeals: 'Giải trình', weeks: 'Tuần', criteria: 'Tiêu chí', profiles: 'Tài khoản', user_roles: 'Vai trò', class_assignments: 'Phân công', weekly_reports: 'Nhận xét tuần', classes: 'Lớp', students: 'Học sinh', timetables: 'TKB', score_summaries: 'Chốt điểm', scoring_configs: 'Cấu hình', plans: 'Kế hoạch', contributions: 'Góp ý', evidence: 'Minh chứng', inspections: 'Lượt kiểm tra', self_reports: 'Tự báo cáo' };
function Logs() {
  const { db, userName } = useApp();
  const [tb, setTb] = useState('');
  const [logs] = useLoad(() => db.list<AuditLog>('audit_logs', { ...(tb ? { eq: { table_name: tb } } : {}), order: ['created_at', false], limit: 300 }), [tb]);
  return (
    <Card title="Nhật ký thao tác (thêm, sửa, xóa, duyệt)" action={<select value={tb} onChange={e => setTb(e.target.value)}><option value="">Tất cả</option>{Object.entries(TABLE_VI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}>
      {!logs ? <Spinner /> : logs.length === 0 ? <Empty>Chưa có nhật ký.</Empty> : <div className="overflow-x-auto"><table className="tbl">
        <thead><tr><th>Thời gian</th><th>Người</th><th>Thao tác</th><th>Dữ liệu</th><th>Thay đổi</th></tr></thead>
        <tbody>{logs.map(l => { const o = (l.old_data ?? {}) as Record<string, unknown>; const n = (l.new_data ?? {}) as Record<string, unknown>;
          const diff = l.action === 'UPDATE' ? Object.keys(n).filter(k => JSON.stringify(o[k]) !== JSON.stringify(n[k]) && !['updated_at'].includes(k)).map(k => `${k}: ${String(o[k] ?? '')} → ${String(n[k] ?? '')}`).join('; ') : '';
          return <tr key={l.id}><td className="whitespace-nowrap text-xs">{viDateTime(l.created_at)}</td><td className="text-xs">{userName(l.user_id)}</td>
            <td><Badge tone={l.action === 'DELETE' ? 'red' : l.action === 'INSERT' ? 'green' : 'navy'}>{{ INSERT: 'Thêm', UPDATE: 'Sửa', DELETE: 'Xóa' }[l.action] ?? l.action}</Badge></td>
            <td className="text-xs">{TABLE_VI[l.table_name] ?? l.table_name}</td><td className="max-w-md truncate text-xs text-slate-500" title={diff}>{diff}</td></tr>; })}</tbody>
      </table></div>}
    </Card>
  );
}

function DataTools() {
  const { db, toast } = useApp();
  if (!(db instanceof LocalDb)) return (
    <Card title="Sao lưu & phục hồi">
      <p className="text-sm">Dữ liệu chính thức nằm trên Supabase. Sao lưu tự động hằng ngày theo gói Supabase; có thể tải bản sao lưu tại Supabase › Database › Backups. Dữ liệu thi đua đã khóa không bị xóa cứng; hết năm học, tạo năm học mới – năm cũ vẫn tra cứu được.</p>
    </Card>
  );
  return (
    <Card title="Dữ liệu chế độ dùng thử">
      <div className="flex flex-wrap gap-2">
        <Btn kind="outline" onClick={async () => toast(await saveFile(new Blob([db.exportAll()], { type: 'application/json' }), `doivienso_saoluu_${todayVN()}.json`))}><Download className="h-4 w-4" />Sao lưu (JSON)</Btn>
        <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold"><Upload className="h-4 w-4" />Khôi phục
          <input type="file" accept="application/json" className="hidden" onChange={async e => { const f = e.target.files?.[0]; if (!f || !confirm('Thay toàn bộ dữ liệu trên máy bằng bản sao lưu?')) return; db.importAll(await f.text()); location.reload(); }} /></label>
        <Btn kind="red" onClick={() => { if (confirm('Xóa toàn bộ dữ liệu trên máy và nạp lại dữ liệu mẫu?')) { db.resetDemo(buildDemoSeed as never); localStorage.removeItem('doivienso_session_v1'); location.reload(); } }}><RotateCcw className="h-4 w-4" />Đặt lại dữ liệu mẫu</Btn>
      </div>
      <p className="mt-3 text-xs text-slate-500">Cập nhật lúc {viDateTime(nowIso())}. Dữ liệu dùng thử chỉ nằm trên máy/trình duyệt này.</p>
    </Card>
  );
}

function ImportExcel() {
  return (
    <Card title="Nhập dữ liệu hàng loạt từ Excel (tất cả chức năng)">
      <p className="mb-3 text-sm text-slate-600">File mẫu đầy đủ gồm các trang: <b>Tài khoản, Lớp, Học sinh, Phân công, Thời khóa biểu, Môn học, Tiêu chí</b>, kèm hướng dẫn. Có thể nhập cùng lúc nhiều trang – tài khoản mới tạo trong file dùng được ngay ở các trang khác. Mỗi chức năng (Tài khoản, Lớp & học sinh, Thời khóa biểu) cũng có nút mẫu riêng.</p>
      <ExcelIO sheets={ALL_SHEETS} label="dữ liệu" />
    </Card>
  );
}
