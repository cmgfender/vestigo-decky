import { Focusable } from '@decky/ui';
import { type CSSProperties, type ReactNode, useState } from 'react';
import type { About, Features, Known } from '../lib/api';
import type { Tile } from '../lib/steam';
import { nth, soon, time, when } from '../lib/words';
import { Mark, StatusPill } from './bits';
import { openGame } from './open';
import { cap, lastYear, Platforms, Ring, small, Stars, StoryTrack } from './parts';
import { TIERS } from './tiers';

const big: CSSProperties = { fontSize: 25, fontWeight: 700, lineHeight: '30px', whiteSpace: 'nowrap', color: '#fff' };

function Box({ title, side, grow = 1, children }: { title: string; side?: ReactNode; grow?: number; children: ReactNode }) {
  return <div style={{ flex: `${grow} 1 0`, minWidth: 0, height: 122, boxSizing: 'border-box', padding: '11px 14px', borderRadius: 8, background: 'rgba(255,255,255,.055)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.05)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 3 }}><span style={cap}>{title}</span>{side && <span style={{ ...small, lineHeight: '14px', whiteSpace: 'nowrap' }}>{side}</span>}</div>
    {children}
  </div>;
}
const End = ({ children }: { children: ReactNode }) => <div style={{ marginTop: 'auto' }}>{children}</div>;

/** One sentence on where you are in it. */
export function standing(g: Known): { head: string; note: string } | null {
  const f = g.forecast, main = g.time_to_beat?.main;
  const done = g.status === 'completed' ? 'All of it done' : g.status === 'beaten' ? 'Story finished' : null;
  if (done) return main ? { head: done, note: '' } : null;
  if (f?.available && f.state !== 'past' && f.remaining_minutes) return { head: `${time(f.remaining_minutes)} left`, note: f.finish_day ? `done ${soon(f.finish_day)}` : `${Math.round(f.percent ?? 0)}% in` };
  if (f?.available && f.state === 'past') return { head: 'Past the story', note: 'by hours played' };
  if (main) return { head: `${time(main)} story`, note: g.minutes ? '' : 'not started' };
  return null;
}

function Months({ rows }: { rows: { key: string; minutes: number }[] }) {
  const top = Math.max(1, ...rows.map((r) => r.minutes));
  return <div role="img" aria-label="Your last twelve months" style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 36 }}>{rows.map((r, i) => (
    <div key={r.key} style={{ flex: 1, height: r.minutes ? Math.max(4, (r.minutes / top) * 36) : 2, borderRadius: '3px 3px 0 0', background: !r.minutes ? 'rgba(255,255,255,.16)' : i === 11 ? '#22b8d6' : '#7d68f5' }} />))}</div>;
}

export function GameTiles({ tile, game: g, about, f }: { tile: Tile; game: Known; about: About | null; f: Features }) {
  const [focused, setFocused] = useState(false);
  const boxes: ReactNode[] = [];
  const rank = g.story?.standing;
  if (f.page_time) boxes.push(<Box key="time" title="Your time" side={rank && g.minutes > 0 && rank.rank <= 10 ? (rank.rank === 1 ? 'most played' : `${nth(rank.rank)} most played`) : undefined} grow={1.15}>
    <div style={big}>{g.minutes ? time(g.minutes) : 'Not played'}</div>
    <End>{g.minutes ? <Platforms copies={g.copies ?? []} /> : <div style={small}>on any platform</div>}</End></Box>);
  const s = f.page_left && standing(g);
  if (s) boxes.push(<Box key="left" title="How far you are" side={s.note} grow={1.45}><div style={big}>{s.head}</div>{g.time_to_beat && <End><StoryTrack g={g} /></End>}</Box>);
  if (f.page_history && g.minutes > 0 && g.history?.length) {
    const rows = lastYear(g.history);
    boxes.push(<Box key="history" title="Last 12 months" side={time(rows.reduce((n, r) => n + r.minutes, 0))} grow={1.15}>
      <End><Months rows={rows} /><div style={{ ...small, marginTop: 5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{g.recent_minutes ? `${time(g.recent_minutes)} in the last 2 weeks` : `Last played ${when(g.last_played_at).replace(/^[TY]/, (c) => c.toLowerCase())}`}</div></End></Box>);
  }
  const a = g.achievements;
  if (f.page_achievements && a?.total) boxes.push(<Box key="ach" title="Achievements" grow={1}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 6 }}><Ring percent={a.percent} size={64}>{`${Math.floor(a.percent)}%`}</Ring>
      <div style={{ minWidth: 0 }}><div style={{ fontSize: 17, fontWeight: 700, whiteSpace: 'nowrap' }}>{`${a.unlocked} of ${a.total}`}</div><div style={small}>{a.unlocked === a.total ? 'every one' : `${a.total - a.unlocked} to go`}</div></div></div></Box>);

  const tier = about?.proton && (TIERS[about.proton.tier] ?? { label: about.proton.tier, color: '#fff' });
  const line = (k: string, name: string, value: ReactNode, color = '#fff') => <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, lineHeight: '18px', whiteSpace: 'nowrap' }}><span style={{ color: '#b9c1d0' }}>{name}</span><span style={{ color, fontWeight: 700 }}>{value}</span></div>;
  const facts = [
    f.page_reviews && g.reviews && line('rev', 'Steam reviews', `${g.reviews.percent}% like it`, g.reviews.percent >= 70 ? '#7ee787' : g.reviews.percent >= 40 ? '#e8c15a' : '#ff8f87'),
    tier && line('proton', 'ProtonDB', tier.label, tier.color),
    about?.players && line('now', 'Playing now', about.players.toLocaleString()),
  ].filter(Boolean);
  // (a game that is not on Steam has none of these: how you play it instead)
  if (f.page_status && !facts.length && g.summary?.sessions) facts.push(line('n', 'Sessions', g.summary.sessions.toLocaleString()), line('avg', 'Usual', time(g.summary.avg_session_minutes)), line('max', 'Longest', time(g.summary.longest_session_minutes)));
  const mine = f.page_status && (g.status !== 'unset' || g.rating !== null);
  if (mine || facts.length) boxes.push(<Box key="facts" title={mine ? 'Your status' : 'Players'} grow={1.1}>
    {mine && <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '2px 0 4px' }}>{g.status !== 'unset' && <StatusPill status={g.status} />}{g.rating !== null && <Stars rating={g.rating} size={14} />}</div>}
    <End>{facts}</End></Box>);
  if (!boxes.length) return null;

  return <Focusable onActivate={() => openGame(tile)} onOKActionDescription="Open Vestigo" noFocusRing
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onMouseEnter={() => setFocused(true)} onMouseLeave={() => setFocused(false)}
    style={{ position: 'relative', zIndex: 2, boxSizing: 'border-box', padding: '10px 24px 12px', cursor: 'pointer', color: '#fff', display: 'flex', alignItems: 'center', gap: 10,
      background: focused ? 'linear-gradient(100deg, #46339f, #1c4c6b)' : 'linear-gradient(100deg, #2b2354, #151d2b 55%)', boxShadow: focused ? 'inset 0 0 0 2px #fff' : 'inset 0 1px 0 rgba(255,255,255,.08)', transition: 'background .15s' }}>
    <div style={{ width: 30, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}><Mark size={26} />{g.stale && <span style={{ fontSize: 10, color: '#fbbf24' }}>Offline</span>}</div>
    {boxes}
  </Focusable>;
}
