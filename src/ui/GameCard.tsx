import { Focusable } from '@decky/ui';
import { type ReactNode, useEffect, useState } from 'react';
import { FaStar } from 'react-icons/fa';
import { api, type About, type Forecast, type GameInfo, type Known } from '../lib/api';
import { useFeatures, useAway, usePage, useVestigo, useSaving } from '../lib/store';
import type { Tile } from '../lib/steam';
import { STATUS, time } from '../lib/words';
import { Bar, Mark, Safe } from './bits';
import { GameTiles } from './GameTiles';
import { openGame } from './open';
import { TIERS } from './tiers';


const Fact = ({ value, note, color, extra }: { value: ReactNode; note: ReactNode; color?: string; extra?: ReactNode }) => (
  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2, minWidth: 0 }}>
    <div style={{ fontSize: 17, fontWeight: 700, color: color ?? '#fff', whiteSpace: 'nowrap', lineHeight: '21px', display: 'flex', alignItems: 'center', gap: 7 }}>{value}</div>
    {extra}
    <div style={{ fontSize: 12, color: '#b4bccb', whiteSpace: 'nowrap', lineHeight: '15px' }}>{note}</div>
  </div>
);

/** What is left of it, or how long it takes when nobody has started. */
export function left(g: Known): { value: string; note: string; percent?: number } | null {
  const f: Forecast | undefined = g.forecast;
  const main = g.time_to_beat?.main;
  if (g.status === 'beaten' || g.status === 'completed') return main ? { value: time(main), note: 'usual main story' } : null;
  if (f?.available && f.state !== 'past' && f.remaining_minutes) return { value: time(f.remaining_minutes), note: `left, about ${Math.round(f.percent ?? 0)}% in`, percent: f.percent };
  if (main) return { value: time(main), note: 'main story' };
  return null;
}

/** What Vestigo knows of a tile: at once when it was seen before, and up to date a moment later. */
export function useGame(tile: Tile): GameInfo | null {
  const game = usePage<GameInfo>(`game ${tile.appid}`, () => api.game(tile.appid, tile.name, tile.steam), { fresh: 45 }).data;
  const away = useAway();
  return game?.matched && away && !game.stale ? { ...game, stale: true } : game;
}

export function useAbout(tile: Tile, proton: boolean, players: boolean): About | null {
  const [about, set] = useState<About | null>(null);
  useEffect(() => {
    if (!tile.steam || (!proton && !players)) { set(null); return; }
    let live = true;
    // (only when you stay: flicking past a page asks nobody anything)
    const t = setTimeout(() => api.about(tile.appid, proton, players).then((a) => { if (live) set(a); }).catch(() => {}), 400);
    return () => { live = false; clearTimeout(t); };
  }, [tile.appid, proton, players]);
  return about;
}

export function GameCard({ tile }: { tile: Tile }) {
  const f = useFeatures();
  return f?.page ? <Card tile={tile} /> : null;
}

function Card({ tile }: { tile: Tile }) {
  const f = useFeatures()!, server = !!useVestigo()?.server;
  const game = useGame(tile);
  const saving = useSaving();
  const about = useAbout(tile, f.page_proton && !saving, f.page_players && !saving);
  const [focused, setFocused] = useState(false);

  // (its room is kept from the start: the Play button must not jump under your thumb)
  if (server && !game) return <div style={{ height: f.page_size === 'full' ? (f.page_tip ? 175 : 146) : 60, background: 'linear-gradient(100deg, #1d1838, #10151f 80%)' }} />;
  const facts: ReactNode[] = [];
  if (game?.matched) {
    if (f.page_time) facts.push(<Fact key="time" value={game.minutes ? time(game.minutes) : 'Not played'} note={(game.platforms?.length ?? 0) > 1 ? `on ${game.platforms!.length} platforms` : 'played'} />);
    const l = f.page_left && left(game);
    if (l) facts.push(<Fact key="left" value={l.value} note={l.note} extra={l.percent !== undefined && <Bar percent={l.percent} height={3} />} />);
    if (f.page_achievements && game.achievements?.total) facts.push(<Fact key="ach" value={`${game.achievements.unlocked} of ${game.achievements.total}`} note="achievements" />);
    if (f.page_status && (game.status !== 'unset' || game.rating !== null)) {
      const s = STATUS[game.status];
      facts.push(<Fact key="status" note={[game.status !== 'unset' && 'status', game.rating !== null && 'rating'].filter(Boolean).join(' and ').replace(/^/, 'your ')} value={<>
        {game.status !== 'unset' && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: s.color, borderRadius: 6, padding: '1px 8px', fontSize: 14, lineHeight: '19px' }}><span style={{ fontSize: 10, display: 'inline-flex' }}>{s.icon}</span>{s.label}</span>}
        {game.rating !== null && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><FaStar style={{ color: '#fbbf24', fontSize: 14 }} />{game.rating / 2}</span>}
      </>} />);
    }
  } else if (game?.connected) facts.push(<Fact key="none" value="Not in Vestigo yet" note="Open to add it or pick the right game" />);
  if (about?.proton) { const t = TIERS[about.proton.tier] ?? { label: about.proton.tier, color: '#fff' }; facts.push(<Fact key="proton" value={t.label} color={t.color} note="on ProtonDB" />); }
  if (about?.players) facts.push(<Fact key="players" value={about.players.toLocaleString()} note="playing now" />);
  const line = !facts.length ? null : (
    <Focusable
      onActivate={() => openGame(tile)} onOKActionDescription="Open Vestigo" noFocusRing
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onMouseEnter={() => setFocused(true)} onMouseLeave={() => setFocused(false)}
      style={{
        position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: 26, minHeight: 60, padding: '7px 24px', boxSizing: 'border-box', overflow: 'hidden', cursor: 'pointer', color: '#fff',
        background: focused ? 'linear-gradient(90deg, rgba(118,86,255,.55), rgba(15,163,199,.38))' : 'linear-gradient(90deg, rgba(52,40,110,.82), rgba(18,26,38,.86) 45%)',
        boxShadow: focused ? 'inset 0 0 0 2px #fff' : 'inset 0 1px 0 rgba(255,255,255,.07)', 
      }}>
      <Mark size={26} />
      {facts}
      {game?.matched && game.stale && <div style={{ marginLeft: 'auto', fontSize: 12, color: '#b4bccb', whiteSpace: 'nowrap' }}>Offline</div>}
    </Focusable>
  );
  // (should the big one ever trip over something, the line is still there)
  return f.page_size === 'full' && game?.matched && !(game.stale && !game.history) ? <Safe name="full card" instead={line}><GameTiles tile={tile} game={game} about={about} f={f} /></Safe> : line;
}
