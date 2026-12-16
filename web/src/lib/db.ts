// Lớp truy cập dữ liệu: 2 chế độ dùng chung một giao diện
//  - LocalDb   : chế độ dùng thử, lưu trên máy (localStorage), có dữ liệu mẫu
//  - SupabaseDb: chế độ chính thức, dữ liệu trên máy chủ, phân quyền bằng RLS
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Profile, Role } from '../types';

export interface Query {
  eq?: Record<string, unknown>;
  in?: Record<string, unknown[]>;
  gte?: Record<string, unknown>;
  lte?: Record<string, unknown>;
  order?: [string, boolean?];
  limit?: number;
}

export interface SessionUser { profile: Profile; roles: Role[] }

export interface Db {
  mode: 'local' | 'supabase';
  list<T>(table: string, q?: Query): Promise<T[]>;
  insert<T>(table: string, rows: Partial<T> | Partial<T>[]): Promise<T[]>;
  update<T>(table: string, id: string, patch: Partial<T>): Promise<T>;
  remove(table: string, id: string): Promise<void>;
  uploadEvidence(file: Blob, name: string): Promise<string>;
  evidenceUrl(path: string): Promise<string>;
  signIn(username: string, password: string): Promise<SessionUser>;
  signUp(username: string, password: string, fullName: string): Promise<void>;
  signOut(): Promise<void>;
  restore(): Promise<SessionUser | null>;
  changePassword(newPassword: string): Promise<void>;
  setUserId(id: string | null): void;
  /** Hàm máy chủ (chỉ Admin): admin_create_user, admin_set_password */
  rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T>;
}

