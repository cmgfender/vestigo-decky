// The wider pages: a year in review, trophies, what Vestigo noticed, your games by status, your series.
import { DialogButton, Focusable } from '@decky/ui';
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { FaMedal, FaStar, FaTrophy } from 'react-icons/fa';
import { api, type Metal, type Milestones, type Said as Parts, type SeriesRow, type Shelf as ShelfPage, type Status, type Trophies, type YearStats } from '../lib/api';
import { useNamed, usePage } from '../lib/store';
import { tileFor } from '../lib/steam';
import { day, plural, STATUS, STATUS_ORDER, time } from '../lib/words';
import { Bar, Cover, Muted, Picture, Wait } from './bits';
import { Bars } from './charts';
import { openGame } from './open';
import { cap, small } from './parts';
import { Said } from './Said';

const cut: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
const grid = (n: number, gap = 10): CSSProperties => ({ display: 'grid', gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gap });
const METAL: Record<Metal, string> = { bronze: '#d08a55', silver: '#c3ccd9', gold: '#fbbf24', platinum: '#a5e3f5' };

export const Tabs = <T extends string | number>({ options, value, set }: { options: [T, string][]; value: T; set: (v: T) => void }) => (
  <Focusable flow-children="row" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>{options.map(([v, label]) => (
    <DialogButton key={v} aria-pressed={v === value} onClick={() => set(v)} style={{ width: 'auto', minWidth: 0, flex: 'none', padding: '8px 16px', fontSize: 14, ...(v === value ? { background: '#5b46d6', color: '#fff', fontWeight: 700 } : {}) }}>{label}</DialogButton>))}</Focusable>
);
/** Something to stop at, so the page scrolls with the stick. */
function Stop({ children, onPress, style }: { children: ReactNode; onPress?: () => void; style?: CSSProperties }) {
  const [on, set] = useState(false);
  return <Focusable onActivate={onPress ?? (() => {})} onOKActionDescription={onPress ? 'Open' : ''} noFocusRing onFocus={() => set(true)} onBlur={() => set(false)}
    style={{ background: 'rgba(255,255,255,.055)', borderRadius: 10, padding: '12px 14px', minWidth: 0, boxSizing: 'border-box', cursor: onPress ? 'pointer' : undefined, boxShadow: on ? 'inset 0 0 0 2px #fff' : 'inset 0 0 0 1px rgba(255,255,255,.05)', ...style }}>{children}</Focusable>;
}
const Head = ({ children }: { children: ReactNode }) => <div style={{ ...cap, margin: '20px 0 9px' }}>{children}</div>;
const Big = ({ value, note }: { value: string; note: string }) => <Stop><div style={{ fontSize: 24, fontWeight: 800, lineHeight: '30px', ...cut }}>{value}</div><div style={{ ...small, ...cut }}>{note}</div></Stop>;
const open = (id: number, title: string, cover: string | null) => () => openGame(tileFor({ id, title, cover }));

function Shelf({ games }: { games: { id: number; title: string; cover: string | null; note: string }[] }) {
  return <Focusable flow-children="grid" style={grid(6, 12)}>{games.map((g) => <Stop key={g.id} onPress={open(g.id, g.title, g.cover)} style={{ padding: 6 }}>
    <div style={{ position: 'relative', aspectRatio: '2/3', borderRadius: 6, overflow: 'hidden', background: 'linear-gradient(150deg,#3a2d78,#171c28)', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 8, boxSizing: 'border-box', fontSize: 14, fontWeight: 700 }}>
      {g.title}<Picture url={g.cover} /></div>
    <div style={{ fontSize: 13, fontWeight: 600, marginTop: 6, ...cut }}>{g.title}</div><div style={{ ...small, ...cut }}>{g.note}</div></Stop>)}</Focusable>;
}

