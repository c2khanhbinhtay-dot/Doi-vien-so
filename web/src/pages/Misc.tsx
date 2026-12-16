import { useState } from 'react';
import { ClipboardList, CalendarDays, MessageSquareText, Bell, UserCircle, Plus, Trash2 } from 'lucide-react';
import { useApp, useLoad } from '../lib/app';
import { Btn, Card, Empty, Modal, PageHead, Spinner, StatusBadge, Badge, Seg } from '../components/ui';
import { todayVN, viDate, viDateTime } from '../lib/dates';
import { THEMES, setUi, resetUi, useUi, bannerUrl, hexOf, type FontSize } from '../lib/theme';
import { compressImage } from '../lib/db';
import { Palette, Check, RotateCcw, BellRing, KeyRound, Copy } from 'lucide-react';
import { sysNoticeEnabled, setSysNotice } from '../lib/notices';
import { remindEnabled, setRemindEnabled, setupReminders } from '../lib/reminders';
import { ROLE_LABEL, type Contribution, type Notification, type Plan, type SelfReport as SR } from '../types';

const SR_TYPES: Record<SR['report_type'], string> = { nenep: 'Tự chấm nề nếp', vesinh: 'Báo cáo vệ sinh', trucnhat: 'Báo cáo trực nhật', hoatdong: 'Báo cáo hoạt động lớp', dexuat: 'Đề xuất phong trào' };

