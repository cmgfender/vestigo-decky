import { DialogButton, Field, Focusable, Navigation, SidebarNavigation } from '@decky/ui';
import { type ReactNode, useState } from 'react';
import { FaBars, FaBook, FaCalendarAlt, FaChartBar, FaLayerGroup, FaSearch, FaTrophy, FaClock, FaGamepad, FaHistory, FaImages, FaLightbulb, FaPlayCircle, FaServer, FaSlidersH } from 'react-icons/fa';
import { api, type Session, type Stats } from '../lib/api';
import { useLibrary, useRead, useVestigo } from '../lib/store';
import { time, when } from '../lib/words';
import { Muted, Safe } from './bits';
import { Bars, Heatmap } from './charts';
import { Server } from './Connect';
import { PlayRow, useNext, Waiting } from './plays';
import { InsightsPage, LibraryPage, SeriesPage, Tabs, TrophiesPage, YearPage } from './pages';
import { TimerBox } from './QuickMenu';
import { Everything, Switches } from './switches';

function NeedServer({ children }: { children: ReactNode }) {
  const state = useVestigo();
  if (!state || (state.server && !state.refused)) return <>{children}</>;
  return <><Muted style={{ fontSize: 15, marginBottom: 12 }}>This needs your Vestigo server.</Muted><DialogButton style={{ width: 'auto' }} onClick={() => Navigation.Navigate('/vestigo/server')}>Connect Vestigo</DialogButton></>;
}

const Big = ({ value, note }: { value: string; note: string }) => <div style={{ flex: 1, background: 'rgba(255,255,255,.06)', borderRadius: 8, padding: '10px 14px' }}><div style={{ fontSize: 22, fontWeight: 700 }}>{value}</div><Muted>{note}</Muted></div>;

function StatsPage() {
  const [range, setRange] = useState<'week' | 'month' | 'year'>('month');
  const version = useLibrary();
  const { data, error } = useRead<Stats>(() => api.read('stats', range), [range, version]);
  const heat = useRead<{ year: number; days: Record<string, number> }>(() => api.read('heatmap'), [version]);
  const label = (k: string, i: number) => range === 'year' ? new Date(`${k.slice(0, 7)}-15T12:00:00`).toLocaleDateString(undefined, { month: 'short' })
    : range === 'week' ? new Date(`${k}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' }) : i % 5 === 0 ? String(Number(k.slice(8))) : '';
  return <>
    <Tabs options={[['week', 'This week'], ['month', 'This month'], ['year', 'This year']]} value={range} set={setRange} />
    {error && <Muted>{error}</Muted>}
    {data && <>
      <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}><Big value={time(data.total_minutes)} note="played" /><Big value={String(data.games_played)} note={data.games_played === 1 ? 'game' : 'games'} /><Big value={String(data.days_played)} note={data.days_played === 1 ? 'day played' : 'days played'} /></div>
      <Field focusable padding="compact" bottomSeparator="none" childrenLayout="below" label=""><Bars height={96} rows={data.series} label={label} /></Field>
      {data.top_games.slice(0, 5).map((g) => <Field key={g.game_id} focusable padding="compact" childrenLayout="below"><PlayRow title={g.title} cover={g.cover_url} note={`${Math.round((g.minutes / Math.max(1, data.total_minutes)) * 100)}% of your time`} side={time(g.minutes)} /></Field>)}
    </>}
    {heat.data && <Field focusable padding="compact" bottomSeparator="none" childrenLayout="below" label={`Your ${heat.data.year}`}><Heatmap year={heat.data.year} days={heat.data.days} /></Field>}
  </>;
}

function NextPage() {
  const [minutes, setMinutes] = useState(0);
  const { picks, loading, error } = useNext(minutes || null);
  return <>
    <Tabs options={[[0, 'Any time'], [30, '30 min'], [60, '1 hour'], [120, '2 hours']]} value={minutes} set={setMinutes} />
    {error && <Muted>{error}</Muted>}
    {!picks.length && !error && <Muted>{loading ? 'Looking…' : 'Nothing fits. Try another length.'}</Muted>}
    <Focusable style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>{picks.map((p) => (
      <DialogButton key={p.game_id} style={{ padding: '10px 14px', width: '100%' }} disabled={!p.appid} onClick={() => Navigation.Navigate(`/library/app/${p.appid}`)}>
        <PlayRow big title={p.title} cover={p.cover_url} note={p.reasons.slice(0, 2).map((r) => r.text).join('. ')} side={p.here ? 'Installed' : p.appid ? 'In your library' : 'Not on Steam'} />
      </DialogButton>))}</Focusable>
  </>;
}

function PlaysPage() {
  const version = useLibrary();
  const plays = useVestigo()?.plays ?? [];
  const { data, error } = useRead<{ items: Session[] }>(() => api.read('sessions'), [version, plays.length]);
  return <><Waiting /><div style={{ height: 8 }} />{error && <Muted>{error}</Muted>}
    {data?.items.map((s) => <Field key={s.id} focusable padding="compact" childrenLayout="below"><PlayRow title={s.title} cover={s.cover_url} note={when(s.started_at ?? s.window_start)} side={time(s.minutes)} /></Field>)}
    {data && !data.items.length && <Muted>Nothing played yet.</Muted>}</>;
}

export function FullPage() {
  const state = useVestigo();
  const waits = state?.plays.filter((p) => p.state === 'ask' || p.state === 'stuck').length ?? 0;
  const page = (route: string, title: string, icon: ReactNode, content: ReactNode) => ({ route: `/vestigo/${route}`, title, icon, content: <Safe name={title}>{content}</Safe> });
  return <SidebarNavigation title="Vestigo" showTitle pages={[
    page('stats', 'Stats', <FaChartBar />, <NeedServer><StatsPage /></NeedServer>),
    page('year', 'Year in review', <FaCalendarAlt />, <NeedServer><YearPage /></NeedServer>),
    page('trophies', 'Trophies', <FaTrophy />, <NeedServer><TrophiesPage /></NeedServer>),
    page('insights', 'Insights', <FaSearch />, <NeedServer><InsightsPage /></NeedServer>),
    page('library', 'Your games', <FaBook />, <NeedServer><LibraryPage /></NeedServer>),
    page('series', 'Series', <FaLayerGroup />, <NeedServer><SeriesPage /></NeedServer>),
    page('next', 'Play next', <FaLightbulb />, <NeedServer><NextPage /></NeedServer>),
    page('plays', waits ? `Plays (${waits})` : 'Plays', <FaHistory />, <NeedServer><PlaysPage /></NeedServer>),
    page('timer', 'Timer', <FaClock />, <NeedServer><TimerBox seen={0} /></NeedServer>),
    'separator',
    page('switches', 'All switches', <FaSlidersH />, <Everything />),
    page('pages', 'Game pages', <FaGamepad />, <Switches group="page" />),
    page('covers', 'Home and library', <FaImages />, <Switches group="library" />),
    page('playing', 'While you play', <FaPlayCircle />, <Switches group="play" />),
    page('quick', 'Quick menu', <FaBars />, <Switches group="quick" />),
    'separator',
    page('server', 'Server', <FaServer />, <Server />),
  ]} />;
}