export function YearPage() {
  const now = new Date().getFullYear();
  const [year, setYear] = useState(new Date().getMonth() ? now : now - 1); // (in January the year to look back on is the last one)
  const { data: y, error, loading, again } = useNamed<YearStats>('year', year, { fresh: 300 });
  return <>
    <Tabs options={[0, 1, 2, 3].map((n) => [now - n, String(now - n)] as [number, string])} value={year} set={setYear} />
    <Wait loading={loading} error={error} again={again} />
    {y && y.year === year && !y.total_minutes && <Muted>{`Nothing played in ${year} that Vestigo knows of.`}</Muted>}
    {y && y.year === year && !!y.total_minutes && <>
      <Stop style={{ background: 'radial-gradient(120% 200% at 0 0, #5b3fd6, transparent 65%), linear-gradient(110deg,#251d4d,#0d3a4a)', padding: '20px 22px' }}>
        <div style={{ ...cap, color: '#d6ceff' }}>{`Your ${year}`}</div><div style={{ fontSize: 46, fontWeight: 800, lineHeight: '54px' }}>{time(y.total_minutes)}</div>
        {y.story && <div style={{ fontSize: 14, lineHeight: '20px', color: '#dfe3ee', marginTop: 4 }}><Said parts={y.story.parts} /></div>}</Stop>
      <Focusable flow-children="grid" style={{ ...grid(4), marginTop: 10 }}>
        <Big value={String(y.games_played)} note={y.games_played === 1 ? 'game' : 'games'} /><Big value={String(y.days_played)} note="days with timed play" /><Big value={String(y.new_games)} note="new to you" /><Big value={String(y.finished)} note="finished" />
      </Focusable>
      <Head>Month by month</Head><Stop><Bars height={90} rows={y.months.map((m) => ({ key: m.month, minutes: m.minutes }))} label={(k) => k} /></Stop>
      <Head>Your games of the year</Head><Shelf games={y.top_games.slice(0, 6).map((g) => ({ id: g.game_id, title: g.title, cover: g.cover_url, note: time(g.minutes) }))} />
      <Focusable flow-children="grid" style={{ ...grid(3), marginTop: 12 }}>
        {y.longest_session && <Big value={time(y.longest_session.minutes)} note={`longest session, ${y.longest_session.title}`} />}
        {y.busiest_day && <Big value={time(y.busiest_day.minutes)} note={`biggest day, ${day(y.busiest_day.day)}`} />}
        {y.longest_streak > 1 && <Big value={plural(y.longest_streak, 'day')} note="longest streak" />}
      </Focusable>
      {!!y.finished_list.length && <><Head>Finished</Head><Shelf games={y.finished_list.slice(0, 6).map((g) => ({ id: g.game_id, title: g.title, cover: g.cover_url, note: g.kind === 'completed' ? 'Completed' : 'Beaten' }))} /></>}
    </>}
  </>;
}

export function TrophiesPage() {
  const { data: t, error, loading, again } = useNamed<Trophies>('trophies');
  const m = useNamed<Milestones>('milestones').data;
  return <>
    <Wait loading={loading} error={error} again={again} />
    {t && <Focusable flow-children="grid" style={grid(4)}><Big value={t.achievements.toLocaleString()} note="achievements" /><Big value={String(t.completed)} note={t.completed === 1 ? 'game at 100%' : 'games at 100%'} />
      <Big value={String(t.platinums)} note={t.platinums === 1 ? 'platinum' : 'platinums'} /><Big value={(t.gamerscore ?? 0).toLocaleString()} note="gamerscore" /></Focusable>}
    {!!m?.coming.length && <><Head>Coming up</Head><Focusable flow-children="grid" style={grid(3)}>{m.coming.slice(0, 6).map((c) => <Stop key={c.id}>
      <div style={{ display: 'flex', gap: 9, alignItems: 'flex-start', height: 38 }}><FaMedal size={17} style={{ color: METAL[c.grade], flex: 'none', marginTop: 1 }} /><span style={{ fontSize: 14, fontWeight: 600, lineHeight: '19px', overflow: 'hidden' }}>{c.text}</span></div>
      <div style={{ ...small, margin: '6px 0 5px' }}>{`${c.percent}% there`}</div><Bar percent={c.percent} height={5} /></Stop>)}</Focusable></>}
    {!!t?.shelf.length && <><Head>Your trophy shelf</Head><Shelf games={t.shelf.slice(0, 12).map((g) => ({ id: g.game_id, title: g.title, cover: g.cover_url, note: g.kind === 'platinum' ? 'Platinum' : 'Every achievement' }))} /></>}
    {!!t?.rarest_list.length && <><Head>Your rarest</Head><Focusable flow-children="grid" style={grid(2, 8)}>{t.rarest_list.slice(0, 8).map((r, i) => <Stop key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 12px' }}>
      <div style={{ width: 34, height: 34, borderRadius: 7, background: '#322a63', color: '#fbbf24', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flex: 'none' }}>{r.icon_url && /^https:/.test(r.icon_url) ? <img src={r.icon_url} alt="" style={{ width: '100%' }} /> : <FaTrophy size={14} />}</div>
      <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, fontWeight: 600, ...cut }}>{r.name}</div><div style={{ ...small, ...cut }}>{r.title}</div></div><b style={{ color: '#a5e3f5' }}>{`${r.rarity}%`}</b></Stop>)}</Focusable></>}
    {!!m?.reached.length && <><Head>{`Milestones reached, ${m.total} in all`}</Head><Focusable flow-children="grid" style={grid(2, 8)}>{m.reached.filter((r) => r.notable).slice(0, 12).map((r) => <Stop key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px' }}>
      <FaMedal size={17} style={{ color: METAL[r.grade], flex: 'none' }} /><span style={{ flex: 1, minWidth: 0, fontSize: 14, ...cut }}>{r.text}</span><span style={small}>{day(r.day, r.precision === 'day' ? 'day' : r.precision === 'year' ? 'year' : 'month')}</span></Stop>)}</Focusable></>}
  </>;
}

