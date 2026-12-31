import { toaster } from '@decky/api';
import { DialogButton, Focusable, ModalRoot, Navigation, showModal, SliderField, TextField } from '@decky/ui';
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { FaTrophy } from 'react-icons/fa';
import { api, type Found, type Known, type Status, type Unlock } from '../lib/api';
import { refresh, usePage, useVestigo, useLight, useSaving } from '../lib/store';
import { hero } from '../lib/art';
import { coverApp, type Tile } from '../lib/steam';
import { useTint } from '../lib/tint';
import { markAhead } from '../lib/tips';
import { day, nth, platformColor, platformName, plural, STATUS, STATUS_ORDER, time, when } from '../lib/words';
import { Bar, Cover, Muted, StatusPill } from './bits';
import { Bars } from './charts';
import { useAbout, useGame } from './GameCard';
import { standing } from './GameTiles';
import { shownGame } from './open';
import { cap, lastYear, Platforms, Ring, small, Stars, StoryTrack } from './parts';
import { Said } from './Said';
import { PlayDecision } from './plays';
import { TIERS } from './tiers';

const Head = ({ children }: { children: ReactNode }) => <div style={{ margin: '18px 0 6px', fontSize: 13, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', color: '#a5adbd' }}>{children}</div>;
const Row = ({ children }: { children: ReactNode }) => <Focusable flow-children="row" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{children}</Focusable>;
const button = { width: 'auto', minWidth: 0, padding: '8px 14px', fontSize: 14, flex: 'none' } as const;
const say = (body: string) => { toaster.toast({ title: 'Vestigo', body }); };

const card: CSSProperties = { background: 'rgba(8,11,18,.42)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.07)', borderRadius: 10, padding: '14px 16px', boxSizing: 'border-box', minWidth: 0 };
/** A block you can move to, so the page scrolls with the stick and the D-pad. */
function Block({ title, side, wide, children }: { title: string; side?: ReactNode; wide?: boolean | 3; children: ReactNode }) {
  const [on, set] = useState(false);
  return <Focusable onActivate={() => {}} onOKActionDescription="" noFocusRing onFocus={() => set(true)} onBlur={() => set(false)} style={{ ...card, gridColumn: wide ? `span ${wide === 3 ? 3 : 2}` : undefined, ...(on ? { boxShadow: 'inset 0 0 0 2px rgba(255,255,255,.75)' } : {}) }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}><span style={cap}>{title}</span>{side && <span style={small}>{side}</span>}</div>{children}
  </Focusable>;
}
const Number = ({ value, note }: { value: string; note: string }) => <div style={{ minWidth: 0 }}><div style={{ fontSize: 20, fontWeight: 700, lineHeight: '26px', whiteSpace: 'nowrap' }}>{value}</div><div style={small}>{note}</div></div>;
const Chip = ({ children, color = '#fff' }: { children: ReactNode; color?: string }) => <span style={{ background: 'rgba(8,11,18,.66)', color, borderRadius: 99, padding: '4px 12px', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>{children}</span>;

export function GamePage() {
  const tile = shownGame();
  return tile ? <Page key={tile.appid} tile={tile} /> : null;
}

function Page({ tile }: { tile: Tile }) {
  const state = useVestigo();
  const game = useGame(tile);
  const [choosing, setChoosing] = useState(false);
  const f = state?.features;
  const saving = useSaving();
  const about = useAbout(tile, !!f?.page_proton && !saving, !!f?.page_players && !saving);
  const writes = !!state?.server?.writes;
  const g = game?.matched ? game : null;
  const art = tile.steam ? tile.appid : coverApp(g?.cover_url);
  const light = useLight();
  const tint = useTint(art, !!f?.page_tint && !light);
  const tier = about?.proton && (TIERS[about.proton.tier] ?? { label: about.proton.tier, color: '#fff' });
  const genres = (g?.genres ?? []).map((x) => (typeof x === 'string' ? x : x.name)).join(', ');

  return <div style={{ marginTop: 40, height: 'calc(100% - 80px)', overflowY: 'auto', scrollbarWidth: 'none', background: `linear-gradient(180deg, ${tint.mid} 0, ${tint.deep} 420px, #0c1018 1100px)`, color: '#fff' }}>
    <div style={{ position: 'relative', height: art && !light ? 250 : 116, overflow: 'hidden' }}>
      {art && !light && <img src={hero(art)} alt="" decoding="async" onError={(e) => { e.currentTarget.style.display = 'none'; }} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 30%', maskImage: 'linear-gradient(#000 45%, transparent)', WebkitMaskImage: 'linear-gradient(#000 45%, transparent)' }} />}
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 25%, rgba(8,11,18,.4) 70%, transparent)' }} />
      <div style={{ position: 'absolute', left: 32, right: 32, bottom: 12 }}>
        <div style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.15, textShadow: '0 2px 12px rgba(0,0,0,.7)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g ? g.title : tile.name}</div>
        <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center', flexWrap: 'wrap', maxHeight: 28, overflow: 'hidden' }}>
          {g && g.status !== 'unset' && !(writes && !g.stale) && <StatusPill status={g.status} />}
          {g?.rating != null && !(writes && !g.stale) && <Chip><Stars rating={g.rating} size={14} /></Chip>}
          {g?.reviews && f?.page_reviews && <Chip>{`${g.reviews.label}, ${g.reviews.percent}% on Steam`}</Chip>}
          {tier && <Chip color={tier.color}>{`ProtonDB ${tier.label}`}</Chip>}
          {!!about?.players && <Chip>{`${about.players.toLocaleString()} playing now`}</Chip>}
          {genres && <Chip>{genres}</Chip>}
        </div>
      </div>
    </div>
    <div style={{ padding: '6px 32px 40px' }}>
      {choosing ? <Choose tile={tile} done={() => setChoosing(false)} /> : <>
        {!state?.server && <><Muted style={{ margin: '14px 0' }}>Connect your Vestigo server to see your time, what is left and your status here.</Muted>
          <Row><DialogButton style={button} onClick={() => Navigation.Navigate('/vestigo/server')}>Connect Vestigo</DialogButton></Row></>}
        {game?.connected && !g && <><Muted style={{ margin: '14px 0' }}>Vestigo has no game by this name.</Muted><Row>
          {writes && <DialogButton style={button} onClick={async () => { const r = await api.add(tile.appid, tile.name); say(r.ok ? `${r.data.title} is in Vestigo now.` : r.error); }}>Add it to Vestigo</DialogButton>}
          <DialogButton style={button} onClick={() => setChoosing(true)}>Choose the game</DialogButton></Row></>}
        {g?.stale && <Muted style={{ margin: '10px 0' }}>Vestigo can't be reached right now. This is what it said last.</Muted>}
        {g && writes && !g.stale && <Mine game={g} />}
        {g && <Details g={g} light={light} />}
        {g && <div style={{ marginTop: 16 }}><Row>
          {writes && !g.stale && <DialogButton style={button} onClick={async () => { const r = await api.timer('start', { game_id: g.id }); say(r.ok ? `The timer runs for ${g.title}.` : r.error); }}>Start a timer</DialogButton>}
          {tile.appid > 0 && <DialogButton style={button} onClick={() => setChoosing(true)}>This is another game</DialogButton>}
          <DialogButton style={button} onClick={() => Navigation.NavigateToExternalWeb(`${state!.server!.url}/game/${g.id}`)}>Open in Vestigo</DialogButton>
        </Row></div>}
        {!tile.steam && tile.appid > 0 && f?.log_other && writes && <Logging tile={tile} />}
      </>}
    </div>
  </div>;
}

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function Details({ g, light }: { g: Known; light: boolean }) {
  const unlocks = usePage<{ last: Unlock[]; easiest: Unlock[]; rarest: Unlock | null }>(g.achievements?.total ? `unlocks ${g.id} ${g.achievements.unlocked}` : null, () => api.unlocks(g.id)).data;
  const s = standing(g), sum = g.summary, span = g.story?.span, rank = g.story?.standing, series = g.series, main = series?.mainline;
  const year = g.history?.length ? lastYear(g.history) : [];
  const week = g.weekday?.some(Boolean) ? g.weekday : null;
  const mark = markAhead(g.minutes);
  const extras = [unlocks?.last.length, unlocks?.easiest.length, (main?.total ?? 0) > 1, mark].filter(Boolean).length;
  const best = week ? week.indexOf(Math.max(...week)) : -1;
  const chapters = (g.story?.chapters ?? []).filter((c) => c.id !== 'left' && c.id !== 'played');
  return <Focusable flow-children="grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12, marginTop: 14, gridAutoFlow: 'dense' }}>
    <Block title="Your time" side={g.last_played_at ? `last played ${when(g.last_played_at).replace(/^[TY]/, (c) => c.toLowerCase())}` : undefined}>
      <div style={{ fontSize: 36, fontWeight: 800, lineHeight: '42px', marginBottom: 8 }}>{g.minutes ? time(g.minutes) : 'Not played'}</div>
      <Platforms copies={g.copies ?? []} height={8} />
      {rank?.rank && g.minutes > 0 && <div style={{ ...small, marginTop: 8 }}>{`Your ${rank.rank === 1 ? '' : `${nth(rank.rank)} `}most played of ${plural(rank.of, 'game')}, ${rank.share}% of all your time`}</div>}
    </Block>
    {s && <Block title="How far you are" side={s.note}>
      <div style={{ fontSize: 28, fontWeight: 800, lineHeight: '42px', marginBottom: 8 }}>{s.head}</div>
      {g.time_to_beat && <StoryTrack g={g} height={10} />}
      {g.forecast?.available && g.forecast.text && <div style={{ ...small, marginTop: 8 }}>{g.forecast.text}</div>}
    </Block>}
    {!!g.achievements?.total && <Block title="Achievements" side={g.achievements.unlocked === g.achievements.total ? 'every one' : `${g.achievements.total - g.achievements.unlocked} to go`}>
      <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}><Ring percent={g.achievements.percent} size={84}>{`${Math.floor(g.achievements.percent)}%`}</Ring>
        <div style={{ minWidth: 0 }}><div style={{ fontSize: 22, fontWeight: 700 }}>{`${g.achievements.unlocked} of ${g.achievements.total}`}</div>
          {unlocks?.rarest && <div style={{ ...small, marginTop: 4 }}>{`Rarest: ${unlocks.rarest.name}, which ${unlocks.rarest.rarity}% of players have`}</div>}</div></div>
    </Block>}
    {year.some((m) => m.minutes) && <Block title="Last 12 months" wide side={time(year.reduce((n, m) => n + m.minutes, 0))}><Bars height={92} rows={year} label={(k) => new Date(`${k}-15T12:00:00`).toLocaleDateString(undefined, { month: 'short' })} /></Block>}
    {week && <Block title="Days you play it" side={`mostly ${WEEK[best]}`}><Bars height={92} rows={week.map((minutes, i) => ({ key: WEEK[i], minutes }))} label={(k) => k} /></Block>}
    {!!sum?.sessions && <Block title="How you play it"><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <Number value={sum.sessions.toLocaleString()} note="sessions" /><Number value={time(sum.avg_session_minutes)} note="usual session" /><Number value={time(sum.longest_session_minutes)} note="longest session" />
      {span?.first_day && <Number value={day(span.first_day, span.first_estimated ? 'month' : 'day')} note={span.first_estimated ? 'started around' : 'first played'} />}</div></Block>}
    {!!chapters.length && <Block title="Your story with it" wide={!!sum?.sessions}>{chapters.map((c) => <div key={c.id} style={{ fontSize: 14, lineHeight: '21px', marginBottom: 5, color: '#d5dae4' }}><Said parts={c.parts} /></div>)}</Block>}
    {!!unlocks?.last.length && <Block title="Last achievements">{unlocks.last.map((u, i) => <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 0' }}>
      <div style={{ width: 30, height: 30, borderRadius: 6, background: '#322a63', overflow: 'hidden', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fbbf24' }}>{u.icon && !light && /^https:/.test(u.icon) ? <img src={u.icon} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} style={{ width: '100%', height: '100%' }} /> : <FaTrophy size={13} />}</div>
      <div style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.name}</div><span style={small}>{when(u.at)}</span></div>)}</Block>}
    {!!unlocks?.easiest.length && <Block title="Easiest ones left">{unlocks.easiest.map((u, i) => <div key={i} style={{ padding: '4px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 14, fontWeight: 600, marginBottom: 4 }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.name}</span><span style={small}>{`${Math.round(u.rarity ?? 0)}%`}</span></div><Bar percent={u.rarity ?? 0} height={4} /></div>)}</Block>}
    {series && main && main.total > 1 && <Block title="The series" side={series.name}>
      <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>{`${main.played} of ${main.total} main games`}</div><Bar percent={(main.played / main.total) * 100} height={7} />
      {series.prev && <div style={{ ...small, marginTop: 9 }}>{`Before it: ${series.prev.title}${series.prev.year ? ` (${series.prev.year})` : ''}`}</div>}
      {series.next && <div style={{ ...small, marginTop: 4 }}>{`After it: ${series.next.title}${series.next.year ? ` (${series.next.year})` : ''}`}</div>}</Block>}
    {mark && <Block title="Next round number"><div style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>{`${mark.hours} hours`}</div><Bar percent={(g.minutes / (mark.hours * 60)) * 100} height={7} /><div style={{ ...small, marginTop: 9 }}>{`${time(mark.left)} to go`}</div></Block>}
    {!!g.sessions?.length && <Block title="Last plays" wide={extras % 3 ? true : 3}>{g.sessions.map((p, i) => { const most = Math.max(...g.sessions!.map((x) => x.minutes)); return <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '5px 0', fontSize: 14 }}>
      <span style={{ width: 92, flex: 'none' }}>{when(p.at)}</span><span style={{ ...small, width: 84, flex: 'none' }}>{platformName(p.platform)}</span>
      <div style={{ flex: 1 }}><div style={{ width: `${Math.max(2, (p.minutes / most) * 100)}%`, height: 8, borderRadius: 4, background: platformColor(p.platform) }} /></div><span style={{ width: 64, textAlign: 'right', fontWeight: 700 }}>{time(p.minutes)}</span></div>; })}</Block>}
  </Focusable>;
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
  return <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 8 }}>
    <Row>{STATUS_ORDER.map((s) => (
      <DialogButton key={s} aria-pressed={s === status} onClick={() => choose(s)} style={{ ...button, ...(s === status ? { background: STATUS[s].color, color: '#fff', fontWeight: 700 } : {}) }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>{STATUS[s].icon && <span style={{ fontSize: 11, display: 'inline-flex' }}>{STATUS[s].icon}</span>}{STATUS[s].label.replace(' (100%)', '')}</span>
      </DialogButton>))}</Row>
    <div style={{ flex: 1, minWidth: 260 }}><SliderField label="Rating" description={stars ? <Stars rating={stars * 2} size={16} /> : 'Not rated'} value={stars} min={0} max={5} step={0.5} onChange={rate} bottomSeparator="none" /></div>
  </div>;
}

function Logging({ tile }: { tile: Tile }) {
  const state = useVestigo();
  const [busy, setBusy] = useState(false);
  if (!state?.connection || state.refused) return null;
  const connection = state.connection;
  const rule = state.never.some((n) => n.appid === tile.appid) ? 'never' : state.always?.includes(tile.appid) ? 'always' : 'default';
  const update = async (mode: 'default' | 'always' | 'never') => {
    if (busy) return;
    setBusy(true);
    const r = await api.setRule(connection, tile.appid, tile.name, mode).catch(() => null);
    if (!r?.ok) say(r?.error ?? 'Couldn’t change logging. Try again.');
    await refresh();
    setBusy(false);
  };
  const modes = [['default', state.features.ask_first ? 'Ask me' : 'Use default (log)'], ['always', 'Always log'], ['never', 'Never log']] as const;
  return <><Head>Future plays</Head>
    <Muted style={{ marginBottom: 8 }}>Changes apply to new plays. Anything waiting in Plays stays there.</Muted>
    <Row>{modes.map(([mode, label]) => <DialogButton key={mode} disabled={busy} style={{ ...button, ...(mode === rule ? { background: '#5446a9', color: '#fff' } : {}) }}
      onClick={() => update(mode)}>{mode === rule ? '✓ ' : ''}{label}</DialogButton>)}</Row></>;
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
        <DialogButton key={g.id} onClick={() => pick(g)} style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '6px 12px', width: '100%', boxSizing: 'border-box' }}>
          <Cover url={g.cover_url} title={g.title} width={26} /><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.title}</span><span style={{ opacity: .7, fontSize: 13 }}>{time(g.minutes)}</span>
        </DialogButton>))}
      {found && !found.length && <Muted>No game by that name in Vestigo.</Muted>}
    </Focusable>
    <Row><DialogButton style={button} onClick={done}>Back</DialogButton>
      <DialogButton style={button} onClick={() => pick(null)}>Let Vestigo work it out</DialogButton></Row>
  </>;
}

/** "Log Hades II?" as a question over the screen, from the note after a game. */
export function askToLog(appid: number, name: string, minutes: number, playId: string) {
  const m = showModal(<ModalRoot onCancel={() => m.Close()} closeModal={() => m.Close()}>
    <PlayDecision play={{ appid, name, minutes, id: playId }} done={() => m.Close()} />
  </ModalRoot>);
}