export function SelfReportPage() {
  const { db, myClassIds, session, has, toast, className, userName } = useApp();
  const ids = myClassIds('gvcn', 'bcs');
  const [f, setF] = useState({ class_id: ids[0] ?? '', report_type: 'nenep' as SR['report_type'], content: '', self_score: '' });
  const [busy, setBusy] = useState(false);
  const [list, reload] = useLoad(() => db.list<SR>('self_reports', { in: { class_id: ids }, order: ['created_at', false], limit: 100 }), [ids.join()]);
  const submit = async () => {
    if (f.content.trim().length < 5) return toast('Nhập nội dung báo cáo', 'err');
    setBusy(true);
    try {
      await db.insert('self_reports', { class_id: f.class_id, report_type: f.report_type, content: f.content.trim(), self_score: f.self_score ? Number(f.self_score) : null, report_date: todayVN(), created_by: session!.profile.id, status: 'submitted' });
      setF({ ...f, content: '', self_score: '' }); toast('Đã gửi báo cáo tự đánh giá'); reload();
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  return (
    <div>
      <PageHead title="Tự báo cáo của lớp" sub="Dữ liệu tự đánh giá – tách riêng, không thay thế điểm chính thức của cờ đỏ và giáo viên" icon={<ClipboardList className="h-5 w-5" />} />
      {has('bcs') && (
        <Card className="mb-4" title="Gửi báo cáo">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="fld">Lớp<select value={f.class_id} onChange={e => setF({ ...f, class_id: e.target.value })}>{ids.map(i => <option key={i} value={i}>{className(i)}</option>)}</select></label>
            <label className="fld">Loại<select value={f.report_type} onChange={e => setF({ ...f, report_type: e.target.value as SR['report_type'] })}>{Object.entries(SR_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            {f.report_type === 'nenep' && <label className="fld">Điểm tự chấm<input inputMode="decimal" value={f.self_score} onChange={e => setF({ ...f, self_score: e.target.value })} placeholder="vd 95" /></label>}
          </div>
          <label className="fld mt-3">Nội dung<textarea rows={3} value={f.content} onChange={e => setF({ ...f, content: e.target.value })} /></label>
          <div className="mt-3 flex justify-end"><Btn busy={busy} onClick={submit}>Gửi báo cáo</Btn></div>
        </Card>
      )}
      {!list ? <Spinner /> : list.length === 0 ? <Empty>Chưa có báo cáo.</Empty> : (
        <div className="space-y-2">{list.map(r => (
          <Card key={r.id}>
            <div className="flex flex-wrap items-center gap-2 text-sm"><b className="text-doi-navy">Lớp {className(r.class_id)}</b><Badge tone="navy">{SR_TYPES[r.report_type]}</Badge>{r.self_score !== null && <Badge tone="gold">Tự chấm {r.self_score}</Badge>}<span className="ml-auto text-xs text-slate-500">{userName(r.created_by)} • {viDate(r.report_date)}</span></div>
            <p className="mt-2 whitespace-pre-line text-[15px]">{r.content}</p>
            {has('admin', 'gvcn', 'ldt') && r.status === 'submitted' && <div className="mt-2 text-right"><Btn kind="ghost" onClick={async () => { await db.update('self_reports', r.id, { status: 'seen' }); reload(); }}>Đánh dấu đã xem</Btn></div>}
          </Card>))}</div>
      )}
    </div>
  );
}

export function PlansPage() {
  const { db, has, session, toast } = useApp();
  const can = has('admin', 'ldt');
  const [edit, setEdit] = useState<Partial<Plan> | null>(null);
  const [list, reload] = useLoad(() => db.list<Plan>('plans', { order: ['start_date', false] }), []);
  const save = async () => {
    if (!edit?.title || !edit.start_date) return toast('Nhập tên và ngày bắt đầu', 'err');
    try {
      const row = { title: edit.title, start_date: edit.start_date, end_date: edit.end_date || null, content: edit.content || null, owner_name: edit.owner_name || null, progress: Number(edit.progress ?? 0) };
      if (edit.id) await db.update('plans', edit.id, row); else await db.insert('plans', { ...row, created_by: session!.profile.id });
      setEdit(null); reload(); toast('Đã lưu kế hoạch');
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  return (
    <div>
      <PageHead title="Kế hoạch công tác Đội" sub="Kế hoạch tuần/tháng của Liên đội" icon={<CalendarDays className="h-5 w-5" />} action={can && <Btn kind="red" onClick={() => setEdit({ start_date: todayVN(), progress: 0 })}><Plus className="h-4 w-4" />Thêm kế hoạch</Btn>} />
      {!list ? <Spinner /> : list.length === 0 ? <Empty>Chưa có kế hoạch.</Empty> : (
        <div className="grid gap-3 md:grid-cols-2">{list.map(p => (
          <Card key={p.id}>
            <div className="flex items-start justify-between gap-2"><h3 className="font-semibold text-doi-navy">{p.title}</h3>{can && <Btn kind="ghost" className="min-h-8 px-2" onClick={() => setEdit(p)}>Sửa</Btn>}</div>
            <p className="text-xs text-slate-500">{viDate(p.start_date)}{p.end_date ? ` – ${viDate(p.end_date)}` : ''}{p.owner_name ? ` • ${p.owner_name}` : ''}</p>
            {p.content && <p className="mt-2 whitespace-pre-line text-sm">{p.content}</p>}
            <div className="mt-3 h-2 rounded-full bg-slate-100"><div className={`h-2 rounded-full ${p.progress >= 100 ? 'bg-doi-green' : 'bg-doi-red'}`} style={{ width: `${Math.min(100, p.progress)}%` }} /></div>
            <p className="mt-1 text-right text-xs text-slate-500">Tiến độ {p.progress}%</p>
          </Card>))}</div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Sửa kế hoạch' : 'Thêm kế hoạch'}
        footer={<>{edit?.id && <Btn kind="outline" onClick={async () => { if (confirm('Xóa kế hoạch?')) { await db.remove('plans', edit.id!); setEdit(null); reload(); } }}><Trash2 className="h-4 w-4" /></Btn>}<Btn onClick={save}>Lưu</Btn></>}>
        {edit && <div className="space-y-3">
          <label className="fld">Tên kế hoạch<input value={edit.title ?? ''} onChange={e => setEdit({ ...edit, title: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-3"><label className="fld">Từ ngày<input type="date" value={edit.start_date ?? ''} onChange={e => setEdit({ ...edit, start_date: e.target.value })} /></label><label className="fld">Đến ngày<input type="date" value={edit.end_date ?? ''} onChange={e => setEdit({ ...edit, end_date: e.target.value })} /></label></div>
          <label className="fld">Người/bộ phận phụ trách<input value={edit.owner_name ?? ''} onChange={e => setEdit({ ...edit, owner_name: e.target.value })} /></label>
          <label className="fld">Nội dung<textarea rows={4} value={edit.content ?? ''} onChange={e => setEdit({ ...edit, content: e.target.value })} /></label>
          <p className="rounded-lg bg-doi-sky px-3 py-2 text-xs text-doi-navy">{edit.id ? 'Khi đổi tên, thời gian, người phụ trách hoặc nội dung, app gửi thông báo cập nhật tới mọi tài khoản (chỉ đổi tiến độ thì không báo).' : 'Khi lưu, app gửi thông báo kế hoạch mới tới mọi tài khoản đang hoạt động.'}</p>
          <label className="fld">Tiến độ: {edit.progress ?? 0}%<input type="range" min={0} max={100} step={10} value={edit.progress ?? 0} onChange={e => setEdit({ ...edit, progress: Number(e.target.value) })} className="p-0" /></label>
        </div>}
      </Modal>
    </div>
  );
}

const CATS = ['Tiêu chí thi đua', 'Phần mềm', 'Hoạt động Đội', 'Khác'];
export function FeedbackPage() {
  const { db, has, session, toast, userName } = useApp();
  const [f, setF] = useState({ content: '', category: CATS[0] });
  const [resp, setResp] = useState<Record<string, string>>({});
  const [list, reload] = useLoad(() => has('admin') ? db.list<Contribution>('contributions', { order: ['created_at', false] }) : db.list<Contribution>('contributions', { eq: { created_by: session!.profile.id }, order: ['created_at', false] }), []);
  const send = async () => {
    if (f.content.trim().length < 5) return toast('Nhập nội dung góp ý', 'err');
    await db.insert('contributions', { content: f.content.trim(), category: f.category, status: 'new', response: null, created_by: session!.profile.id });
    setF({ ...f, content: '' }); toast('Cảm ơn bạn đã góp ý!'); reload();
  };
  return (
    <div>
      <PageHead title="Góp ý" sub="Mọi tài khoản đều có thể góp ý tiêu chí thi đua và phần mềm. Góp ý mới được báo tới Tổng phụ trách Đội; khi có phản hồi, người gửi nhận thông báo." icon={<MessageSquareText className="h-5 w-5" />} />
      <Card className="mb-4">
        <div className="flex flex-wrap gap-2">{CATS.map(c => <button key={c} onClick={() => setF({ ...f, category: c })} className={`rounded-full border px-3 py-1 text-sm ${f.category === c ? 'border-doi-navy bg-doi-navy text-white' : 'bg-white'}`}>{c}</button>)}</div>
        <textarea className="mt-3 w-full" rows={3} value={f.content} onChange={e => setF({ ...f, content: e.target.value })} placeholder="Nội dung góp ý…" />
        <div className="mt-2 flex justify-end"><Btn onClick={send}>Gửi góp ý</Btn></div>
      </Card>
      {!list ? <Spinner /> : list.length === 0 ? <Empty>Chưa có góp ý.</Empty> : (
        <div className="space-y-2">{list.map(c => (
          <Card key={c.id}>
            <div className="flex flex-wrap items-center gap-2 text-sm"><Badge tone="navy">{c.category}</Badge><StatusBadge s={c.status === 'done' ? 'approved' : 'pending'} label={{ new: 'Mới', processing: 'Đang xử lý', done: 'Đã phản hồi' }[c.status]} /><span className="ml-auto text-xs text-slate-500">{has('admin') && `${userName(c.created_by)} • `}{viDateTime(c.created_at)}</span></div>
            <p className="mt-2 text-[15px]">{c.content}</p>
            {c.response && <p className="mt-2 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">Phản hồi: {c.response}</p>}
            {has('admin') && c.status !== 'done' && <div className="mt-2 flex gap-2"><input className="flex-1" placeholder="Phản hồi…" value={resp[c.id] ?? ''} onChange={e => setResp({ ...resp, [c.id]: e.target.value })} /><Btn kind="green" onClick={async () => { await db.update('contributions', c.id, { response: resp[c.id], status: 'done' }); reload(); }}>Trả lời</Btn></div>}
          </Card>))}</div>
      )}
    </div>
  );
}

export function NotificationsPage({ onRead }: { onRead: () => void }) {
  const { db, session, toast } = useApp();
  const [sys, setSys] = useState(sysNoticeEnabled());
  const [list, reload] = useLoad(() => db.list<Notification>('notifications', { eq: { user_id: session!.profile.id }, order: ['created_at', false], limit: 100 }), []);
  const readAll = async () => { for (const n of (list ?? []).filter(x => !x.is_read)) await db.update('notifications', n.id, { is_read: true }); onRead(); reload(); };
  return (
    <div>
      <PageHead title="Thông báo" icon={<Bell className="h-5 w-5" />} action={list?.some(n => !n.is_read) && <Btn kind="outline" onClick={readAll}>Đánh dấu đã đọc tất cả</Btn>} />
      <label className="mb-3 flex items-start gap-2 rounded-xl bg-doi-sky px-3 py-2 text-sm text-doi-navy"><input type="checkbox" className="mt-1" checked={sys} onChange={async e => { const on = e.target.checked; setSys(on); toast(await setSysNotice(on)); }} /><span>Báo ra màn hình điện thoại / máy tính khi có thông báo mới (kế hoạch công tác Đội, góp ý, giải trình…)</span></label>
      {!list ? <Spinner /> : list.length === 0 ? <Empty>Không có thông báo.</Empty> : (
        <Card><ul className="divide-y">{list.map(n => (
          <li key={n.id} className={`flex gap-3 py-3 ${n.is_read ? 'opacity-60' : ''}`}>
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.is_read ? 'bg-slate-300' : 'bg-doi-red'}`} />
            <div><p className="font-medium">{n.title}</p>{n.body && <p className="text-sm text-slate-600">{n.body}</p>}<p className="text-xs text-slate-400">{viDateTime(n.created_at)}</p></div>
          </li>))}</ul></Card>
      )}
    </div>
  );
}

export function AccountPage() {
  const { db, session, setSession, toast, core } = useApp();
  const [pw, setPw] = useState({ a: '', b: '' });
  const p = session!.profile;
  const assigned = core.assignments.filter(a => a.user_id === p.id);
  return (
    <div>
      <PageHead title="Tài khoản" icon={<UserCircle className="h-5 w-5" />} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Thông tin">
          <dl className="space-y-2 text-sm">
            <div><dt className="text-slate-500">Họ tên</dt><dd className="font-semibold">{p.full_name}</dd></div>
            <div><dt className="text-slate-500">Tên đăng nhập</dt><dd>{p.username}</dd></div>
            <div><dt className="text-slate-500">Vai trò</dt><dd>{session!.roles.map(r => ROLE_LABEL[r]).join(', ') || '—'}</dd></div>
            <div><dt className="text-slate-500">Phân công</dt><dd>{assigned.map(a => `${{ gvcn: 'Chủ nhiệm', gvbm: 'Dạy', codo: 'Trực', bcs: 'BCS' }[a.assignment_type]} ${core.classes.find(c => c.id === a.class_id)?.class_name}`).join(', ') || '—'}</dd></div>
            <div><dt className="text-slate-500">Chế độ dữ liệu</dt><dd>{db.mode === 'supabase' ? 'Máy chủ Supabase của trường' : 'Dùng thử trên máy này'}</dd></div>
          </dl>
          <Btn kind="outline" className="mt-4" onClick={async () => { await db.signOut(); setSession(null); }}>Đăng xuất</Btn>
        </Card>
        <RecoveryCard />
        {session!.roles.includes('gvbm') && <RemindCard />}
        <UiCard />
        <Card title="Đổi mật khẩu">
          <div className="space-y-3">
            <label className="fld">Mật khẩu mới<input type="password" value={pw.a} onChange={e => setPw({ ...pw, a: e.target.value })} /></label>
            <label className="fld">Nhập lại<input type="password" value={pw.b} onChange={e => setPw({ ...pw, b: e.target.value })} /></label>
            <Btn onClick={async () => {
              if (pw.a.length < 6) return toast('Tối thiểu 6 ký tự', 'err'); if (pw.a !== pw.b) return toast('Không khớp', 'err');
              try { await db.changePassword(pw.a); setPw({ a: '', b: '' }); toast('Đã đổi mật khẩu'); } catch (e) { toast((e as Error).message, 'err'); }
            }}>Đổi mật khẩu</Btn>
          </div>
        </Card>
      </div>
    </div>
  );
}

function UiCard() {
  const ui = useUi(); const { toast } = useApp();
  const sizes: [FontSize, string][] = [['sm', 'Nhỏ'], ['md', 'Vừa'], ['lg', 'Lớn'], ['xl', 'Rất lớn']];
  const bg = bannerUrl(ui, true);
  return (
    <Card className="md:col-span-2" title={<span className="flex items-center gap-2"><Palette className="h-4 w-4" />Tùy biến giao diện (trên máy này)</span>}
      action={<Btn kind="ghost" onClick={() => { resetUi(); toast('Đã về giao diện mặc định'); }}><RotateCcw className="h-4 w-4" />Mặc định</Btn>}>
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-sm font-medium text-slate-600">Màu chủ đạo</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {THEMES.map(t => (
              <button key={t.id} onClick={() => setUi({ theme: t.id })} className={`flex items-center gap-2 rounded-xl border p-2 text-left text-sm ${ui.theme === t.id ? 'border-doi-navy ring-2 ring-doi-navy/20' : 'border-slate-200'}`}>
                <span className="flex overflow-hidden rounded-lg">{[t.navy, t.red, t.gold].map(c => <span key={c} className="h-7 w-4" style={{ background: hexOf(c) }} />)}</span>
                <span className="flex-1 leading-tight">{t.name}</span>{ui.theme === t.id && <Check className="h-4 w-4 text-doi-navy" />}
              </button>))}
          </div>
          <p className="mb-2 mt-4 text-sm font-medium text-slate-600">Cỡ chữ</p>
          <Seg value={ui.fontSize} onChange={v => setUi({ fontSize: v })} options={sizes} />
          <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={ui.showSlogan} onChange={e => setUi({ showSlogan: e.target.checked })} />Hiện khẩu hiệu “Rèn đức – Luyện tài – Đoàn kết – Chăm ngoan”</label>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-slate-600">Ảnh nền màn hình đăng nhập và trang chủ</p>
          <Seg value={ui.banner} onChange={v => setUi({ banner: v })} options={[['truong', 'Ảnh trường'], ['custom', 'Ảnh của tôi'], ['none', 'Không ảnh']]} />
          {ui.banner === 'custom' && (
            <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium text-doi-navy">Chọn ảnh từ máy…
              <input type="file" accept="image/*" className="hidden" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; const url = await compressImage(f, 1400, 0.72); setUi({ customBanner: url }); toast('Đã đổi ảnh nền'); }} />
            </label>)}
          <div className="mt-3 aspect-[16/7] overflow-hidden rounded-xl bg-doi-navy bg-cover" style={bg ? { backgroundImage: `url(${bg})`, backgroundPosition: '50% 62%' } : undefined}>
            <div className="flex h-full items-end bg-gradient-to-t from-doi-navy/90 to-transparent p-3 text-sm font-semibold text-white">Xem trước</div>
          </div>
        </div>
      </div>
    </Card>
  );
}

function RemindCard() {
  const { db, session, core, toast } = useApp();
  const [on, setOn] = useState(remindEnabled());
  const toggle = async (v: boolean) => {
    setRemindEnabled(v); setOn(v);
    try { toast(await setupReminders(db, session!.profile.id, core.classes, core.subjects, () => undefined)); } catch (e) { toast((e as Error).message, 'err'); }
  };
  return (
    <Card title={<span className="flex items-center gap-2"><BellRing className="h-4 w-4" />Nhắc lịch dạy</span>}>
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1" checked={on} onChange={e => toggle(e.target.checked)} /><span>Báo các tiết dạy trong ngày lúc <b>06:45</b> (buổi sáng) và <b>12:45</b> (buổi chiều)</span></label>
      <p className="mt-2 text-xs text-slate-500">Trên điện thoại Android (app cài từ file APK): báo cả khi không mở app – lần đầu hãy bấm “Cho phép” thông báo. Trên máy tính: báo khi app đang chạy (đóng cửa sổ thì app vẫn chạy dưới khay hệ thống). Lịch nhắc tự cập nhật theo thời khóa biểu mới nhất mỗi lần mở app.</p>
    </Card>
  );
}

function RecoveryCard() {
  const { db, toast } = useApp();
  const [code, setCode] = useState<string | null>(null);
  const [st, reload] = useLoad(() => db.rpc<string | null>('my_recovery_status', {}).catch(() => 'err'), []);
  const make = async () => {
    if (st && st !== 'err' && !confirm('Tạo mã mới sẽ làm mã cũ hết hiệu lực. Tiếp tục?')) return;
    try { setCode(await db.rpc<string>('create_recovery_code', {})); reload(); } catch (e) { toast((e as Error).message, 'err'); }
  };
  return (
    <Card title={<span className="flex items-center gap-2"><KeyRound className="h-4 w-4" />Mã khôi phục mật khẩu</span>}>
      <p className="text-sm text-slate-600">Dùng khi quên mật khẩu: ở màn hình đăng nhập bấm <b>Quên mật khẩu?</b>, nhập tên đăng nhập và mã này để tự đặt mật khẩu mới.</p>
      <p className="mt-2 text-sm">{st === 'err' ? <span className="text-amber-700">Máy chủ chưa cập nhật chức năng này.</span> : st ? <>Đã có mã (tạo {new Date(st).toLocaleDateString('vi-VN')}).</> : <span className="font-medium text-doi-red">Bạn chưa có mã khôi phục.</span>}</p>
      {code && <div className="mt-3 rounded-xl border-2 border-dashed border-doi-gold bg-amber-50 p-3 text-center">
        <p className="text-xs text-amber-800">Ghi lại hoặc chụp màn hình mã này – chỉ hiện MỘT lần:</p>
        <p className="my-1 font-mono text-2xl font-bold tracking-widest text-doi-navy">{code}</p>
        <Btn kind="ghost" onClick={async () => { try { await navigator.clipboard.writeText(code); toast('Đã sao chép mã'); } catch { toast('Không sao chép được – hãy ghi lại', 'err'); } }}><Copy className="h-4 w-4" />Sao chép</Btn>
      </div>}
      <Btn className="mt-3" kind={st ? 'outline' : 'red'} disabled={st === 'err'} onClick={make}>{st ? 'Tạo mã mới' : 'Tạo mã khôi phục'}</Btn>
    </Card>
  );
}