export const uid = () =>
  (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

export const nowIso = () => new Date().toISOString();

function match(row: Record<string, unknown>, q?: Query) {
  if (!q) return true;
  for (const [k, v] of Object.entries(q.eq ?? {})) if (row[k] !== v) return false;
  for (const [k, v] of Object.entries(q.in ?? {})) if (!v.includes(row[k])) return false;
  for (const [k, v] of Object.entries(q.gte ?? {})) if (!((row[k] as string | number) >= (v as string | number))) return false;
  for (const [k, v] of Object.entries(q.lte ?? {})) if (!((row[k] as string | number) <= (v as string | number))) return false;
  return true;
}

// ---------------------------------------------------------------- LOCAL
const LS_KEY = 'doivienso_db_v5'; // v4: điểm cộng, thông tin HS, cột mẫu tổng hợp
const LS_SESSION = 'doivienso_session_v1';
type Tables = Record<string, Record<string, unknown>[]>;

export class LocalDb implements Db {
  mode = 'local' as const;
  private t: Tables;
  private userId: string | null = null;
  constructor(seed: () => Tables) {
    let data: Tables | null = null;
    try { const raw = localStorage.getItem(LS_KEY); if (raw) data = JSON.parse(raw); } catch { /* ignore */ }
    this.t = data ?? seed();
    this.save();
  }
  private save() { try { localStorage.setItem(LS_KEY, JSON.stringify(this.t)); } catch (e) { console.warn('Lưu dữ liệu thất bại', e); } }
  private tbl(name: string) { return (this.t[name] ??= []); }
  setUserId(id: string | null) { this.userId = id; }
  /** Giống trigger trên máy chủ (cập nhật 1.8): báo kế hoạch mới/sửa và góp ý mới/được phản hồi */
  private notifyTrigger(table: string, old: Record<string, unknown> | null, r: Record<string, unknown>) {
    const push = (user_id: unknown, title: string, body: string) => this.tbl('notifications').push({ id: uid(), user_id, title, body, is_read: false, created_at: nowIso() });
    const active = this.tbl('profiles').filter(p => p.status === 'active');
    const vd = (d: unknown) => (d ? String(d).split('-').reverse().join('/') : '');
    if (table === 'plans') {
      if (old && ['title', 'start_date', 'end_date', 'content', 'owner_name'].every(k => (old[k] ?? null) === (r[k] ?? null))) return;
      const title = `${old ? 'Kế hoạch cập nhật: ' : 'Kế hoạch mới: '}${String(r.title).slice(0, 200)}`;
      const body = `Thời gian: ${vd(r.start_date)}${r.end_date ? ` – ${vd(r.end_date)}` : ''}${r.owner_name ? `\nPhụ trách: ${r.owner_name}` : ''}${r.content ? `\n${String(r.content).slice(0, 300)}` : ''}`;
      active.filter(p => p.id !== this.userId).forEach(p => push(p.id, title, body));
    }
    if (table === 'contributions') {
      if (!old) {
        const name = this.tbl('profiles').find(p => p.id === r.created_by)?.full_name ?? '';
        const ids = new Set(this.tbl('user_roles').filter(u => (u.role === 'admin' || u.role === 'ldt') && u.user_id !== r.created_by && active.some(p => p.id === u.user_id)).map(u => u.user_id));
        ids.forEach(id => push(id, `Góp ý mới: ${r.category}`, `${name}:\n${String(r.content).slice(0, 400)}`));
      } else if (r.response && r.response !== old.response) {
        push(r.created_by, 'Góp ý của bạn đã được phản hồi', `Góp ý: ${String(r.content).slice(0, 150)}\nPhản hồi: ${String(r.response).slice(0, 400)}`);
      }
    }
  }
  private log(action: string, table: string, id: string | null, oldData: unknown, newData: unknown) {
    if (table === 'audit_logs' || table === 'notifications') return;
    this.tbl('audit_logs').unshift({ id: uid(), user_id: this.userId, action, table_name: table, record_id: id, old_data: oldData ?? null, new_data: newData ?? null, created_at: nowIso() });
    if (this.tbl('audit_logs').length > 3000) this.t.audit_logs.length = 3000;
  }
  async list<T>(table: string, q?: Query): Promise<T[]> {
    let rows = this.tbl(table).filter(r => match(r, q));
    if (q?.order) { const [k, asc = true] = q.order; rows = [...rows].sort((a, b) => (a[k]! > b[k]! ? 1 : a[k]! < b[k]! ? -1 : 0) * (asc ? 1 : -1)); }
    if (q?.limit) rows = rows.slice(0, q.limit);
    return structuredClone(rows) as T[];
  }
  async insert<T>(table: string, rows: Partial<T> | Partial<T>[]): Promise<T[]> {
    const arr = (Array.isArray(rows) ? rows : [rows]).map(r => ({ id: uid(), created_at: nowIso(), ...r })) as Record<string, unknown>[];
    this.tbl(table).push(...arr);
    arr.forEach(r => this.log('INSERT', table, r.id as string, null, r));
    arr.forEach(r => this.notifyTrigger(table, null, r));
    this.save();
    return structuredClone(arr) as T[];
  }
  async update<T>(table: string, id: string, patch: Partial<T>): Promise<T> {
    const row = this.tbl(table).find(r => r.id === id);
    if (!row) throw new Error('Không tìm thấy bản ghi');
    const old = { ...row };
    Object.assign(row, patch);
    this.log('UPDATE', table, id, old, row);
    this.notifyTrigger(table, old, row);
    this.save();
    return structuredClone(row) as T;
  }
  async remove(table: string, id: string) {
    const arr = this.tbl(table); const i = arr.findIndex(r => r.id === id);
    if (i >= 0) { this.log('DELETE', table, id, arr[i], null); arr.splice(i, 1); this.save(); }
  }
  async uploadEvidence(file: Blob): Promise<string> { return await compressImage(file, 900, 0.6); }
  async evidenceUrl(path: string) { return path; }
  async signIn(username: string, password: string): Promise<SessionUser> {
    const p = this.tbl('profiles').find(r => r.username === username.trim().toLowerCase()) as unknown as Profile | undefined;
    const pw = p && this.tbl('local_passwords').find(r => r.user_id === p.id);
    if (!p || !pw || pw.password !== password) throw new Error('Sai tên đăng nhập hoặc mật khẩu');
    if (p.status !== 'active') throw new Error('Tài khoản đang chờ Admin duyệt hoặc đã bị khóa');
    localStorage.setItem(LS_SESSION, p.id);
    return this.sessionFor(p);
  }
  private sessionFor(p: Profile): SessionUser {
    const roles = this.tbl('user_roles').filter(r => r.user_id === p.id).map(r => r.role as Role);
    return { profile: structuredClone(p), roles };
  }
  async signUp(username: string, password: string, fullName: string) {
    const u = username.trim().toLowerCase();
    if (this.tbl('profiles').some(r => r.username === u)) throw new Error('Tên đăng nhập đã tồn tại');
    const id = uid();
    this.tbl('profiles').push({ id, username: u, full_name: fullName, status: 'pending', created_at: nowIso() });
    this.tbl('local_passwords').push({ id: uid(), user_id: id, password });
    this.save();
  }
  async signOut() { localStorage.removeItem(LS_SESSION); }
  async restore() {
    const id = localStorage.getItem(LS_SESSION);
    const p = id && (this.tbl('profiles').find(r => r.id === id) as unknown as Profile | undefined);
    return p && p.status === 'active' ? this.sessionFor(p) : null;
  }
  async changePassword(newPassword: string) {
    const pw = this.tbl('local_passwords').find(r => r.user_id === this.userId);
    if (pw) { pw.password = newPassword; this.save(); }
  }
  async rpc<T>(fn: string, a: Record<string, unknown>): Promise<T> {
    if (fn === 'admin_create_user') {
      const u = String(a.p_username).trim().toLowerCase();
      if (this.tbl('profiles').some(r => r.username === u)) throw new Error(`Tên đăng nhập "${u}" đã tồn tại`);
      const id = uid();
      this.tbl('profiles').push({ id, username: u, full_name: a.p_full_name, phone: a.p_phone ?? null, status: 'active', created_at: nowIso() });
      this.tbl('local_passwords').push({ id: uid(), user_id: id, password: a.p_password });
      for (const role of (a.p_roles as string[]) ?? []) this.tbl('user_roles').push({ id: uid(), user_id: id, role });
      this.log('INSERT', 'profiles', id, null, { username: u, full_name: a.p_full_name });
      this.save(); return id as T;
    }
    if (fn === 'admin_set_password') {
      const p = this.tbl('profiles').find(r => r.username === String(a.p_username).toLowerCase());
      const pw = p && this.tbl('local_passwords').find(r => r.user_id === p.id);
      if (!pw) throw new Error('Không tìm thấy tài khoản');
      pw.password = a.p_password; this.save(); return true as T;
    }
    if (fn === 'create_recovery_code') {
      const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const b = crypto.getRandomValues(new Uint8Array(10));
      const v = Array.from(b, x => A[x % 32]).join('');
      const rec = this.tbl('account_recovery'); const i = rec.findIndex(r => r.user_id === this.userId); if (i >= 0) rec.splice(i, 1);
      rec.push({ id: uid(), user_id: this.userId, code: v, created_at: nowIso() }); this.save();
      return `${v.slice(0, 5)}-${v.slice(5)}` as T;
    }
    if (fn === 'my_recovery_status') return (this.tbl('account_recovery').find(r => r.user_id === this.userId)?.created_at ?? null) as T;
    if (fn === 'reset_password_with_code') {
      const u = String(a.p_username).trim().toLowerCase(); const code = String(a.p_code).toUpperCase().replace(/[^A-Z0-9]/g, '');
      const p = this.tbl('profiles').find(r => r.username === u); const rec = p && this.tbl('account_recovery').find(r => r.user_id === p.id);
      if (String(a.p_new_password).length < 6) throw new Error('Mật khẩu mới tối thiểu 6 ký tự');
      if (!rec || rec.code !== code) throw new Error('Tên đăng nhập hoặc mã khôi phục không đúng');
      const pw = this.tbl('local_passwords').find(r => r.user_id === p!.id); if (pw) pw.password = a.p_new_password;
      this.t.account_recovery = this.tbl('account_recovery').filter(r => r !== rec); this.save(); return true as T;
    }
    if (fn === 'request_password_help') {
      const u = String(a.p_username).trim().toLowerCase(); const p = this.tbl('profiles').find(r => r.username === u);
      if (p) for (const ad of this.tbl('user_roles').filter(r => r.role === 'admin')) this.tbl('notifications').push({ id: uid(), user_id: ad.user_id, title: `Yêu cầu cấp lại mật khẩu: ${u}`, body: `${p.full_name} (${u}) – SĐT nhập: ${a.p_phone ?? ''}${a.p_note ? `\nGhi chú: ${a.p_note}` : ''}\nĐặt lại tại Quản trị › Tài khoản › Phân quyền › Đặt lại mật khẩu.`, is_read: false, created_at: nowIso() });
      this.save(); return true as T;
    }
    throw new Error('Hàm không hỗ trợ: ' + fn);
  }
  /** Chỉ chế độ dùng thử */
  resetDemo(seed: () => Tables) { this.t = seed(); this.save(); }
  exportAll() { return JSON.stringify(this.t); }
  importAll(json: string) { this.t = JSON.parse(json); this.save(); }
}

// ---------------------------------------------------------------- SUPABASE
export const usernameToEmail = (u: string) => `${u.trim().toLowerCase()}@doivienso.thcs1dabac.edu.vn`;

export class SupabaseDb implements Db {
  mode = 'supabase' as const;
  sb: SupabaseClient;
  constructor(url: string, anonKey: string) {
    this.sb = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  }
  setUserId() { /* RLS dùng auth.uid() */ }
  async list<T>(table: string, q?: Query): Promise<T[]> {
    const pageSize = 1000; const out: T[] = [];
    for (let from = 0; ; from += pageSize) {
      let b = this.sb.from(table).select('*');
      for (const [k, v] of Object.entries(q?.eq ?? {})) b = v === null ? b.is(k, null) : b.eq(k, v);
      for (const [k, v] of Object.entries(q?.in ?? {})) b = b.in(k, v);
      for (const [k, v] of Object.entries(q?.gte ?? {})) b = b.gte(k, v);
      for (const [k, v] of Object.entries(q?.lte ?? {})) b = b.lte(k, v);
      if (q?.order) b = b.order(q.order[0], { ascending: q.order[1] ?? true });
      const limit = q?.limit ?? Infinity;
      const to = Math.min(from + pageSize, limit) - 1;
      const { data, error } = await b.range(from, to);
      if (error) throw new Error(viError(error.message));
      out.push(...(data as T[]));
      if (!data || data.length < pageSize || out.length >= limit) break;
    }
    return out;
  }
  async insert<T>(table: string, rows: Partial<T> | Partial<T>[]): Promise<T[]> {
    const { data, error } = await this.sb.from(table).insert(rows as object).select();
    if (error) throw new Error(viError(error.message));
    return data as T[];
  }
  async update<T>(table: string, id: string, patch: Partial<T>): Promise<T> {
    const { data, error } = await this.sb.from(table).update(patch as object).eq('id', id).select().single();
    if (error) throw new Error(viError(error.message));
    return data as T;
  }
  async remove(table: string, id: string) {
    const { error } = await this.sb.from(table).delete().eq('id', id);
    if (error) throw new Error(viError(error.message));
  }
  async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.sb.rpc(fn, args);
    if (error) throw new Error(/function .* does not exist|Could not find the function/i.test(error.message) ? 'Máy chủ chưa có chức năng này – Tổng phụ trách mở Supabase › SQL Editor, dán toàn bộ file supabase_update_tat_ca.sql rồi bấm Run' : viError(error.message));
    return data as T;
  }
  async uploadEvidence(file: Blob, name: string) {
    const small = await compressImage(file, 1280, 0.75);
    const blob = await (await fetch(small)).blob();
    const path = `${new Date().toISOString().slice(0, 7)}/${uid()}-${name.replace(/[^a-z0-9.]/gi, '_')}.jpg`;
    const { error } = await this.sb.storage.from('evidence').upload(path, blob, { contentType: 'image/jpeg' });
    if (error) throw new Error(viError(error.message));
    return path;
  }
  async evidenceUrl(path: string) {
    const { data, error } = await this.sb.storage.from('evidence').createSignedUrl(path, 3600);
    if (error) throw new Error(viError(error.message));
    return data.signedUrl;
  }
  private async loadSession(userId: string): Promise<SessionUser> {
    const { data: p, error } = await this.sb.from('profiles').select('*').eq('id', userId).single();
    if (error || !p) throw new Error('Không tìm thấy hồ sơ tài khoản');
    if (p.status !== 'active') { await this.sb.auth.signOut(); throw new Error('Tài khoản đang chờ Admin duyệt hoặc đã bị khóa'); }
    const { data: r } = await this.sb.from('user_roles').select('role').eq('user_id', userId);
    return { profile: p as Profile, roles: (r ?? []).map(x => x.role as Role) };
  }
  async signIn(username: string, password: string) {
    const { data, error } = await this.sb.auth.signInWithPassword({ email: usernameToEmail(username), password });
    if (error) throw new Error(/Invalid login/i.test(error.message) ? 'Sai tên đăng nhập hoặc mật khẩu (nếu chưa có tài khoản, bấm Đăng ký tài khoản)' : viError(error.message));
    return this.loadSession(data.user.id);
  }
  async signUp(username: string, password: string, fullName: string) {
    const { data, error } = await this.sb.auth.signUp({
      email: usernameToEmail(username), password,
      options: { data: { username: username.trim().toLowerCase(), full_name: fullName } },
    });
    if (error) throw new Error(error.message.includes('registered') ? `Tên đăng nhập "${username.trim().toLowerCase()}" đã có tài khoản (có thể đã đăng ký ở lần trước). Hãy đóng cửa sổ này và bấm Đăng nhập; nếu báo chờ duyệt, nhờ Tổng phụ trách duyệt; nếu quên mật khẩu, nhờ Tổng phụ trách đặt lại.` : viError(error.message));
    const needConfirm = !data.session;
    await this.sb.auth.signOut();
    if (needConfirm) throw new Error('Đã tạo tài khoản nhưng máy chủ đang bật "Confirm email". Admin vào Supabase › Authentication › Users › Confirm user cho tài khoản này, và tắt "Confirm email".');
  }
  async signOut() { await this.sb.auth.signOut(); }
  async restore() {
    const { data } = await this.sb.auth.getSession();
    if (!data.session) return null;
    try { return await this.loadSession(data.session.user.id); } catch { return null; }
  }
  async changePassword(newPassword: string) {
    const { error } = await this.sb.auth.updateUser({ password: newPassword });
    if (error) throw new Error(viError(error.message));
  }
}

