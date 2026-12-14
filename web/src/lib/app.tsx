import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { LocalDb, SupabaseDb, getServerConfig, type Db, type SessionUser } from './db';
import { buildDemoSeed } from '../data/demoSeed';
import type {
  ClassAssignment, ClassRow, Criterion, CriteriaGroup, Profile, Role, SchoolYear, ScoringConfig, Subject, UserRole, Week,
} from '../types';
import { todayVN } from './dates';
import { setTdthFactor } from './scoring';

export interface Core {
  year: SchoolYear | null; weeks: Week[]; classes: ClassRow[]; criteria: Criterion[]; groups: CriteriaGroup[];
  subjects: Subject[]; profiles: Profile[]; userRoles: UserRole[]; assignments: ClassAssignment[]; configs: ScoringConfig[];
}

interface Ctx {
  db: Db; session: SessionUser | null; core: Core; loading: boolean;
  setSession: (s: SessionUser | null) => void; reloadCore: () => Promise<void>;
  has: (...r: Role[]) => boolean; isAdmin: boolean;
  myClassIds: (...types: ClassAssignment['assignment_type'][]) => string[];
  base: number; factor: number; currentWeek: Week | null; weekOf: (d: string) => Week | null;
  className: (id: string | null | undefined) => string; userName: (id: string | null | undefined) => string;
  toast: (msg: string, kind?: 'ok' | 'err') => void; toastMsg: { msg: string; kind: 'ok' | 'err' } | null;
}

const empty: Core = { year: null, weeks: [], classes: [], criteria: [], groups: [], subjects: [], profiles: [], userRoles: [], assignments: [], configs: [] };
const AppCtx = createContext<Ctx>(null as unknown as Ctx);

function makeDb(): Db {
  const cfg = getServerConfig();
  if (cfg) return new SupabaseDb(cfg.url, cfg.anonKey);
  return new LocalDb(buildDemoSeed as never);
}

export function AppProvider({ children }: { children: ReactNode }) {
  const db = useMemo(makeDb, []);
  const [session, setSessionState] = useState<SessionUser | null>(null);
  const [core, setCore] = useState<Core>(empty);
  const [loading, setLoading] = useState(true);
  const [toastMsg, setToast] = useState<Ctx['toastMsg']>(null);

  const toast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ msg, kind }); window.setTimeout(() => setToast(null), kind === 'err' ? 5000 : 2600);
  }, []);

  const reloadCore = useCallback(async () => {
    const years = await db.list<SchoolYear>('school_years', { order: ['start_date', false] });
    const year = years.find(y => y.is_active) ?? years[0] ?? null;
    const [weeks, classes, criteria, groups, subjects, profiles, userRoles, assignments, configs] = await Promise.all([
      year ? db.list<Week>('weeks', { eq: { school_year_id: year.id }, order: ['week_number'] }) : Promise.resolve([]),
      year ? db.list<ClassRow>('classes', { eq: { school_year_id: year.id } }) : Promise.resolve([]),
      db.list<Criterion>('criteria', { order: ['code'] }),
      db.list<CriteriaGroup>('criteria_groups', { order: ['sort_order'] }),
      db.list<Subject>('subjects', { order: ['subject_name'] }),
      db.list<Profile>('profiles', { order: ['full_name'] }),
      db.list<UserRole>('user_roles'),
      db.list<ClassAssignment>('class_assignments'),
      db.list<ScoringConfig>('scoring_configs'),
    ]);
    classes.sort((a, b) => a.class_name.localeCompare(b.class_name, 'vi', { numeric: true }));
    setCore({ year, weeks, classes, criteria, groups, subjects, profiles, userRoles, assignments, configs });
  }, [db]);

  const setSession = useCallback((s: SessionUser | null) => { db.setUserId(s?.profile.id ?? null); setSessionState(s); }, [db]);

  useEffect(() => {
    (async () => {
      try { const s = await db.restore(); if (s) { setSession(s); await reloadCore(); } }
      catch (e) { console.error(e); }
      finally { setLoading(false); }
    })();
  }, [db, reloadCore, setSession]);

  const value = useMemo<Ctx>(() => {
    const roles = session?.roles ?? [];
    const has = (...r: Role[]) => r.some(x => roles.includes(x));
    const today = todayVN();
    const weekOf = (d: string) => core.weeks.find(w => d >= w.start_date && d <= w.end_date) ?? null;
    const currentWeek = weekOf(today) ?? [...core.weeks].reverse().find(w => w.start_date <= today) ?? core.weeks[0] ?? null;
    const cfg = core.configs.filter(c => c.config_key === 'diem_nen_tuan' && c.effective_from <= today).sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0];
    const fcfg = core.configs.filter(c => c.config_key === 'tdth_he_so' && c.effective_from <= today).sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0];
    const factor = Number(fcfg?.config_value?.value ?? 10) || 10;
    setTdthFactor(factor);
    const myClassIds = (...types: ClassAssignment['assignment_type'][]) => {
      if (has('admin', 'ldt')) return core.classes.map(c => c.id);
      const uidv = session?.profile.id;
      const ids = new Set(core.assignments.filter(a => a.user_id === uidv && types.includes(a.assignment_type) && a.valid_from <= today && (!a.valid_to || a.valid_to >= today)).map(a => a.class_id));
      if (types.includes('gvcn')) core.classes.filter(c => c.homeroom_teacher_id === uidv).forEach(c => ids.add(c.id));
      return core.classes.filter(c => ids.has(c.id)).map(c => c.id);
    };
    return {
      db, session, core, loading, setSession, reloadCore, has, isAdmin: has('admin'), myClassIds,
      base: Number(cfg?.config_value?.value ?? 100), factor, currentWeek, weekOf,
      className: id => core.classes.find(c => c.id === id)?.class_name ?? '—',
      userName: id => core.profiles.find(p => p.id === id)?.full_name ?? '—',
      toast, toastMsg,
    };
  }, [db, session, core, loading, setSession, reloadCore, toast, toastMsg]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export const useApp = () => useContext(AppCtx);

/** Hook tải dữ liệu đơn giản */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): [T | null, () => void, boolean] {
  const [data, setData] = useState<T | null>(null);
  const [busy, setBusy] = useState(true);
  const [tick, setTick] = useState(0);
  const { toast } = useApp();
  useEffect(() => {
    let alive = true; setBusy(true);
    fn().then(d => { if (alive) setData(d); }).catch(e => toast(String(e.message ?? e), 'err')).finally(() => alive && setBusy(false));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return [data, () => setTick(x => x + 1), busy];
}