const hour = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
export function InsightsPage() {
  const { data, error, loading, again } = useNamed<{ findings: { id: string; title: string; parts: Parts }[] }>('findings');
  const r = useNamed<{ weekday: number[]; hours: number[]; highlights: { id: string; text: string }[] }>('records').data;
  const chart = (title: string, rows: { key: string; minutes: number }[], label: (k: string, i: number) => string) => rows.some((x) => x.minutes) && <Stop><div style={{ ...cap, marginBottom: 6 }}>{title}</div><Bars height={74} rows={rows} label={label} /></Stop>;
  return <>
    <Wait loading={loading} error={error} again={again} />
    {data && !data.findings.length && <Muted>Nothing yet. This fills up as you play.</Muted>}
    <Focusable flow-children="grid" style={grid(2)}>{data?.findings.map((f, i) => <Stop key={f.id} style={i === 0 ? { background: 'radial-gradient(120% 200% at 0 0, #5b3fd6, transparent 65%), linear-gradient(110deg,#251d4d,#0d3a4a)' } : undefined}><div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>{f.title}</div><div style={{ fontSize: 14, lineHeight: '20px', color: '#c5ccda' }}><Said parts={f.parts} /></div></Stop>)}</Focusable>
    {r && <><Head>When you play</Head><Focusable flow-children="grid" style={grid(2)}>
      {chart('Day of the week', ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((key, i) => ({ key, minutes: r.weekday[(i + 1) % 7] ?? 0 })), (k) => k)}
      {chart('Time of day', r.hours.map((minutes, i) => ({ key: hour(i), minutes })), (k, i) => (i % 6 === 0 ? k : ''))}</Focusable>
      <Head>Your records</Head><Focusable flow-children="grid" style={grid(2, 8)}>{r.highlights.map((h) => <Stop key={h.id} style={{ fontSize: 14, lineHeight: '20px', padding: '9px 14px' }}>{h.text}</Stop>)}</Focusable></>}
  </>;
}

