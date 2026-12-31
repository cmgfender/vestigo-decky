import type { ReactNode } from 'react';
import { FaClock, FaFlagCheckered, FaHeart, FaPause, FaPlay, FaTimes, FaTrophy } from 'react-icons/fa';
import type { Status } from './api';

export const ACCENT = '#8b73ff';
export const TEAL = '#22b8d6';
export const GRADIENT = 'linear-gradient(90deg, #7656ff, #0fa3c7)';

export const STATUS: Record<Status, { label: string; color: string; icon: ReactNode }> = {
  unset: { label: 'No status', color: '#6b7486', icon: null },
  backlog: { label: 'Backlog', color: '#64748b', icon: <FaClock /> },
  playing: { label: 'Playing', color: '#2563eb', icon: <FaPlay /> },
  paused: { label: 'Paused', color: '#b45309', icon: <FaPause /> },
  beaten: { label: 'Beaten', color: '#15803d', icon: <FaFlagCheckered /> },
  completed: { label: 'Completed (100%)', color: '#7c3aed', icon: <FaTrophy /> },
  dropped: { label: 'Dropped', color: '#b91c1c', icon: <FaTimes /> },
  wishlist: { label: 'Wishlist', color: '#be185d', icon: <FaHeart /> },
};
export const STATUS_ORDER: Status[] = ['playing', 'backlog', 'paused', 'beaten', 'completed', 'dropped', 'unset'];

const PLATFORMS: Record<string, string> = {
  steam: 'Steam', xbox: 'Xbox', psn: 'PlayStation', nintendo: 'Nintendo', manual: 'Logged by hand', pc: 'PC', gog: 'GOG', epic: 'Epic', retroachievements: 'RetroAchievements', romm: 'RomM', custom: 'Other',
};
export const platformName = (p: string) => PLATFORMS[p] ?? p;

/** 95 -> "1h 35m". From a hundred hours on, the minutes say nothing. */
export function time(minutes: number | null | undefined): string {
  const m = Math.max(0, Math.round(minutes ?? 0));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h >= 100 || m % 60 === 0 ? `${h.toLocaleString()}h` : `${h}h ${m % 60}m`;
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

export function when(at: number | null | undefined, now = Date.now()): string {
  if (!at) return 'Never';
  const day = (t: number) => { const d = new Date(t); return Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime() / 86_400_000); };
  const days = day(now) - day(at);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  const d = new Date(at);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) });
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

const COLORS: Record<string, string> = { steam: '#7dd3fc', xbox: '#5dd95a', psn: '#6b8dff', nintendo: '#ff7b7b', gog: '#c99bff', epic: '#d5d9e2', retroachievements: '#e8c15a' };
export const platformColor = (p: string) => COLORS[p.toLowerCase()] ?? '#a693ff';
export const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
/** "2026-12-22" or "2026-12" as people say it. */
export function day(key: string, how: 'day' | 'month' | 'year' = 'day'): string {
  const d = new Date(`${key.length === 7 ? `${key}-15` : key}T12:00:00`);
  return how === 'year' ? String(d.getFullYear()) : d.toLocaleDateString(undefined, how === 'month' ? { month: 'long', year: 'numeric' } : { month: 'short', day: 'numeric', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
}
/** For tight places: from ten hours on, whole hours. */
export const brief = (minutes: number) => (minutes >= 600 ? `${Math.floor(minutes / 60).toLocaleString()}h` : time(minutes));
/** When it may be done: a day when it is near, a month when it is not. */
export function soon(key: string, now = Date.now()): string {
  const d = new Date(`${key}T12:00:00`);
  return d.getTime() - now < 45 * 86_400_000 ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}
