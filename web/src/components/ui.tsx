import { useState, type ReactNode, type ButtonHTMLAttributes } from 'react';
import { FileSpreadsheet, FileText, FileType2, Loader2, X } from 'lucide-react';
import type { RecordStatus } from '../types';
import { STATUS_LABEL } from '../types';
import { exportAs, type DocModel } from '../lib/export';
import { useApp } from '../lib/app';

export function Card({ children, className = '', title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={`rounded-2xl border border-slate-200/80 bg-white shadow-sm ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h3 className="text-[15px] font-semibold text-doi-navy">{title}</h3>{action}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

type BtnKind = 'primary' | 'red' | 'ghost' | 'outline' | 'green' | 'gold';
const kinds: Record<BtnKind, string> = {
  primary: 'bg-doi-navy text-white hover:brightness-110',
  red: 'bg-doi-red text-white hover:brightness-110',
  green: 'bg-doi-green text-white hover:brightness-110',
  gold: 'bg-doi-gold text-slate-900 hover:brightness-95',
  ghost: 'text-doi-navy hover:bg-doi-sky',
  outline: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
};
export function Btn({ kind = 'primary', busy, children, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: BtnKind; busy?: boolean }) {
  return (
    <button {...p} disabled={p.disabled || busy}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50 ${kinds[kind]} ${className}`}>
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}{children}
    </button>
  );
}

const statusColor: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-600', submitted: 'bg-amber-50 text-amber-700', under_review: 'bg-amber-50 text-amber-700',
  disputed: 'bg-purple-50 text-purple-700', approved: 'bg-emerald-50 text-emerald-700', rejected: 'bg-slate-100 text-slate-500 line-through',
  locked: 'bg-doi-sky text-doi-navy', pending: 'bg-amber-50 text-amber-700', accepted: 'bg-emerald-50 text-emerald-700',
};
export function StatusBadge({ s, label }: { s: RecordStatus | string; label?: string }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${statusColor[s] ?? 'bg-slate-100'}`}>{label ?? STATUS_LABEL[s as RecordStatus] ?? s}</span>;
}
export function Badge({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'red' | 'green' | 'gold' | 'navy' }) {
  const t = { slate: 'bg-slate-100 text-slate-600', red: 'bg-red-50 text-doi-red', green: 'bg-emerald-50 text-doi-green', gold: 'bg-amber-50 text-amber-700', navy: 'bg-doi-sky text-doi-navy' }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${t}`}>{children}</span>;
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className={`flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}>
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h3 className="font-semibold text-doi-navy">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1 hover:bg-slate-100" aria-label="Đóng"><X className="h-5 w-5" /></button>
        </div>
        <div className="overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t px-4 py-3 safe-b">{footer}</div>}
      </div>
    </div>
  );
}

export function PageHead({ title, sub, icon, action }: { title: string; sub?: ReactNode; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-center gap-3">
        {icon && <div className="grid h-10 w-10 place-items-center rounded-xl bg-doi-navy text-white">{icon}</div>}
        <div><h1 className="text-xl font-bold text-doi-navy">{title}</h1>{sub && <p className="text-sm text-slate-500">{sub}</p>}</div>
      </div>
      {action}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{children}</div>;
}

export function Stat({ label, value, sub, tone = 'navy', icon }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'navy' | 'red' | 'gold' | 'green'; icon?: ReactNode }) {
  const bar = { navy: 'bg-doi-navy', red: 'bg-doi-red', gold: 'bg-doi-gold', green: 'bg-doi-green' }[tone];
  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <div className={`absolute left-0 top-0 h-full w-1 ${bar}`} />
      <div className="flex items-start justify-between"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p><span className="text-slate-400">{icon}</span></div>
      <p className="mt-1 text-2xl font-bold tabular-nums text-slate-800">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

export function ExportButtons({ build, fileBase, compact }: { build: () => DocModel | Promise<DocModel>; fileBase: string; compact?: boolean }) {
  const { toast } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (k: 'xlsx' | 'docx' | 'pdf') => {
    setBusy(k);
    try { const msg = await exportAs(k, await build(), fileBase); toast(msg); }
    catch (e) { console.error(e); toast('Xuất file lỗi: ' + (e as Error).message, 'err'); }
    finally { setBusy(null); }
  };
  const items: [k: 'xlsx' | 'docx' | 'pdf', label: string, icon: ReactNode, cls: string][] = [
    ['xlsx', 'Excel', <FileSpreadsheet className="h-4 w-4" />, 'text-emerald-700'],
    ['docx', 'Word', <FileText className="h-4 w-4" />, 'text-blue-700'],
    ['pdf', 'PDF', <FileType2 className="h-4 w-4" />, 'text-doi-red'],
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {items.map(([k, l, ic, c]) => (
        <Btn key={k} kind="outline" busy={busy === k} onClick={() => run(k)} className={compact ? 'px-3' : ''}>
          <span className={c}>{ic}</span>{l}
        </Btn>
      ))}
    </div>
  );
}

export function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1">
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${value === v ? 'bg-white text-doi-navy shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{l}</button>
      ))}
    </div>
  );
}

export function Spinner() { return <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-doi-navy" /></div>; }
