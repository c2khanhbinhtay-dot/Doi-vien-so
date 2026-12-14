// Tùy biến giao diện: chủ đề màu, cỡ chữ, ảnh nền. Lưu trên từng máy (localStorage).
import { useSyncExternalStore } from 'react';

export interface ThemePreset { id: string; name: string; navy: string; red: string; gold: string; sky: string; green: string }
export const THEMES: ThemePreset[] = [
  { id: 'doi', name: 'Đội TNTP (mặc định)', navy: '23 63 112', red: '201 39 53', gold: '244 197 66', sky: '234 241 248', green: '24 132 93' },
  { id: 'truong', name: 'Xanh cổng trường', navy: '21 84 170', red: '205 38 45', gold: '246 200 60', sky: '231 240 252', green: '24 132 93' },
  { id: 'xanhla', name: 'Xanh lá', navy: '22 96 72', red: '201 39 53', gold: '244 197 66', sky: '231 244 237', green: '30 140 90' },
  { id: 'tim', name: 'Tím hồng', navy: '84 48 140', red: '214 51 108', gold: '246 196 70', sky: '241 236 250', green: '24 132 93' },
  { id: 'nau', name: 'Nâu trầm', navy: '92 56 34', red: '188 52 40', gold: '232 182 70', sky: '246 239 231', green: '52 120 80' },
  { id: 'xam', name: 'Xám đậm', navy: '42 47 56', red: '201 39 53', gold: '244 197 66', sky: '237 239 243', green: '24 132 93' },
];
export const hexOf = (rgb: string) => '#' + rgb.split(' ').map(n => Number(n).toString(16).padStart(2, '0')).join('');

export type FontSize = 'sm' | 'md' | 'lg' | 'xl';
export interface UiSettings { theme: string; fontSize: FontSize; banner: 'truong' | 'custom' | 'none'; customBanner: string | null; showSlogan: boolean }
const KEY = 'doivienso_ui_v1';
const DEFAULTS: UiSettings = { theme: 'doi', fontSize: 'md', banner: 'truong', customBanner: null, showSlogan: true };

let current: UiSettings = load();
const subs = new Set<() => void>();
function load(): UiSettings {
  try { const raw = localStorage.getItem(KEY); return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS }; } catch { return { ...DEFAULTS }; }
}

export function applyUi(s: UiSettings = current) {
  const t = THEMES.find(x => x.id === s.theme) ?? THEMES[0];
  const r = document.documentElement.style;
  r.setProperty('--c-navy', t.navy); r.setProperty('--c-red', t.red); r.setProperty('--c-gold', t.gold);
  r.setProperty('--c-sky', t.sky); r.setProperty('--c-green', t.green);
  const cl = document.documentElement.classList;
  cl.remove('fs-sm', 'fs-lg', 'fs-xl'); if (s.fontSize !== 'md') cl.add(`fs-${s.fontSize}`);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', hexOf(t.navy));
}

export function setUi(patch: Partial<UiSettings>) {
  current = { ...current, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* ảnh quá lớn */ }
  applyUi(); subs.forEach(f => f());
}
export function resetUi() { setUi({ ...DEFAULTS }); }

export function useUi(): UiSettings {
  return useSyncExternalStore(cb => { subs.add(cb); return () => subs.delete(cb); }, () => current);
}

export function themeColors() { const t = THEMES.find(x => x.id === current.theme) ?? THEMES[0]; return { navy: hexOf(t.navy), red: hexOf(t.red), gold: hexOf(t.gold), green: hexOf(t.green) }; }

/** Ảnh nền đang dùng (null = không dùng ảnh) */
export function bannerUrl(s: UiSettings, small = false): string | null {
  if (s.banner === 'none') return null;
  if (s.banner === 'custom' && s.customBanner) return s.customBanner;
  void small;
  return `${import.meta.env.BASE_URL}brand/truong-bang.jpg`;
}
