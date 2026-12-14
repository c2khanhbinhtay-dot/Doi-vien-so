import { Lock } from 'lucide-react';
import { useApp } from '../lib/app';
import { viDate, todayVN } from '../lib/dates';
import type { Week } from '../types';

export const weekLabel = (w: Week) => `Tuần ${w.week_number} (${viDate(w.start_date).slice(0, 5)}–${viDate(w.end_date).slice(0, 5)})`;

export function WeekPicker({ value, onChange, upToNow = true }: { value: Week | null; onChange: (w: Week) => void; upToNow?: boolean }) {
  const { core } = useApp();
  const today = todayVN();
  const weeks = core.weeks.filter(w => !upToNow || w.start_date <= today);
  return (
    <div className="flex items-center gap-2">
      <select value={value?.id ?? ''} onChange={e => { const w = core.weeks.find(x => x.id === e.target.value); if (w) onChange(w); }}>
        {[...weeks].reverse().map(w => <option key={w.id} value={w.id}>{weekLabel(w)}{w.locked ? ' • đã khóa' : ''}</option>)}
      </select>
      {value?.locked && <Lock className="h-4 w-4 text-doi-navy" aria-label="Tuần đã khóa" />}
    </div>
  );
}

export function monthsOfYear(weeks: Week[]) {
  const set = new Map<string, string>();
  weeks.forEach(w => { const k = w.start_date.slice(0, 7); set.set(k, `Tháng ${Number(k.slice(5))}/${k.slice(0, 4)}`); });
  return [...set];
}
