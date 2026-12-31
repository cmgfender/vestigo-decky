import { useQuickAccessVisible } from '@decky/api';
import { ButtonItem, DialogButton, Focusable, Navigation, PanelSection, PanelSectionRow } from '@decky/ui';
import { useEffect, useState } from 'react';
import { FaChartBar, FaPause, FaPlay, FaSlidersH } from 'react-icons/fa';
import { api, type Glance, type Running, type Said as Parts, type Session, type Tidy, type Timer } from '../lib/api';
import { refresh, useLibrary, useRead, useVestigo } from '../lib/store';
import { clock, plural, STATUS, time, when } from '../lib/words';
import { Bars } from './charts';
import { Bar, Muted } from './bits';
import { useGame } from './GameCard';
import { standing } from './GameTiles';
import { StoryTrack } from './parts';
import { openGame } from './open';
import { Said, standsAlone } from './Said';
import { PlayRow, useNext, Waiting } from './plays';

export const go = (path: string) => { Navigation.CloseSideMenus(); Navigation.Navigate(path); };
const row = { padding: '8px 10px', width: '100%', minWidth: 0 } as const;

/** Seconds that go on counting between two looks at the background part. */
function useSeconds(from: number, on: boolean) {
  const [at, set] = useState({ from, since: Date.now(), now: Date.now() });
  useEffect(() => {
    set({ from, since: Date.now(), now: Date.now() });
    if (!on) return;
    const t = setInterval(() => set((s) => ({ ...s, now: Date.now() })), 1000);
    return () => clearInterval(t);
  }, [from, on]);
  return at.from + Math.floor((at.now - at.since) / 1000);
}

