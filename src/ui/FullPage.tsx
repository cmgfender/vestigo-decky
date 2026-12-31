import { DialogButton, Field, Focusable, Navigation, SidebarNavigation } from '@decky/ui';
import { type ReactNode, useState } from 'react';
import { FaBars, FaBook, FaCalendarAlt, FaChartBar, FaLayerGroup, FaSearch, FaTrophy, FaClock, FaGamepad, FaHistory, FaImages, FaLightbulb, FaPlayCircle, FaServer, FaSlidersH } from 'react-icons/fa';
import { type Session, type Stats } from '../lib/api';
import { useNamed, useVestigo } from '../lib/store';
import { time, when } from '../lib/words';
import { Muted, Safe, Wait } from './bits';
import { Bars, Heatmap } from './charts';
import { Server } from './Connect';
import { PlayRow, useNext, Waiting } from './plays';
import { InsightsPage, LibraryPage, SeriesPage, Tabs, TrophiesPage, YearPage } from './pages';
import { openPick } from './open';
import { TimerBox } from './QuickMenu';
import { Everything, Switches } from './switches';

function NeedServer({ children }: { children: ReactNode }) {
  const state = useVestigo();
  if (!state || (state.server && !state.refused)) return <>{children}</>;
  return <><Muted style={{ fontSize: 15, marginBottom: 12 }}>This needs your Vestigo server.</Muted><DialogButton style={{ width: 'auto' }} onClick={() => Navigation.Navigate('/vestigo/server')}>Connect Vestigo</DialogButton></>;
}

const Big = ({ value, note }: { value: string; note: string }) => <div style={{ flex: 1, background: 'rgba(255,255,255,.06)', borderRadius: 8, padding: '10px 14px' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#fff' }}>{value}</div><Muted>{note}</Muted></div>;

function StatsPage() {
  const [range, setRange] = useState<'week' | 'month' | 'year'>('month');
  const { data, error, loading, again } = useNamed<Stats>('stats', range);
  const heat = useNamed<{ year: number; days: Record<string, number> }>('heatmap', null, { fresh: 300 });
  const label = (k: string, i: number) => range === 'year' ? new Date(`${k.slice(0, 7)}-15T12:00:00`).toLocaleDateString(undefined, { month: 'short' })
    : range === 'week' ? new Date(`${k}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' }) : i % 5 === 0 ? String(Number(k.slice(8))) : '';
  return <>
    <Tabs options={[['week', 'This week'], ['month', 'This month'], ['year', 'This year']]} value={range} set={setRange} />
    <Wait loading={loading} error={error} again={again} />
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
  const { picks, loading, error, again } = useNext(minutes || null);
  return <>
    <Tabs options={[[0, 'Any time'], [30, '30 min'], [60, '1 hour'], [120, '2 hours']]} value={minutes} set={setMinutes} />
    <Wait loading={false} error={error} again={again} />
    {!picks.length && !error && <Muted>{loading ? 'Looking…' : 'Nothing fits. Try another length.'}</Muted>}
    <Focusable style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>{picks.map((p) => (
      <DialogButton key={p.game_id} style={{ padding: '10px 14px', width: '100%', boxSizing: 'border-box' }} onClick={() => openPick(p)}>
        <PlayRow big title={p.title} cover={p.cover_url} note={p.reasons.slice(0, 2).map((r) => r.text).join('. ')} side={p.here ? 'Installed' : p.appid ? 'In your library' : 'Not on Steam'} />
      </DialogButton>))}</Focusable>
  </>;
}

function PlaysPage() {
  const { data, error, loading, again } = useNamed<{ items: Session[] }>('sessions');
  const pending = useVestigo()?.plays.some((p) => p.state !== 'sent');
  return <><Waiting />
    <div style={{ margin: '18px 0 6px', fontWeight: 700 }}>Recent plays in Vestigo</div>
    <Wait loading={loading} error={error} again={again} />
    {data?.items.map((s) => <Field key={s.id} focusable padding="compact" childrenLayout="below"><PlayRow title={s.title} cover={s.cover_url} note={when(s.started_at ?? s.window_start)} side={time(s.minutes)} /></Field>)}
    {data && !data.items.length && <Muted>{pending ? 'Your waiting plays are shown above.' : 'No plays saved in Vestigo yet.'}</Muted>}</>;
}

export function FullPage() {
  const state = useVestigo();
  const waits = state?.plays.filter((p) => p.state !== 'sent').length ?? 0;
  // (a column of its own: the box Steam puts a page in lies on its side, and down would not move)
  // (white is said out loud: Steam's own text is grey, and a game's name would be dimmer than the line under it)
  // (visible is said out loud: Steam drops a line between pages when none after it says so, and then marks the wrong page)
  const page = (route: string, title: string, icon: ReactNode, content: ReactNode) => ({ route: `/vestigo/${route}`, title, icon, visible: true, content: <Safe name={title}><Focusable flow-children="column" style={{ color: '#fff' }}>{content}</Focusable></Safe> });
  return <SidebarNavigation title="Vestigo" showTitle pages={[
    page('stats', 'Stats', <FaChartBar />, <NeedServer><StatsPage /></NeedServer>),
    page('year', 'Year in review', <FaCalendarAlt />, <NeedServer><YearPage /></NeedServer>),
    page('trophies', 'Trophies', <FaTrophy />, <NeedServer><TrophiesPage /></NeedServer>),
    page('insights', 'Insights', <FaSearch />, <NeedServer><InsightsPage /></NeedServer>),
    page('library', 'Your games', <FaBook />, <NeedServer><LibraryPage /></NeedServer>),
    page('series', 'Series', <FaLayerGroup />, <NeedServer><SeriesPage /></NeedServer>),
    page('next', 'Play next', <FaLightbulb />, <NeedServer><NextPage /></NeedServer>),
    page('plays', waits ? `Plays (${waits})` : 'Plays', <FaHistory />, <NeedServer><PlaysPage /></NeedServer>),
    page('timer', 'Timer', <FaClock />, <NeedServer><TimerBox on /></NeedServer>),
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
