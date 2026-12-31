// The drawings the card and the game's page share.
import type { CSSProperties, ReactNode } from 'react';
import type { Known } from '../lib/api';
import { brief, platformColor, platformName } from '../lib/words';

export const cap: CSSProperties = { fontSize: 11, fontWeight: 700, letterSpacing: '.07em', textTransform: 'uppercase', color: '#98a2b6', whiteSpace: 'nowrap', lineHeight: '14px' };
export const small: CSSProperties = { fontSize: 12, color: '#b9c1d0', lineHeight: '16px' };
const cut: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

/** Hours by platform, one bar. With one platform the bar says nothing, so only its name stays. */
export function Platforms({ copies, height = 6 }: { copies: { platform: string; minutes: number }[]; height?: number }) {
  const sum = new Map<string, number>();
  for (const c of copies) if (c.minutes > 0) sum.set(c.platform, (sum.get(c.platform) ?? 0) + c.minutes);
  const rows = [...sum].sort((a, b) => b[1] - a[1]);
  if (!rows.length) return null;
  const dot = (p: string) => <i style={{ width: 8, height: 8, borderRadius: 2, background: platformColor(p), display: 'inline-block', marginRight: 5 }} />;
  return <div>
    {rows.length > 1 && <div style={{ display: 'flex', gap: 2, height, borderRadius: height, overflow: 'hidden', marginBottom: 6 }}>{rows.map(([p, m]) => <div key={p} style={{ flex: `${m} 0 3px`, background: platformColor(p) }} />)}</div>}
    <div style={{ ...small, ...cut, display: 'flex', gap: 12 }}>{rows.slice(0, 3).map(([p, m]) => <span key={p}>{dot(p)}{rows.length > 1 ? `${platformName(p)} ${brief(m)}` : `All on ${platformName(p)}`}</span>)}</div>
  </div>;
}

/** How full each stretch is: the main story, then the extras, then everything. At your own pace, when Vestigo knows it. */
export function stretches(g: Known): { name: string; minutes: number; full: number }[] {
  const t = g.time_to_beat, f = g.forecast;
  const marks = ([['Story', t?.main], ['Extras', t?.extra], ['100%', t?.complete]] as [string, number | null | undefined][]).filter((m): m is [string, number] => !!m[1]);
  const on = f?.available && f.state !== 'past' && f.percent !== undefined;
  const pace = t?.main && f?.available && f.expected_minutes ? f.expected_minutes / t.main : 1;
  let from = 0;
  return marks.map(([name, minutes], i) => {
    const part = minutes > from ? (g.minutes / pace - from) / (minutes - from) : 1;
    from = Math.max(from, minutes);
    const full = g.status === 'completed' || (g.status === 'beaten' && name === 'Story') ? 1 : on ? (i ? 0 : f!.percent! / 100) : part;
    return { name, minutes, full: Math.max(0, Math.min(1, full)) };
  });
}
export function StoryTrack({ g, height = 8 }: { g: Known; height?: number }) {
  const rows = stretches(g);
  if (!rows.length) return null;
  return <div style={{ display: 'flex', gap: 4 }}>{rows.map((r, i) => <div key={r.name} style={{ flex: i ? 1 : 1.25, minWidth: 0 }}>
    <div style={{ height, borderRadius: 3, background: 'rgba(255,255,255,.14)', overflow: 'hidden' }}><div style={{ width: `${r.full * 100}%`, height: '100%', background: ['#8b73ff', '#5b8def', '#22b8d6'][i] }} /></div>
    <div style={{ ...small, marginTop: 5, whiteSpace: 'nowrap', color: r.full >= 1 ? '#fff' : small.color }}>{`${r.name} ${brief(r.minutes)}`}</div></div>)}</div>;
}

export function Ring({ percent, size = 58, children }: { percent: number; size?: number; children: ReactNode }) {
  const r = size / 2 - 4, round = 2 * Math.PI * r, p = Math.max(0, Math.min(100, percent));
  return <div style={{ position: 'relative', width: size, height: size, flex: 'none' }}>
    <svg width={size} height={size} aria-hidden="true"><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="6" />
      {p > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p >= 100 ? '#fbbf24' : '#8b73ff'} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(p / 100) * round} ${round}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}</svg>
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size / 4, fontWeight: 700 }}>{children}</div>
  </div>;
}

/** The twelve months up to this one, empty ones too. */
export function lastYear(history: { key: string; minutes: number }[], now = new Date()): { key: string; minutes: number }[] {
  const by = new Map(history.map((h) => [h.key, h.minutes]));
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1), key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return { key, minutes: by.get(key) ?? 0 };
  });
}

export const Stars = ({ rating, size = 15 }: { rating: number; size?: number }) => (
  <span role="img" aria-label={`${rating / 2} of 5 stars`} style={{ position: 'relative', display: 'inline-block', fontSize: size, lineHeight: 1, letterSpacing: 1, color: 'rgba(255,255,255,.22)', whiteSpace: 'nowrap' }}>★★★★★
    <span style={{ position: 'absolute', left: 0, top: 0, width: `${rating * 10}%`, overflow: 'hidden', color: '#fbbf24' }}>★★★★★</span></span>
);