const ROWS = 24;
export function LibraryPage() {
  const [status, setStatus] = useState<Status | 'all'>('all');
  const [first, setFirst] = useState(0);
  const { data, error, loading, again } = usePage<ShelfPage>(`library ${status} ${first}`, () => api.read('library', { status: status === 'all' ? null : status, first, many: ROWS }));
  const kept = useRef<ShelfPage | null>(null); // (what was there stays while more is on its way)
  if (data) kept.current = data;
  const page = data ?? kept.current, all = Object.values(page?.counts ?? {}).reduce((n, x) => n + x, 0);
  // a new page of games starts at its first one, not down where the button was
  const list = useRef<HTMLDivElement>(null), turned = useRef(false);
  const turn = (to: number) => { turned.current = true; setFirst(to); };
  useEffect(() => {
    if (!data || !turned.current) return;
    turned.current = false;
    const one = list.current?.querySelector<HTMLElement>('[tabindex]');
    one?.focus(); one?.scrollIntoView({ block: 'center' });
  }, [first, !!data]);
  return <>
    {page && <Tabs<Status | 'all'> value={status} set={(s) => { kept.current = data && { ...data, items: [], total: 0 }; setStatus(s); setFirst(0); }} options={[['all', `All · ${all}`], ...([...STATUS_ORDER, 'wishlist'] as Status[]).filter((s) => page.counts[s]).map((s) => [s, `${STATUS[s].label.replace(' (100%)', '')} · ${page.counts[s]}`] as [Status, string])]} />}
    <Wait loading={loading && !page} error={error} again={again} />
    {data && !data.total && <Muted>No games here yet.</Muted>}
    <div ref={list}><Focusable flow-children="grid" style={grid(6, 12)}>{page?.items.map((g) => <Stop key={g.id} onPress={open(g.id, g.title, g.cover_url)} style={{ padding: 6 }}>
      <div style={{ position: 'relative' }}><div style={{ position: 'relative', aspectRatio: '2/3', borderRadius: 6, overflow: 'hidden', background: 'linear-gradient(150deg,#3a2d78,#171c28)', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 8, boxSizing: 'border-box', fontSize: 14, fontWeight: 700 }}>{g.title}
        <Picture url={g.cover_url} /></div>
        {STATUS[g.status].icon && status === 'all' && <span role="img" aria-label={STATUS[g.status].label} style={{ position: 'absolute', top: 5, right: 5, width: 22, height: 22, borderRadius: 6, background: STATUS[g.status].color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11 }}>{STATUS[g.status].icon}</span>}</div>
      <div style={{ fontSize: 13, fontWeight: 600, marginTop: 6, ...cut }}>{g.title}</div><div style={{ ...small, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, whiteSpace: 'nowrap' }}>{g.minutes ? time(g.minutes) : 'Not played'}{g.rating !== null && <span role="img" aria-label={`${g.rating / 2} of 5 stars`} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}><FaStar size={10} color="#fbbf24" />{g.rating / 2}</span>}</div></Stop>)}</Focusable></div>
    {!!page && page.total > ROWS && <Focusable flow-children="row" style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14 }}>
      <DialogButton style={{ width: 'auto', flex: 1 }} disabled={!first} onClick={() => turn(Math.max(0, first - ROWS))}>Back</DialogButton>
      <span style={{ ...small, minWidth: 150, textAlign: 'center' }}>{`${first + 1} to ${Math.min(page.total, first + ROWS)} of ${page.total.toLocaleString()}`}</span>
      <DialogButton style={{ width: 'auto', flex: 1 }} disabled={first + ROWS >= page.total} onClick={() => turn(first + ROWS)}>More</DialogButton></Focusable>}
  </>;
}

export function SeriesPage() {
  const { data, error, loading, again } = useNamed<{ items: SeriesRow[] }>('series');
  return <>
    <Wait loading={loading} error={error} again={again} />
    {data && !data.items.length && <Muted>No series yet.</Muted>}
    <Focusable flow-children="grid" style={grid(2)}>{data?.items.slice(0, 30).map((s) => <Stop key={s.id} style={{ display: 'flex', gap: 14, alignItems: 'center' }}><Cover url={s.covers[0] ?? null} title={s.name} width={46} />
      <div style={{ flex: 1, minWidth: 0 }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b style={{ fontSize: 16, ...cut }}>{s.name}</b><span style={{ ...small, whiteSpace: 'nowrap' }}>{time(s.minutes)}</span></div>
        {s.mainline && s.mainline.total > 1 && <><div style={{ ...small, margin: '3px 0 6px' }}>{`${s.mainline.played} of ${plural(s.mainline.total, 'main game')} played`}</div><Bar percent={(s.mainline.played / s.mainline.total) * 100} height={5} /></>}
        {s.next && <div style={{ ...small, marginTop: 6, ...cut }}>{`Next: ${s.next.title}${s.next.year ? ` (${s.next.year})` : ''}`}</div>}</div></Stop>)}</Focusable>
  </>;
}