function Now({ game, pause }: { game: Running; pause: boolean }) {
  const seconds = useSeconds(game.seconds, !game.paused);
  const [error, setError] = useState('');
  const known = useGame(game);
  const g = known?.matched ? known : null;
  const s = g && standing(g);
  return <PanelSectionRow><div style={{ padding: 12, borderRadius: 10, background: 'linear-gradient(120deg, rgba(118,86,255,.38), rgba(15,163,199,.2))' }}>
    <div style={{ fontWeight: 700, fontSize: 16 }}>{game.name}</div>
    <div style={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: 'tabular-nums', lineHeight: '34px', color: game.paused ? '#a5adbd' : '#fff' }}>{clock(seconds)}</div>
    <Muted style={{ marginBottom: 8 }}>{game.paused ? 'Paused. The clock stands still.' : 'this sitting, without sleep'}</Muted>
    {g && <div style={{ margin: '0 0 12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 8 }}><span><b>{time(g.minutes)}</b>{' in all'}</span>{s && <b>{s.head}</b>}</div>
      {g.time_to_beat && <StoryTrack g={g} height={6} />}</div>}
    <Focusable flow-children="row" style={{ display: 'flex', gap: 8 }}>
      {pause && <DialogButton style={{ ...row, flex: 1 }} onClick={async () => { const r = await api.pause(game.appid, !game.paused); setError(r.ok ? '' : r.error); refresh(); }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>{game.paused ? <FaPlay size={11} /> : <FaPause size={11} />}{game.paused ? 'Resume' : 'Pause'}</span></DialogButton>}
      <DialogButton style={{ ...row, flex: 1 }} onClick={() => openGame(game)}>Details</DialogButton>
    </Focusable>
    {error && <Muted style={{ color: '#ffb4ad', marginTop: 6 }}>{error}</Muted>}
  </div></PanelSectionRow>;
}

function Today({ seen }: { seen: number }) {
  const { data, error } = useRead<Glance>(() => api.read('glance'), [seen]);
  if (!data) return error ? <PanelSectionRow><Muted>{error}</Muted></PanelSectionRow> : null;
  return <PanelSectionRow><div style={{ padding: '4px 0' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
      <div><span style={{ fontSize: 22, fontWeight: 700 }}>{time(data.today.minutes)}</span> <span style={{ color: '#a5adbd', fontSize: 13 }}>today</span></div>
      <div style={{ fontSize: 13, color: '#d5dae4' }}>{`${time(data.week.minutes)} in 7 days`}</div>
    </div>
    <Bars height={54} rows={data.week.days.map((d) => ({ key: d.day, minutes: d.minutes }))} label={(k) => new Date(`${k}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })} />
    <Muted style={{ marginTop: 8 }}>{data.week.text}</Muted>
    {data.week.games?.slice(0, 3).map((g) => <div key={g.game_id} style={{ marginTop: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, marginBottom: 3 }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.title}</span><b>{time(g.minutes)}</b></div>
      <Bar percent={(g.minutes / Math.max(1, data.week.games![0].minutes)) * 100} height={5} /></div>)}
    {data.milestones?.[0] && <div style={{ marginTop: 12, padding: '9px 11px', borderRadius: 8, background: 'rgba(118,86,255,.2)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 5 }}><span>{`Next: ${data.milestones[0].text}`}</span><b>{`${data.milestones[0].percent}%`}</b></div><Bar percent={data.milestones[0].percent} height={5} /></div>}
    {data.streak.current > 1 && <Muted style={{ marginTop: 6 }}>{`${plural(data.streak.current, 'day')} in a row`}</Muted>}
  </div></PanelSectionRow>;
}

function Next() {
  const { picks, loading, error } = useNext(null);
  if (!picks.length) return <PanelSectionRow><Muted>{error ?? (loading ? 'Looking…' : 'Nothing to suggest yet.')}</Muted></PanelSectionRow>;
  return <>{picks.slice(0, 3).map((p) => <PanelSectionRow key={p.game_id}>
    <DialogButton style={row} disabled={!p.appid} onClick={() => go(`/library/app/${p.appid}`)}><PlayRow title={p.title} cover={p.cover_url} note={p.here ? `Installed. ${p.reasons[0]?.text ?? ''}` : p.reasons[0]?.text ?? ''} /></DialogButton></PanelSectionRow>)}</>;
}

export function TimerBox({ seen }: { seen: number }) {
  const { data, error, again } = useRead<Timer>(() => api.read('timer'), [seen]);
  const [note, setNote] = useState('');
  const running = data?.running ? data : null;
  const seconds = useSeconds(running?.seconds ?? 0, !!running && !running.paused);
  const act = async (what: string) => { const r = await api.timer(what, { id: running?.id }); setNote(r.ok ? (what === 'stop' ? 'Logged.' : '') : r.error); again(); };
  if (!data) return <Muted>{error ?? ''}</Muted>;
  if (!running) return <Muted>{note || 'No timer is running. Open a game\'s Vestigo card to start one.'}</Muted>;
  return <div>
    <div style={{ fontWeight: 600 }}>{running.title}</div>
    <div style={{ fontSize: 24, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{clock(seconds)}</div>
    <Focusable flow-children="row" style={{ display: 'flex', gap: 8, marginTop: 6 }}>
      <DialogButton style={{ ...row, flex: 1 }} onClick={() => act(running.paused ? 'resume' : 'pause')}>{running.paused ? 'Resume' : 'Pause'}</DialogButton>
      <DialogButton style={{ ...row, flex: 1 }} onClick={() => act('stop')}>Stop and log</DialogButton>
    </Focusable>
    {note && <Muted style={{ marginTop: 6 }}>{note}</Muted>}
  </div>;
}

function Recent({ seen }: { seen: number }) {
  const { data, error } = useRead<{ items: Session[] }>(() => api.read('sessions'), [seen]);
  if (!data?.items.length) return <PanelSectionRow><Muted>{error ?? (data ? 'Nothing played yet.' : '')}</Muted></PanelSectionRow>;
  return <>{data.items.slice(0, 4).map((s) => <PanelSectionRow key={s.id}><div style={{ padding: '4px 0' }}><PlayRow title={s.title} cover={s.cover_url} note={when(s.started_at ?? s.window_start)} side={time(s.minutes)} /></div></PanelSectionRow>)}</>;
}

function Fact({ seen }: { seen: number }) {
  const { data } = useRead<{ findings: { id: string; title: string; parts: Parts }[] }>(() => api.read('findings'), [seen]);
  const [turn] = useState(() => Math.floor(Math.random() * 1000));
  const list = data?.findings.filter(standsAlone) ?? [];
  const f = list.length ? list[(turn + seen) % list.length] : null;
  return f && <PanelSection title="Did you know"><PanelSectionRow><div style={{ padding: '10px 12px', borderRadius: 8, background: 'linear-gradient(120deg, rgba(118,86,255,.3), rgba(15,163,199,.16))' }}>
    <b style={{ fontSize: 14 }}>{f.title}</b><div style={{ fontSize: 13, lineHeight: '18px', color: '#c9d0dd', marginTop: 3 }}><Said parts={f.parts} /></div></div></PanelSectionRow></PanelSection>;
}

function TidyUp({ seen }: { seen: number }) {
  const { data } = useRead<{ items: Tidy[] }>(() => api.read('tidy'), [seen]);
  const [done, setDone] = useState<number[]>([]);
  const [error, setError] = useState('');
  const t = data?.items.find((i) => !done.includes(i.game_id));
  if (!t) return null;
  const yes = async () => { const r = await api.change(t.game_id, { status: t.status }); setError(r.ok ? '' : r.error); if (r.ok) setDone([...done, t.game_id]); };
  return <PanelSection title="Is this right?"><PanelSectionRow>
    <PlayRow title={t.title} cover={t.cover_url} note={t.why} />
    <Focusable flow-children="row" style={{ display: 'flex', gap: 8, marginTop: 8 }}><DialogButton style={{ ...row, flex: 2, fontSize: 14 }} onClick={yes}>{`Mark ${STATUS[t.status].label.replace(' (100%)', '').toLowerCase()}`}</DialogButton>
      <DialogButton style={{ ...row, flex: 1, fontSize: 14 }} onClick={() => setDone([...done, t.game_id])}>Not now</DialogButton></Focusable>
    {error && <Muted style={{ color: '#ffb4ad', marginTop: 6 }}>{error}</Muted>}</PanelSectionRow></PanelSection>;
}

export function QuickMenu() {
  const state = useVestigo();
  const visible = useQuickAccessVisible();
  const library = useLibrary();
  const [seen, setSeen] = useState(0);
  useEffect(() => { if (visible) { refresh(); setSeen((n) => n + 1); } }, [visible, library]);
  if (!state) return null;
  const f = state.features;
  const waits = state.plays.some((p) => p.state !== 'sent');
  return <>
    {!state.server && <PanelSection title="Start here"><PanelSectionRow><Muted>Connect your Vestigo server to see your time on every platform on each game's page.</Muted></PanelSectionRow>
      <PanelSectionRow><ButtonItem layout="below" onClick={() => go('/vestigo/server')}>Connect Vestigo</ButtonItem></PanelSectionRow></PanelSection>}
    {state.refused && <PanelSection title="Not connected"><PanelSectionRow><Muted>Your server no longer takes this Deck's key.</Muted></PanelSectionRow>
      <PanelSectionRow><ButtonItem layout="below" onClick={() => go('/vestigo/server')}>Connect again</ButtonItem></PanelSectionRow></PanelSection>}
    {f.quick_now && !!state.running.length && <PanelSection title="Playing now">{state.running.map((g) => <Now key={g.appid} game={g} pause={f.quick_pause} />)}</PanelSection>}
    {waits && <PanelSection title="Your plays"><PanelSectionRow><Waiting /></PanelSectionRow></PanelSection>}
    {state.server && !state.refused && <>
      {f.quick_today && <PanelSection title="This week"><Today seen={seen} /></PanelSection>}
      {f.quick_next && <PanelSection title="Play next"><Next /></PanelSection>}
      {f.quick_fact && <Fact seen={seen} />}
      {f.quick_tidy && state.server.writes && <TidyUp seen={seen} />}
      {f.quick_timer && <PanelSection title="Timer"><PanelSectionRow><TimerBox seen={seen} /></PanelSectionRow></PanelSection>}
      {f.quick_recent && <PanelSection title="Last plays"><Recent seen={seen} /></PanelSection>}
    </>}
    <PanelSection>
      <PanelSectionRow><Focusable flow-children="row" style={{ display: 'flex', gap: 8 }}>
        <DialogButton style={{ ...row, flex: 1 }} onClick={() => go('/vestigo/stats')}><span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><FaChartBar />Stats</span></DialogButton>
        <DialogButton style={{ ...row, flex: 1 }} onClick={() => go('/vestigo/switches')}><span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><FaSlidersH />Switches</span></DialogButton>
      </Focusable></PanelSectionRow>
    </PanelSection>
  </>;
}
