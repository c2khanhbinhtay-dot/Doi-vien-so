import { useState } from 'react';
import { Download, Upload, FileSpreadsheet, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useApp } from '../lib/app';
import { Btn, Modal } from './ui';
import { downloadTemplate, parseImport, applyImport, isWarning, type ImportPlan, type SheetKey } from '../lib/importer';
import { addDays, mondayOf, todayVN } from '../lib/dates';

/** Nút Tải mẫu / Mẫu kèm dữ liệu / Nhập từ Excel cho một (hoặc nhiều) chức năng */
export function ExcelIO({ sheets, label, onDone }: { sheets: SheetKey[]; label: string; onDone?: () => void }) {
  const { db, core, reloadCore, toast } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [fileName, setFileName] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [ttFrom, setTtFrom] = useState(mondayOf(todayVN()) === todayVN() ? todayVN() : addDays(mondayOf(todayVN()), 7));

  const dl = async (withData: boolean) => { setBusy(withData ? 'data' : 'blank'); try { toast(await downloadTemplate(core, db, withData, sheets)); } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(null); } };
  const pick = async (f: File) => { setBusy('parse'); setLog([]); setFileName(f.name); try { setPlan(await parseImport(f, core, db, sheets)); } catch (e) { toast('Không đọc được file: ' + (e as Error).message, 'err'); } finally { setBusy(null); } };
  const run = async () => {
    if (!plan) return; setBusy('apply'); const lines: string[] = [];
    try { await applyImport(plan, core, db, ttFrom, l => { lines.push(l); setLog([...lines]); }); await reloadCore(); toast(`Đã nhập ${label}`); setPlan(null); onDone?.(); }
    catch (e) { lines.push('DỪNG: ' + (e as Error).message); setLog([...lines]); toast('Lỗi khi ghi: ' + (e as Error).message, 'err'); }
    finally { setBusy(null); }
  };
  const total = plan ? Object.values(plan.counts).reduce((a, b) => a + b, 0) : 0;
  const errs = plan?.issues.filter(i => !isWarning(i.msg)).length ?? 0;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Btn kind="outline" className="px-3" busy={busy === 'blank'} onClick={() => dl(false)} title={`Tải file Excel mẫu nhập ${label}`}><FileSpreadsheet className="h-4 w-4 text-emerald-700" />Tải mẫu</Btn>
      <Btn kind="outline" className="px-3" busy={busy === 'data'} onClick={() => dl(true)} title="Tải mẫu kèm dữ liệu hiện có để sửa hàng loạt"><Download className="h-4 w-4" />Kèm dữ liệu</Btn>
      <label className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-doi-navy px-3 text-sm font-semibold text-white hover:brightness-110 ${busy === 'parse' ? 'opacity-60' : ''}`}>
        <Upload className="h-4 w-4" />{busy === 'parse' ? 'Đang đọc…' : 'Nhập từ Excel'}
        <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = ''; }} />
      </label>
      {(plan || log.length > 0) && (
        <Modal open wide onClose={() => { setPlan(null); setLog([]); }} title={`Nhập ${label} từ Excel`}
          footer={plan ? <><Btn kind="outline" onClick={() => setPlan(null)}>Hủy</Btn><Btn kind="green" busy={busy === 'apply'} disabled={!total} onClick={run}><CheckCircle2 className="h-4 w-4" />Nhập {total} mục</Btn></> : <Btn kind="outline" onClick={() => setLog([])}>Đóng</Btn>}>
          <p className="mb-3 text-sm text-slate-500">File: <b>{fileName}</b></p>
          {plan && <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{Object.entries(plan.counts).filter(([, v]) => v > 0).map(([k, v]) => <div key={k} className="rounded-lg bg-doi-sky px-3 py-2"><div className="text-lg font-bold text-doi-navy">{v}</div><div className="text-xs text-slate-600">{k}</div></div>)}</div>
            {!total && <p className="rounded-lg bg-slate-50 p-3 text-sm">Không có dòng hợp lệ để nhập.</p>}
            {plan.issues.length > 0 && <div className="max-h-60 overflow-y-auto rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
              <p className="mb-1 flex items-center gap-1 font-semibold text-amber-800"><AlertTriangle className="h-4 w-4" />{errs} dòng lỗi sẽ bị bỏ qua{plan.issues.length > errs ? `, ${plan.issues.length - errs} cảnh báo` : ''}</p>
              <ul className="space-y-0.5">{plan.issues.map((i, k) => <li key={k} className={isWarning(i.msg) ? 'text-slate-600' : 'text-amber-900'}>Trang <b>{i.sheet}</b>, dòng {i.row}: {i.msg}</li>)}</ul>
            </div>}
            {plan.timetable.length > 0 && <label className="fld">Thời khóa biểu mới áp dụng từ ngày<input type="date" value={ttFrom} onChange={e => setTtFrom(e.target.value)} /></label>}
            {plan.accounts.some(a => !a.existingId) && <p className="text-xs text-slate-500">Tài khoản mới được kích hoạt ngay với mật khẩu ban đầu trong file. Nhắc người dùng đổi mật khẩu ở mục Tài khoản sau lần đăng nhập đầu.</p>}
          </div>}
          {log.length > 0 && <ul className="mt-3 space-y-1 rounded-xl bg-slate-50 p-3 text-sm">{log.map((l, i) => <li key={i} className={l.startsWith('DỪNG') ? 'text-doi-red' : ''}>{l.startsWith('DỪNG') ? '✗' : '✓'} {l}</li>)}</ul>}
        </Modal>
      )}
    </div>
  );
}
