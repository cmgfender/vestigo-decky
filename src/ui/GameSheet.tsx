import { toaster } from '@decky/api';
import { DialogButton, Field, Focusable, ModalRoot, Navigation, showModal, SliderField, TextField } from '@decky/ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { api, type Found, type Known, type Status } from '../lib/api';
import { getState, useVestigo } from '../lib/store';
import type { Tile } from '../lib/steam';
import { platformName, plural, STATUS, STATUS_ORDER, time, when } from '../lib/words';
import { Bar, Cover, Muted, Safe } from './bits';
import { left, TIERS, useAbout, useGame } from './GameCard';

export function openGame(tile: Tile) {
  const m = showModal(<ModalRoot onCancel={() => m.Close()} closeModal={() => m.Close()}><Safe name="sheet"><GameSheet tile={tile} close={() => m.Close()} /></Safe></ModalRoot>);
}

const Head = ({ children }: { children: ReactNode }) => <div style={{ margin: '18px 0 6px', fontSize: 13, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', color: '#a5adbd' }}>{children}</div>;
const Row = ({ children }: { children: ReactNode }) => <Focusable flow-children="row" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{children}</Focusable>;
const button = { width: 'auto', minWidth: 0, padding: '8px 14px', fontSize: 14, flex: 'none' } as const;
const say = (body: string) => { toaster.toast({ title: 'Vestigo', body }); };

export function GameSheet({ tile, close }: { tile: Tile; close: () => void }) {
  const state = useVestigo();
  const game = useGame(tile);
  const [choosing, setChoosing] = useState(false);
  const f = state?.features;
  const about = useAbout(tile, !!f?.page_proton, !!f?.page_players);
  const writes = !!state?.server?.writes;

  return (
    <div>
      <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.2 }}>{game?.matched ? game.title : tile.name}</div>
      {(about?.proton || about?.players) && <Muted style={{ marginTop: 4 }}>{[
        about.proton && `ProtonDB: ${TIERS[about.proton.tier]?.label ?? about.proton.tier}${about.proton.reports ? ` from ${plural(about.proton.reports, 'report')}` : ''}`,
        about.players && `${about.players.toLocaleString()} playing now`].filter(Boolean).join('  ·  ')}</Muted>}
      {choosing ? <Choose tile={tile} done={() => setChoosing(false)} /> : <>
        {!state?.server && <><Muted style={{ margin: '14px 0' }}>Connect your Vestigo server to see your time, what is left and your status here.</Muted>
          <Row><DialogButton style={button} onClick={() => { close(); Navigation.Navigate('/vestigo/server'); }}>Connect Vestigo</DialogButton></Row></>}
        {game?.connected && !game.matched && <><Muted style={{ margin: '14px 0' }}>Vestigo has no game by this name.</Muted><Row>
          {writes && <DialogButton style={button} onClick={async () => { const r = await api.add(tile.appid, tile.name); say(r.ok ? `${r.data.title} is in Vestigo now.` : r.error); }}>Add it to Vestigo</DialogButton>}
          <DialogButton style={button} onClick={() => setChoosing(true)}>Choose the game</DialogButton></Row></>}
        {game?.matched && <Details game={game} writes={writes} />}
        {game?.matched && <><Head>More</Head><Row>
          {writes && <DialogButton style={button} onClick={async () => { const r = await api.timer('start', { game_id: game.id }); say(r.ok ? `The timer runs for ${game.title}.` : r.error); }}>Start a timer</DialogButton>}
          <DialogButton style={button} onClick={() => setChoosing(true)}>This is another game</DialogButton>
          <DialogButton style={button} onClick={() => { close(); Navigation.NavigateToExternalWeb(`${state!.server!.url}/game/${game.id}`); }}>Open in Vestigo</DialogButton>
        </Row></>}
        {!tile.steam && f?.log_other && state?.server && <Logging tile={tile} />}
      </>}
    </div>
  );
}

