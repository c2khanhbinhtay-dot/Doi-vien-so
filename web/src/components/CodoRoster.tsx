import { useMemo, useState } from 'react';
import { Upload, FileSpreadsheet, ShieldCheck, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useApp, useLoad } from '../lib/app';
import { Btn, Card, Empty, Modal, Spinner } from './ui';
import { applyRoster, downloadRoster, loadRoster, parseRoster, type RosterParse } from '../lib/codoRoster';
import { addDays, todayVN, viDate } from '../lib/dates';

/** Tổng phụ trách: lịch trực Cờ đỏ theo tuần – xem, xuất mẫu Excel, nhập lại */
export function CodoRosterCard() {
  const { db, core, reloadCore, toast } = useApp();
  const today = todayVN();
  const weeks = core.weeks;
  const def = useMemo(() => {
    const cur = weeks.find(w => w.start_date <= today && w.end_date >= today);
    const next = weeks.find(w => w.start_date > today);
    return (new Date(today).getUTCDay() >= 4 || new Date(today).getUTCDay() === 0 ? next ?? cur : cur ?? next) ?? weeks[weeks.length - 1];
  }, [weeks, today]);
  const [wid, setWid] = useState<string>('');
  const week = weeks.find(w => w.id === wid) ?? def;
  const [rows, reload] = useLoad(() => week ? loadRoster(core, db, week.start_date) : Promise.resolve([]), [week?.id, core.assignments]);
  const [busy, setBusy] = useState<string | null>(null);
  const [plan, setPlan] = useState<RosterParse | null>(null);
  const [from, setFrom] = useState('');
  const name = (id: string) => { const p = core.profiles.find(x => x.id === id); return p ? p.full_name : '?'; };
  const tpl = async (k: string, withData: boolean) => { if (!week) return; setBusy(k); try { toast(await downloadRoster(core, db, week, withData)); } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(null); } };
  const open = async (f: File) => {
    setBusy('parse');
    try {
      const r = await parseRoster(f, core, db);
      const fw = r.fromDate ? weeks.find(w => w.start_date <= r.fromDate! && w.end_date >= r.fromDate!) : undefined;
      setFrom((fw ?? week)?.start_date ?? today); setPlan(r);
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(null); }
  };
  const run = async () => {
    if (!plan) return; setBusy('apply');
    try { const r = await applyRoster(db, plan, from); await reloadCore(); toast(`Đã nhập ${r.added} lượt trực, áp dụng từ ${viDate(from)}`); setPlan(null); reload(); }
    catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(null); }
  };
  if (!weeks.length) return <Card><Empty>Chưa có tuần học. Tạo năm học và tuần trước.</Empty></Card>;
  const errs = plan?.issues.filter(i => !i.warn).length ?? 0;
  return (
    <Card title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" />Lịch trực Cờ đỏ theo tuần</span>}>
      <p className="mb-3 text-sm text-slate-600">Tải mẫu Excel (hàng là lớp được kiểm tra, cột là Thứ 2 … Thứ 7, ô ghi <b>tên đăng nhập Cờ đỏ</b>, nhiều người cách nhau dấu phẩy), điền rồi nhập lại. Lịch mới <b>thay toàn bộ phân công Cờ đỏ</b> từ thứ Hai của tuần chọn và dùng cho các tuần sau đến khi nhập lịch mới. Ô ghi sai chỉ bị cảnh báo, các ô đúng vẫn được nhập.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="fld">Tuần<select value={week?.id} onChange={e => setWid(e.target.value)}>{weeks.map(w => <option key={w.id} value={w.id}>Tuần {w.week_number} ({viDate(w.start_date).slice(0, 5)} – {viDate(addDays(w.start_date, 5)).slice(0, 5)}){w.start_date <= today && w.end_date >= today ? ' • tuần này' : ''}</option>)}</select></label>
        <Btn kind="outline" busy={busy === 'data'} onClick={() => tpl('data', true)}><FileSpreadsheet className="h-4 w-4 text-emerald-600" />Xuất lịch tuần này (điền sẵn)</Btn>
        <Btn kind="outline" busy={busy === 'blank'} onClick={() => tpl('blank', false)}><FileSpreadsheet className="h-4 w-4 text-slate-500" />Tải mẫu trống</Btn>
        <label className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-doi-navy px-4 text-sm font-semibold text-white hover:brightness-110 ${busy === 'parse' ? 'opacity-60' : ''}`}>
          <Upload className="h-4 w-4" />{busy === 'parse' ? 'Đang đọc…' : 'Nhập lịch trực từ Excel'}
          <input type="file" accept=".xlsx" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) open(f); e.target.value = ''; }} />
        </label>
      </div>
      <div className="mt-4 overflow-x-auto">
        {!rows ? <Spinner /> : !rows.length ? <Empty>Chưa có lớp.</Empty> : (
          <table className="tbl text-xs">
            <thead><tr><th>Buổi</th><th>Lớp</th>{[1, 2, 3, 4, 5, 6].map(d => <th key={d}>Thứ {d + 1}</th>)}</tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.cls.id + r.session}><td>{r.session === 'sang' ? 'Sáng' : 'Chiều'}</td><td className="font-semibold">{r.cls.class_name}</td>
                {[1, 2, 3, 4, 5, 6].map(d => <td key={d} className={r.days[d].length ? '' : 'bg-red-50/50 text-slate-400'}>{r.days[d].length ? r.days[d].map(name).join(', ') : '—'}</td>)}</tr>))}</tbody>
          </table>)}
        <p className="mt-2 text-xs text-slate-500">Ô đỏ nhạt: chưa có Cờ đỏ trực. Lịch hiển thị là lịch có hiệu lực trong tuần đã chọn.</p>
      </div>
      {plan && (
        <Modal open wide onClose={() => setPlan(null)} title="Nhập lịch trực Cờ đỏ"
          footer={<><Btn kind="outline" onClick={() => setPlan(null)}>Hủy</Btn><Btn kind="green" busy={busy === 'apply'} disabled={!plan.items.length} onClick={run}><CheckCircle2 className="h-4 w-4" />{errs ? `Vẫn nhập ${plan.items.length} lượt trực` : `Nhập ${plan.items.length} lượt trực`}</Btn></>}>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-doi-sky p-3"><div className="text-xs text-slate-500">Lượt trực</div><div className="text-xl font-bold text-doi-navy">{plan.items.length}</div></div>
              <div className="rounded-xl bg-emerald-50 p-3"><div className="text-xs text-slate-500">Lớp có Cờ đỏ trực</div><div className="text-xl font-bold text-emerald-700">{plan.classes}</div></div>
              <div className="rounded-xl bg-amber-50 p-3"><div className="text-xs text-slate-500">Cờ đỏ</div><div className="text-xl font-bold text-amber-700">{plan.users}</div></div>
            </div>
            <label className="fld max-w-sm">Áp dụng từ tuần<select value={from} onChange={e => setFrom(e.target.value)}>{weeks.map(w => <option key={w.id} value={w.start_date}>Tuần {w.week_number} – từ thứ Hai {viDate(w.start_date)}</option>)}</select></label>
            {plan.issues.length > 0 && <div className="max-h-48 overflow-y-auto rounded-xl border border-amber-200 bg-amber-50 p-3">
              <p className="mb-1 flex items-center gap-1 font-semibold text-amber-800"><AlertTriangle className="h-4 w-4" />Cảnh báo ({plan.issues.length}) – không chặn việc nhập, ô lỗi được bỏ qua</p>
              <ul className="space-y-0.5">{plan.issues.map((i, k) => <li key={k} className={i.warn ? 'text-slate-700' : 'text-amber-900'}>{i.cell && <b>{i.cell}: </b>}{i.msg}</li>)}</ul>
            </div>}
            <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">Khi nhập, mọi phân công Cờ đỏ cũ kết thúc vào Chủ nhật trước tuần áp dụng; lịch trực của các tuần đã qua vẫn được giữ.</p>
          </div>
        </Modal>
      )}
    </Card>
  );
}