function viError(msg: string) {
  if (/schema cache|does not exist|Could not find the function/i.test(msg)) return 'Máy chủ chưa được cập nhật bản mới (' + msg + '). Tổng phụ trách mở Supabase › SQL Editor, dán toàn bộ file supabase_update_tat_ca.sql rồi bấm Run, sau đó mở lại app.';
  if (/email rate limit|over_email_send_rate_limit|confirmation email/i.test(msg)) return 'Máy chủ đang bật "Confirm email" nên không đăng ký được. Tổng phụ trách vào Supabase › Authentication › Sign In / Providers › Email, TẮT "Confirm email", bấm Save rồi đăng ký lại.';
  if (/email not confirmed/i.test(msg)) return 'Tài khoản chưa được xác nhận. Admin vào Supabase › Authentication › Users, chọn tài khoản này › Confirm user (và tắt "Confirm email" để lần sau không bị).';
  if (/email logins are disabled|email provider/i.test(msg)) return 'Máy chủ đang TẮT đăng nhập bằng Email. Tổng phụ trách vào Supabase › Authentication › Sign In / Providers › Email, BẬT "Enable Email provider" (để tắt Confirm email), bấm Save.';
  if (/signups not allowed|signup is disabled/i.test(msg)) return 'Máy chủ đang tắt đăng ký mới. Bật "Allow new users to sign up" trong Supabase › Authentication › Sign In / Providers.';
  if (/rate limit|too many/i.test(msg)) return 'Thao tác quá nhiều lần. Chờ vài phút rồi thử lại.';
  if (/row-level security|permission denied/i.test(msg)) return 'Bạn không có quyền thực hiện thao tác này';
  if (/locked|đã khóa/i.test(msg)) return 'Dữ liệu tuần này đã khóa, không thể sửa';
  if (/duplicate key/i.test(msg)) return 'Dữ liệu bị trùng';
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'Không kết nối được máy chủ. Kiểm tra mạng.';
  return msg;
}

export async function compressImage(file: Blob, maxSize: number, quality: number): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality);
  } finally { URL.revokeObjectURL(url); }
}

// ---------------------------------------------------------------- CẤU HÌNH KẾT NỐI
const LS_SERVER = 'doivienso_server_v1';
export interface ServerConfig { url: string; anonKey: string }
export function getServerConfig(): ServerConfig | null {
  const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (envUrl && envKey) return { url: envUrl, anonKey: envKey };
  try { const raw = localStorage.getItem(LS_SERVER); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
export function setServerConfig(c: ServerConfig | null) {
  if (c) localStorage.setItem(LS_SERVER, JSON.stringify(c)); else localStorage.removeItem(LS_SERVER);
}
