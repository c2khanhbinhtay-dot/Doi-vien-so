import { useState } from 'react';
import { Server, UserPlus, LogIn, KeyRound } from 'lucide-react';
import { Seg } from '../components/ui';
import { useApp } from '../lib/app';
import { SCHOOL } from '../config';
import { Emblem } from '../components/Emblem';
import { Btn, Modal } from '../components/ui';
import { getServerConfig, setServerConfig } from '../lib/db';
import { DEMO_PASSWORD } from '../data/demoSeed';
import { bannerUrl, useUi } from '../lib/theme';

const DEMO = [
  ['tpt', 'Tổng phụ trách (Admin)'], ['ldt', 'Liên đội trưởng'], ['gv01', 'GVCN 6A + GVBM'],
  ['codo1', 'Cờ đỏ khối 6–7'], ['bcs6a', 'Ban cán sự 6A'],
];

export default function Login() {
  const { db, setSession, reloadCore } = useApp();
  const [u, setU] = useState(''); const [p, setP] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [signup, setSignup] = useState(false); const [server, setServer] = useState(false); const [forgot, setForgot] = useState(false);
  const ui = useUi(); const bg = bannerUrl(ui);

  const login = async (user = u, pass = p) => {
    setErr(''); setBusy(true);
    try { const s = await db.signIn(user, pass); setSession(s); await reloadCore(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="relative min-h-full overflow-hidden bg-doi-navy">
      {bg && (
        <div className="absolute right-0 top-0 h-[34vh] w-full md:h-[80vh] md:w-[58%]" aria-hidden>
          <img src={bg} alt="" className="h-full w-full object-cover object-[50%_62%]" />
          <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-doi-navy to-transparent" />
          <div className="absolute inset-y-0 left-0 hidden w-48 bg-gradient-to-r from-doi-navy to-transparent md:block" />
        </div>
      )}
      <div className="relative h-2 bg-doi-red" />
      <div className={`relative mx-auto flex max-w-md flex-col items-center px-5 pb-10 text-center text-white md:mx-0 md:ml-[6%] md:pt-14 ${bg ? 'pt-[26vh]' : 'pt-10'}`}>
        <Emblem size={96} />
        <p className="mt-4 text-sm font-normal tracking-wide">{SCHOOL.schoolName}</p>
        <p className="text-lg font-bold">{SCHOOL.unionName}</p>
        <p className="mt-1 text-xs text-white/70">{SCHOOL.systemName.toUpperCase()}</p>
        <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-doi-gold">{SCHOOL.appName}</h1>
        {ui.showSlogan && <p className="mt-1 text-sm text-white/90">{SCHOOL.slogan}</p>}
        <p className="mt-1 text-xs text-white/75">{SCHOOL.responsible}</p>

        <form onSubmit={e => { e.preventDefault(); login(); }} className="mt-8 w-full space-y-3 rounded-2xl bg-white p-5 text-left text-slate-800 shadow-xl">
          <label className="fld">Tên đăng nhập<input value={u} onChange={e => setU(e.target.value)} autoCapitalize="none" autoComplete="username" required /></label>
          <label className="fld">Mật khẩu<input type="password" value={p} onChange={e => setP(e.target.value)} autoComplete="current-password" required /></label>
          {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-doi-red">{err}</p>}
          <Btn kind="red" busy={busy} className="w-full"><LogIn className="h-4 w-4" />Đăng nhập</Btn>
          <div className="text-center"><button type="button" onClick={() => setForgot(true)} className="inline-flex items-center gap-1 text-sm font-medium text-doi-red hover:underline"><KeyRound className="h-4 w-4" />Quên mật khẩu?</button></div>
          <div className="flex justify-between text-sm">
            <button type="button" onClick={() => setSignup(true)} className="inline-flex items-center gap-1 text-doi-navy hover:underline"><UserPlus className="h-4 w-4" />Đăng ký tài khoản</button>
            <button type="button" onClick={() => setServer(true)} className="inline-flex items-center gap-1 text-slate-500 hover:underline"><Server className="h-4 w-4" />Máy chủ</button>
          </div>
        </form>

        {db.mode === 'local' && (
          <div className="mt-5 w-full rounded-2xl bg-white/10 p-4 text-left">
            <p className="text-sm font-semibold text-doi-gold">Chế độ dùng thử – dữ liệu mẫu lưu trên máy này</p>
            <p className="mb-3 text-xs text-white/75">Chọn nhanh một vai trò (mật khẩu {DEMO_PASSWORD}):</p>
            <div className="grid grid-cols-2 gap-2">
              {DEMO.map(([user, label]) => (
                <button key={user} onClick={() => login(user, DEMO_PASSWORD)} className="rounded-xl bg-white/10 px-3 py-2 text-left text-sm hover:bg-white/20">
                  <div className="font-semibold">{label}</div><div className="text-xs text-white/70">{user}</div>
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="mt-6 text-xs text-white/50">{db.mode === 'supabase' ? 'Đã kết nối máy chủ của trường' : 'Chưa kết nối máy chủ'}</p>
      </div>
      <SignupModal open={signup} onClose={() => setSignup(false)} />
      <ServerModal open={server} onClose={() => setServer(false)} />
      {forgot && <ForgotModal onClose={() => setForgot(false)} initialUser={u} />}
    </div>
  );
}

function SignupModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { db, toast } = useApp();
  const [f, setF] = useState({ name: '', user: '', pass: '', pass2: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const submit = async () => {
    setErr('');
    if (!/^[a-z0-9._]{3,30}$/.test(f.user.trim().toLowerCase())) return setErr('Tên đăng nhập 3–30 ký tự: chữ thường không dấu, số, dấu chấm, gạch dưới');
    if (f.pass.length < 6) return setErr('Mật khẩu tối thiểu 6 ký tự');
    if (f.pass !== f.pass2) return setErr('Mật khẩu nhập lại không khớp');
    if (f.name.trim().length < 3) return setErr('Nhập họ tên');
    setBusy(true);
    try { await db.signUp(f.user, f.pass, f.name.trim()); toast('Đã gửi đăng ký. Chờ Tổng phụ trách duyệt và phân vai trò.'); onClose(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Đăng ký tài khoản" footer={<><Btn kind="outline" onClick={onClose}>Hủy</Btn><Btn busy={busy} onClick={submit}>Gửi đăng ký</Btn></>}>
      <div className="space-y-3">
        <p className="text-sm text-slate-500">Mỗi người dùng một tài khoản riêng. Sau khi đăng ký, Tổng phụ trách Đội duyệt và phân quyền (GVCN, GVBM, Cờ đỏ, Ban cán sự…).</p>
        <label className="fld">Họ và tên<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
        <label className="fld">Tên đăng nhập<input value={f.user} onChange={e => setF({ ...f, user: e.target.value })} autoCapitalize="none" placeholder="vd: nguyenvanan" /></label>
        <label className="fld">Mật khẩu<input type="password" value={f.pass} onChange={e => setF({ ...f, pass: e.target.value })} /></label>
        <label className="fld">Nhập lại mật khẩu<input type="password" value={f.pass2} onChange={e => setF({ ...f, pass2: e.target.value })} /></label>
        {err && <p className="text-sm text-doi-red">{err}</p>}
      </div>
    </Modal>
  );
}

function ServerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const cur = getServerConfig();
  const [url, setUrl] = useState(cur?.url ?? ''); const [key, setKey] = useState(cur?.anonKey ?? '');
  const save = () => {
    if (!/^https:\/\/.+\.supabase\.co\/?$/.test(url.trim())) return alert('Địa chỉ phải có dạng https://xxxx.supabase.co');
    if (key.trim().length < 30) return alert('Khóa anon public chưa đúng');
    setServerConfig({ url: url.trim().replace(/\/$/, ''), anonKey: key.trim() }); location.reload();
  };
  return (
    <Modal open={open} onClose={onClose} title="Kết nối máy chủ Supabase của trường"
      footer={<>{cur && <Btn kind="outline" onClick={() => { setServerConfig(null); location.reload(); }}>Về chế độ dùng thử</Btn>}<Btn onClick={save}>Lưu & kết nối</Btn></>}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-500">Lấy tại Supabase › Project Settings › API. Chỉ dùng khóa <b>anon public</b>; tuyệt đối không nhập khóa service_role.</p>
        <label className="fld">Project URL<input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://xxxx.supabase.co" /></label>
        <label className="fld">Khóa anon public<textarea rows={3} value={key} onChange={e => setKey(e.target.value)} /></label>
      </div>
    </Modal>
  );
}

function ForgotModal({ onClose, initialUser }: { onClose: () => void; initialUser: string }) {
  const { db, toast } = useApp();
  const [mode, setMode] = useState<'code' | 'help'>('code');
  const [f, setF] = useState({ user: initialUser, code: '', p1: '', p2: '', phone: '', note: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [done, setDone] = useState('');
  const submit = async () => {
    setErr('');
    const user = f.user.trim().toLowerCase();
    if (user.length < 3) return setErr('Nhập tên đăng nhập');
    if (mode === 'code') {
      if (f.code.replace(/[^A-Za-z0-9]/g, '').length < 10) return setErr('Mã khôi phục gồm 10 ký tự (vd ABCDE-23456)');
      if (f.p1.length < 6) return setErr('Mật khẩu mới tối thiểu 6 ký tự');
      if (f.p1 !== f.p2) return setErr('Mật khẩu nhập lại không khớp');
    } else if (f.phone.replace(/\D/g, '').length < 9) return setErr('Nhập số điện thoại để Tổng phụ trách liên hệ');
    setBusy(true);
    try {
      if (mode === 'code') { await db.rpc('reset_password_with_code', { p_username: user, p_code: f.code, p_new_password: f.p1 }); setDone('Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới, rồi vào Tài khoản tạo mã khôi phục mới (mã cũ đã hết hiệu lực).'); toast('Đã đặt lại mật khẩu'); }
      else { await db.rpc('request_password_help', { p_username: user, p_phone: f.phone, p_note: f.note || null }); setDone('Đã gửi yêu cầu tới Tổng phụ trách Đội. Thầy/cô sẽ đặt lại mật khẩu và báo cho bạn qua số điện thoại đã nhập.'); }
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Quên mật khẩu" footer={done ? <Btn onClick={onClose}>Về đăng nhập</Btn> : <><Btn kind="outline" onClick={onClose}>Hủy</Btn><Btn busy={busy} onClick={submit}>{mode === 'code' ? 'Đặt lại mật khẩu' : 'Gửi yêu cầu'}</Btn></>}>
      {done ? <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{done}</p> : (
        <div className="space-y-3">
          <Seg value={mode} onChange={v => { setMode(v); setErr(''); }} options={[['code', 'Tôi có mã khôi phục'], ['help', 'Nhờ Tổng phụ trách']]} />
          <label className="fld">Tên đăng nhập<input value={f.user} autoCapitalize="none" onChange={e => setF({ ...f, user: e.target.value })} /></label>
          {mode === 'code' ? <>
            <label className="fld">Mã khôi phục<input value={f.code} autoCapitalize="characters" placeholder="ABCDE-23456" onChange={e => setF({ ...f, code: e.target.value.toUpperCase() })} /></label>
            <label className="fld">Mật khẩu mới<input type="password" value={f.p1} onChange={e => setF({ ...f, p1: e.target.value })} autoComplete="new-password" /></label>
            <label className="fld">Nhập lại mật khẩu mới<input type="password" value={f.p2} onChange={e => setF({ ...f, p2: e.target.value })} autoComplete="new-password" /></label>
            <p className="text-xs text-slate-500">Mã khôi phục do bạn tạo trong mục <b>Tài khoản</b> khi còn đăng nhập được. Mỗi mã dùng một lần. Chưa có mã? Chọn “Nhờ Tổng phụ trách”.</p>
          </> : <>
            <label className="fld">Số điện thoại liên hệ<input inputMode="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
            <label className="fld">Ghi chú (không bắt buộc)<input value={f.note} placeholder="vd: GV Toán lớp 7B" onChange={e => setF({ ...f, note: e.target.value })} /></label>
            <p className="text-xs text-slate-500">Yêu cầu được gửi vào mục Thông báo của Tổng phụ trách Đội. Thầy/cô kiểm tra rồi đặt lại mật khẩu cho bạn.</p>
          </>}
          {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-doi-red">{err}</p>}
        </div>
      )}
    </Modal>
  );
}