function Details({ game, writes }: { game: Known; writes: boolean }) {
  const l = left(game);
  const t = game.time_to_beat;
  const copies = (game.copies ?? []).filter((c) => c.minutes > 0).sort((a, b) => b.minutes - a.minutes);
  return <>
    <Field focusable padding="compact" label={`${time(game.minutes)} played`} description={copies.length > 1 ? copies.map((c) => `${platformName(c.platform)} ${time(c.minutes)}`).join('  ·  ') : copies[0] ? `On ${platformName(copies[0].platform)}` : undefined}>
      {game.last_played_at ? <Muted>{`Last played ${when(game.last_played_at).replace(/^[TY]/, (c) => c.toLowerCase())}`}</Muted> : null}
    </Field>
    {(l || t?.main) && <Field focusable padding="compact" label={l?.percent !== undefined ? `${l.value} left` : 'How long it takes'}
      description={<>{l?.percent !== undefined && <Bar percent={l.percent} style={{ margin: '4px 0 6px' }} />}
        {[t?.main && `Main story ${time(t.main)}`, t?.extra && `with extras ${time(t.extra)}`, t?.complete && `everything ${time(t.complete)}`].filter(Boolean).join('  ·  ')}</>} />}
    {!!game.achievements?.total && <Field focusable padding="compact" label={`${game.achievements.unlocked} of ${game.achievements.total} achievements`} description={<Bar percent={game.achievements.percent} style={{ marginTop: 4 }} />} />}
    {game.stale && <Muted style={{ marginTop: 10 }}>Vestigo can't be reached right now. This is what it said last.</Muted>}
    {writes && !game.stale && <Mine game={game} />}
    {!!game.sessions?.length && <><Head>Last plays</Head>{game.sessions.map((s, i) => <Field key={i} focusable padding="compact" label={when(s.at)} description={platformName(s.platform)}>{time(s.minutes)}</Field>)}</>}
  </>;
}

function Mine({ game }: { game: Known }) {
  const [status, setStatus] = useState<Status>(game.status);
  const [stars, setStars] = useState((game.rating ?? 0) / 2);
  const later = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => { setStatus(game.status); if (!later.current) setStars((game.rating ?? 0) / 2); }, [game.status, game.rating]);
  const choose = async (s: Status) => {
    const before = status;
    setStatus(s);
    const r = await api.change(game.id, { status: s });
    if (!r.ok) { setStatus(before); say(r.error); }
  };
  const rate = (n: number) => {
    setStars(n);
    clearTimeout(later.current);
    later.current = setTimeout(async () => {
      later.current = undefined;
      const r = await api.change(game.id, { rating: n ? n * 2 : null });
      if (!r.ok) { setStars((game.rating ?? 0) / 2); say(r.error); }
    }, 700); // (one save once the slider rests)
  };
  return <>
    <Head>Status</Head>
    <Row>{STATUS_ORDER.map((s) => (
      <DialogButton key={s} aria-pressed={s === status} onClick={() => choose(s)} style={{ ...button, ...(s === status ? { background: STATUS[s].color, color: '#fff', fontWeight: 700 } : {}) }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>{STATUS[s].icon && <span style={{ fontSize: 11, display: 'inline-flex' }}>{STATUS[s].icon}</span>}{STATUS[s].label}</span>
      </DialogButton>))}</Row>
    <SliderField label="Rating" description={stars ? `${stars} of 5 stars` : 'Not rated'} value={stars} min={0} max={5} step={0.5} onChange={rate} bottomSeparator="none" />
  </>;
}

function Logging({ tile }: { tile: Tile }) {
  const state = useVestigo();
  const never = state?.never.some((n) => n.appid === tile.appid);
  return <><Head>Logging</Head><Muted style={{ marginBottom: 8 }}>{never ? 'Your plays of this game stay out of Vestigo.' : 'What you play of it on this device goes to Vestigo.'}</Muted>
    <Row><DialogButton style={button} onClick={() => (never ? api.play('ask_again', tile.appid) : api.answer(tile.appid, false))}>{never ? 'Log this game again' : 'Never log this game'}</DialogButton></Row></>;
}

function Choose({ tile, done }: { tile: Tile; done: () => void }) {
  const [text, setText] = useState(tile.name);
  const [found, setFound] = useState<Found[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!text.trim()) { setFound(null); return; }
    let live = true;
    const t = setTimeout(async () => { const r = await api.search(text); if (!live) return; if (r.ok) { setFound(r.data); setError(''); } else setError(r.error); }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [text]);
  const pick = async (g: Found | null) => { const r = await api.choose(tile.appid, g); if (r.ok) done(); else setError(r.error); };
  return <>
    <Muted style={{ margin: '10px 0' }}>Which game in Vestigo is this?</Muted>
    <TextField label="Search your games" value={text} onChange={(e) => setText(e.target.value)} bShowClearAction />
    {error && <Muted style={{ color: '#ff8f87' }}>{error}</Muted>}
    <Focusable style={{ display: 'flex', flexDirection: 'column', gap: 6, margin: '10px 0' }}>
      {found?.slice(0, 8).map((g) => (
        <DialogButton key={g.id} onClick={() => pick(g)} style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '6px 12px', width: '100%' }}>
          <Cover url={g.cover_url} title={g.title} width={26} /><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.title}</span><span style={{ opacity: .7, fontSize: 13 }}>{time(g.minutes)}</span>
        </DialogButton>))}
      {found && !found.length && <Muted>No game by that name in Vestigo.</Muted>}
    </Focusable>
    <Row><DialogButton style={button} onClick={done}>Back</DialogButton>
      <DialogButton style={button} onClick={() => pick(null)}>Let Vestigo work it out</DialogButton></Row>
  </>;
}

/** "Log Hades II?" as a question over the screen, from the note after a game. */
export function askToLog(appid: number, name: string, minutes: number) {
  const answer = async (log: boolean) => { const r = await api.answer(appid, log); if (!r.ok) say(r.error); m.Close(); };
  const m = showModal(<ModalRoot onCancel={() => m.Close()} closeModal={() => m.Close()}>
    <div style={{ fontSize: 22, fontWeight: 700 }}>{`Log ${name}?`}</div>
    <Muted style={{ margin: '10px 0 16px', fontSize: 15 }}>{`You played ${time(minutes)}. Say yes once and Vestigo logs this game every time. No keeps it out.${getState()?.server ? '' : ' It waits here until a server is connected.'}`}</Muted>
    <Row><DialogButton style={button} onClick={() => answer(true)}>Yes, log it</DialogButton><DialogButton style={button} onClick={() => answer(false)}>No, never</DialogButton></Row>
  </ModalRoot>);
}
