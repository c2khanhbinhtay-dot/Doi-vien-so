import { useMemo, useState } from 'react';
import { Upload, CalendarRange, AlertTriangle, CheckCircle2, Sun, Moon, FileSpreadsheet } from 'lucide-react';
import { useApp } from '../lib/app';
import { Btn, Card, Modal, Badge } from './ui';
import { parseGridFiles, applyGrid, defaultFrom, exportGrid, suggestUsername, aliasKey, aliasesOf, downloadTkbTemplate, NO_GRADE_SUBJECTS, type GridParse } from '../lib/tkbGrid';
import type { Profile } from '../types';

const NEW = '__new__';

/** Nhập / xuất Thời khóa biểu theo mẫu của trường (file Sáng, file Chiều) */
const warn = (m: string) => /^Cảnh báo/.test(m);
const SKIP = '__skip__';
export function TkbGridCard({ onDone, classId }: { onDone?: () => void; classId?: string }) {
  const { db, core, reloadCore, toast } = useApp();
  const one = classId ? core.classes.find(c => c.id === classId) : undefined; const classMode = !!classId;
  const [busy, setBusy] = useState<string | null>(null);
  const [g, setG] = useState<GridParse | null>(null);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [newInfo, setNewInfo] = useState<Record<string, { name: string; user: string }>>({});
  const [pw, setPw] = useState('123456');
  const [from, setFrom] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const teachers = useMemo(() => [...core.profiles].filter(p => p.status === 'active').sort((a, b) => a.full_name.split(' ').pop()!.localeCompare(b.full_name.split(' ').pop()!, 'vi')), [core.profiles]);

  const open = async (files: File[]) => {
    setBusy('parse'); setLog([]);
    try {
      const r = await parseGridFiles(files, core, { onlyClass: one?.class_name });
      const taken = new Set(core.profiles.map(p => p.username));
      const p0: Record<string, string> = {}; const n0: Record<string, { name: string; user: string }> = {};
      r.aliases.forEach(a => { p0[a.key] = a.profileId ?? (classMode ? SKIP : NEW); n0[a.key] = { name: a.alias, user: suggestUsername(a.alias, taken) }; });
      setPick(p0); setNewInfo(n0); setFrom(defaultFrom(r)); setG(r);
    } catch (e) { toast('Không đọc được file: ' + (e as Error).message, 'err'); }
    finally { setBusy(null); }
  };
  const run = async () => {
    if (!g) return;
    const lines: string[] = []; const say = (l: string) => { lines.push(l); setLog([...lines]); };
    setBusy('apply');
    try {
      if (pw.length < 6 && Object.values(pick).includes(NEW)) throw new Error('Mật khẩu ban đầu tối thiểu 6 ký tự');
      const map = new Map<string, string>(); let created = 0, linked = 0;
      for (const a of g.aliases) {
        let pid = pick[a.key];
        if (!pid || pid === SKIP) continue;
        if (classMode) { map.set(a.key, pid); continue; }
        if (pid === NEW) {
          const ni = newInfo[a.key];
          pid = await db.rpc<string>('admin_create_user', { p_username: ni.user, p_password: pw, p_full_name: ni.name.trim() || a.alias, p_roles: ['gvbm'], p_phone: null });
          await db.update<Profile>('profiles', pid, { short_name: a.alias }); created++;
        } else {
          const p = core.profiles.find(x => x.id === pid)!;
          if (!aliasesOf(p).some(x => aliasKey(x) === a.key)) { await db.update<Profile>('profiles', pid, { short_name: [...aliasesOf(p), a.alias].join(', ') }); linked++; }
        }
        map.set(a.key, pid);
      }
      if (created) say(`Tạo ${created} tài khoản giáo viên mới (mật khẩu ban đầu: như đã nhập)`);
      if (linked) say(`Ghép ${linked} tên TKB vào tài khoản có sẵn`);
      await applyGrid(db, core, g, map, from, say, { classMode });
      if (skipped > 0) say(`Bỏ qua ${skipped} tiết có lỗi hoặc chưa ghép giáo viên – có thể nhập bổ sung sau`);
      await reloadCore(); toast('Đã nhập thời khóa biểu'); setG(null); onDone?.();
    } catch (e) { say('DỪNG: ' + (e as Error).message); toast((e as Error).message, 'err'); }
    finally { setBusy(null); }
  };
  const tpl = async (key: string, withData: boolean) => { setBusy(key); try { toast(await downloadTkbTemplate(core, db, { classId, withData })); } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(null); } };
  const ex = async (s: 'sang' | 'chieu') => { setBusy(s); try { toast(await exportGrid(core, db, s)); } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(null); } };

  const missingSubj = g && classMode ? [...new Set(g.lessons.map(l => l.subject))].filter(n => !core.subjects.some(s => s.subject_name.toLowerCase() === n.toLowerCase())) : [];
  const okLesson = (l: GridParse['lessons'][number]) => { const v = pick[aliasKey(l.alias)]; return !!v && v !== SKIP && !missingSubj.includes(l.subject); };
  const importable = g ? g.lessons.filter(okLesson).length : 0;
  const skipped = g ? g.lessons.length - importable : 0;
  const badCells = g ? g.issues.filter(i => i.cell && !warn(i.msg)).length : 0;
  return (
    <Card className="mb-4" title={<span className="flex items-center gap-2"><CalendarRange className="h-4 w-4" />{classMode ? `Nhập thời khóa biểu lớp ${one?.class_name ?? ''}` : 'Thời khóa biểu theo mẫu của trường'}</span>}>
      {classMode ? <p className="mb-3 text-sm text-slate-600">Tải mẫu, điền mỗi ô theo dạng <b>“Môn - Tên GV”</b> (ví dụ <b>Toán - An</b>), rồi nhập lại. Mẫu có 2 trang <b>Sáng</b> và <b>Chiều</b>; ô trống hoặc “x” là không có tiết. Chỉ nhập được thời khóa biểu của lớp mình chủ nhiệm; TKB mới thay TKB cũ của lớp từ ngày áp dụng.</p> : <p className="mb-3 text-sm text-slate-600">Dùng đúng file TKB trường đang làm (dạng bảng: hàng là Thứ – Tiết, cột là lớp, ô ghi “Môn - Tên GV”). Chọn cùng lúc file <b>Buổi sáng</b> (khối 7, 9) và <b>Buổi chiều</b> (khối 6, 8). Ô “x” là không có tiết; SHDC, SHL được lưu nhưng không chấm sổ TDTH. Chưa có file của trường thì tải <b>Mẫu toàn trường</b> bên dưới (ô ghi “Môn - Tên GV”, ví dụ Toán - An).</p>}
      <div className="flex flex-wrap gap-2">
        <label className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-doi-navy px-4 text-sm font-semibold text-white hover:brightness-110 ${busy === 'parse' ? 'opacity-60' : ''}`}>
          <Upload className="h-4 w-4" />{busy === 'parse' ? 'Đang đọc…' : classMode ? 'Nhập TKB từ Excel' : 'Nhập TKB (chọn file Sáng và/hoặc Chiều)'}
          <input type="file" multiple accept=".xlsx" className="hidden" onChange={e => { const f = Array.from(e.target.files ?? []); if (f.length) open(f); e.target.value = ''; }} />
        </label>
        <Btn kind="outline" busy={busy === 'tplData'} onClick={() => tpl('tplData', true)}><FileSpreadsheet className="h-4 w-4 text-emerald-600" />{classMode ? 'Tải mẫu (điền sẵn TKB hiện tại)' : 'Mẫu toàn trường (điền sẵn)'}</Btn>
        <Btn kind="outline" busy={busy === 'tplBlank'} onClick={() => tpl('tplBlank', false)}><FileSpreadsheet className="h-4 w-4 text-slate-500" />{classMode ? 'Tải mẫu trống' : 'Mẫu toàn trường (trống)'}</Btn>
        {!classMode && <>
        <Btn kind="outline" busy={busy === 'sang'} onClick={() => ex('sang')}><Sun className="h-4 w-4 text-amber-500" />Xuất TKB buổi sáng</Btn>
        <Btn kind="outline" busy={busy === 'chieu'} onClick={() => ex('chieu')}><Moon className="h-4 w-4 text-indigo-500" />Xuất TKB buổi chiều</Btn></>}
      </div>
      {(g || log.length > 0) && (
        <Modal open wide onClose={() => { setG(null); setLog([]); }} title="Nhập thời khóa biểu"
          footer={g ? <><Btn kind="outline" onClick={() => setG(null)}>Hủy</Btn><Btn kind="green" busy={busy === 'apply'} disabled={!importable} onClick={run}><CheckCircle2 className="h-4 w-4" />{skipped || badCells ? `Vẫn nhập ${importable} tiết` : `Nhập ${importable} tiết`}</Btn></> : <Btn kind="outline" onClick={() => setLog([])}>Đóng</Btn>}>
          {g && <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2">{g.files.map(f => (
              <div key={f.name} className="rounded-xl bg-doi-sky p-3 text-sm">
                <div className="font-semibold text-doi-navy">{f.session === 'sang' ? 'Buổi sáng' : 'Buổi chiều'} • {f.classes.length} lớp</div>
                <div className="text-slate-600">{f.classes.join(', ')}</div>
                <div className="text-xs text-slate-500">{f.name}{f.fromDate ? ` • file ghi áp dụng từ ${f.fromDate.split('-').reverse().join('/')}` : ''}</div>
              </div>))}</div>
            <div className="text-sm">Tổng <b>{g.lessons.length}</b> tiết; không chấm sổ TDTH: <b>{g.lessons.filter(l => NO_GRADE_SUBJECTS.includes(l.subject)).length}</b> tiết (SHDC, SHL). Môn: {[...new Set(g.lessons.map(l => l.subject))].join(', ')}.</div>
            {missingSubj.length > 0 && <p className="rounded-xl bg-red-50 p-3 text-sm text-doi-red">Môn chưa có trong danh mục: <b>{missingSubj.join(', ')}</b>. Các tiết môn này sẽ <b>bỏ qua</b>; sửa lại tên môn trong file (xem trang HuongDan) hoặc nhờ Tổng phụ trách thêm môn rồi nhập bổ sung.</p>}
            {(skipped > 0 || badCells > 0) && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><b>Vẫn nhập được:</b> {importable} tiết hợp lệ sẽ được nhập.{badCells > 0 && ` ${badCells} ô lỗi`}{badCells > 0 && skipped > 0 && ' và'}{skipped > 0 && ` ${skipped} tiết chưa ghép giáo viên/môn`} sẽ bỏ qua – các ô đó để trống trong TKB, sửa file rồi nhập lại hoặc sửa tay ở bảng TKB.</p>}
            <label className="fld max-w-xs">Áp dụng từ ngày (bắt đầu chấm sổ TDTH)<input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
            {g.issues.length > 0 && <div className="max-h-40 overflow-y-auto rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
              <p className="mb-1 flex items-center gap-1 font-semibold text-amber-800"><AlertTriangle className="h-4 w-4" />Cảnh báo ({g.issues.length}) – không chặn việc nhập</p>
              <ul className="space-y-0.5">{g.issues.map((i, k) => <li key={k} className={warn(i.msg) ? 'text-slate-700' : 'text-amber-900'}>{i.cell && <b>{i.cell}: </b>}{i.msg}</li>)}</ul>
            </div>}
            <div>
              <p className="mb-2 text-sm font-semibold text-doi-navy">Ghép tên giáo viên trên TKB với tài khoản ({g.aliases.filter(a => pick[a.key] && pick[a.key] !== NEW && pick[a.key] !== SKIP).length}/{g.aliases.length} đã ghép)</p>
              <div className="max-h-80 overflow-y-auto rounded-xl border"><table className="tbl">
                <thead><tr><th>Tên trên TKB</th><th className="num">Số tiết</th><th>Tài khoản</th></tr></thead>
                <tbody>{g.aliases.map(a => (
                  <tr key={a.key} className={pick[a.key] === NEW ? 'bg-amber-50/60' : pick[a.key] === SKIP || !pick[a.key] ? 'bg-red-50/60' : ''}>
                    <td className="font-semibold">{a.alias}</td><td className="num">{a.count}</td>
                    <td>
                      <select className="w-full py-1 text-sm" value={pick[a.key] ?? ''} onChange={e => setPick({ ...pick, [a.key]: e.target.value })}>
                        <option value={SKIP}>— Bỏ qua các tiết này —</option>{!classMode && <option value={NEW}>＋ Tạo tài khoản mới</option>}
                        {teachers.map(t => <option key={t.id} value={t.id}>{t.full_name} ({t.username}){t.short_name ? ` – ${t.short_name}` : ''}</option>)}
                      </select>
                      {pick[a.key] === NEW && <div className="mt-1 grid grid-cols-2 gap-1">
                        <input className="py-1 text-sm" placeholder="Họ và tên" value={newInfo[a.key]?.name ?? ''} onChange={e => setNewInfo({ ...newInfo, [a.key]: { ...newInfo[a.key], name: e.target.value } })} />
                        <input className="py-1 text-sm" placeholder="Tên đăng nhập" value={newInfo[a.key]?.user ?? ''} onChange={e => setNewInfo({ ...newInfo, [a.key]: { ...newInfo[a.key], user: e.target.value.toLowerCase() } })} />
                      </div>}
                    </td>
                  </tr>))}</tbody>
              </table></div>
              {Object.values(pick).includes(NEW) && <div className="mt-2 flex flex-wrap items-end gap-3 text-sm">
                <Badge tone="gold">{Object.values(pick).filter(v => v === NEW).length} tài khoản sẽ được tạo mới</Badge>
                <label className="fld">Mật khẩu ban đầu chung<input value={pw} onChange={e => setPw(e.target.value)} className="w-36" /></label>
                <span className="text-xs text-slate-500">Nên sửa “Họ và tên” đầy đủ; giáo viên đổi mật khẩu sau lần đăng nhập đầu.</span>
              </div>}
              <p className="mt-2 text-xs text-slate-500">{classMode ? 'App tự ghép theo “Tên trong TKB” của tài khoản hoặc theo tên gọi. Không thấy giáo viên trong danh sách? Nhờ Tổng phụ trách tạo tài khoản hoặc ghi “Tên trong TKB” cho thầy cô đó.' : 'App tự ghép theo “Tên trong TKB” của tài khoản, hoặc theo tên gọi (chữ cuối họ tên) nếu chỉ có một người trùng. Tên đã ghép được lưu lại, lần sau nhập TKB không phải chọn nữa.'}</p>
            </div>
          </div>}
          {log.length > 0 && <ul className="mt-3 space-y-1 rounded-xl bg-slate-50 p-3 text-sm">{log.map((l, i) => <li key={i} className={l.startsWith('DỪNG') ? 'text-doi-red' : ''}>{l.startsWith('DỪNG') ? '✗' : '✓'} {l}</li>)}</ul>}
        </Modal>
      )}
    </Card>
  );
}

/** Danh sách môn học: bật/tắt chấm sổ TDTH */
export function SubjectsCard() {
  const { db, core, reloadCore, toast } = useApp();
  const [name, setName] = useState('');
  return (
    <Card className="mt-4" title={`Môn học (${core.subjects.length})`}>
      <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">{core.subjects.map(s => (
        <label key={s.id} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
          <span>{s.subject_name}</span>
          <span className="flex items-center gap-1 text-xs text-slate-500"><input type="checkbox" checked={s.graded !== false} onChange={async e => { try { await db.update('subjects', s.id, { graded: e.target.checked }); await reloadCore(); } catch (er) { toast((er as Error).message, 'err'); } }} />chấm TDTH</span>
        </label>))}</div>
      <div className="mt-3 flex gap-2"><input className="flex-1" placeholder="Thêm môn…" value={name} onChange={e => setName(e.target.value)} />
        <Btn onClick={async () => { if (!name.trim()) return; try { await db.insert('subjects', { subject_name: name.trim(), graded: true }); setName(''); await reloadCore(); } catch (e) { toast((e as Error).message, 'err'); } }}>Thêm</Btn></div>
      <p className="mt-2 text-xs text-slate-500">Bỏ chọn “chấm TDTH” cho các tiết không chấm điểm sổ theo dõi tiết học (vd Sinh hoạt dưới cờ, Sinh hoạt lớp).</p>
    </Card>
  );
}
