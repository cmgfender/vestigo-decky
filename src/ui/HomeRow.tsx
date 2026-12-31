import { Focusable } from '@decky/ui';
import { type CSSProperties, type ReactNode, useState } from 'react';
import { type Glance, type Said as Parts } from '../lib/api';
import { hero } from '../lib/art';
import { getState, useFeatures, useNamed, useVestigo } from '../lib/store';
import { coverApp, tileFor } from '../lib/steam';
import { useTint, VIOLET } from '../lib/tint';
import { plural, time } from '../lib/words';
import { Bar, Cover, Mark } from './bits';
import { openGame, openPick } from './open';
import { cap, small } from './parts';
import { useNext } from './plays';
import { go } from './QuickMenu';
import { Said, standsAlone } from './Said';

const cut: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
const two: CSSProperties = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' };

function Card({ title, grow = 1, background, art, onPress, children }: { title: string; grow?: number; background?: string; art?: number | null; onPress: () => void; children: ReactNode }) {
  const [on, set] = useState(false);
  return <Focusable onActivate={onPress} noFocusRing onFocus={() => set(true)} onBlur={() => set(false)} onMouseEnter={() => set(true)} onMouseLeave={() => set(false)}
    style={{ position: 'relative', flex: `${grow} 1 0`, minWidth: 0, height: 118, boxSizing: 'border-box', padding: '11px 14px', borderRadius: 8, overflow: 'hidden', cursor: 'pointer', background: background ?? 'linear-gradient(150deg,#252b3b,#171c28)',
      display: 'flex', flexDirection: 'column', transform: on ? 'scale(1.025)' : 'none', transition: getState()?.features.light ? undefined : 'transform .16s ease-out', boxShadow: on ? '0 0 0 3px #fff, 0 10px 26px rgba(0,0,0,.5)' : 'inset 0 0 0 1px rgba(255,255,255,.08)' }}>
    {art && <img src={hero(art)} alt="" decoding="async" onError={(e) => { e.currentTarget.style.display = 'none'; }} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: '70% 30%', opacity: .85 }} />}
    {art && <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(10,13,20,.9), rgba(10,13,20,.05))' }} />}
    <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}><div style={{ ...cap, color: '#c3cbdb', marginBottom: 5 }}>{title}</div>{children}</div>
  </Focusable>;
}
const Foot = ({ children }: { children: ReactNode }) => <div style={{ marginTop: 'auto' }}>{children}</div>;

export function HomeRow() {
  const state = useVestigo();
  return state?.features.home && state.server && !state.refused ? <Row /> : null;
}

function Row() {
  const { data, error } = useNamed<Glance>('glance', null, { fresh: 120 });
  const found = useNamed<{ findings: { id: string; title: string; parts: Parts }[] }>('findings', null, { fresh: 900 }).data?.findings.filter(standsAlone) ?? [];
  const pick = useNext(null).picks.find((p) => p.game_id !== data?.playing?.game_id);
  const [turn] = useState(() => Math.floor(Math.random() * 1000));
  const now = data?.playing, app = coverApp(now?.cover);
  const light = !!useFeatures()?.light, tint = useTint(app, !light);
  // (its room is kept from the start: nothing under it jumps when the numbers arrive)
  if (!data) return error ? null : <div style={{ height: 166 }} />;
  const fact = found.length ? found[turn % found.length] : null, mile = data.milestones?.[0], most = Math.max(1, ...data.week.days.map((d) => d.minutes));
  const ahead = now?.forecast?.state !== 'past' && now?.forecast?.remaining_minutes ? now.forecast : null;
  return <div className="vestigo-home" style={{ padding: '6px 40px 14px', color: '#fff' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 7, margin: '0 0 8px', fontSize: 14, fontWeight: 700, color: VIOLET.glow }}><Mark size={16} />Vestigo
      {data.streak.current > 1 && <span style={{ ...small, marginLeft: 8, fontWeight: 400 }}>{`${plural(data.streak.current, 'day')} in a row`}</span>}</div>
    <Focusable flow-children="row" style={{ display: 'flex', gap: 12 }}>
      {now && <Card title={now.live ? 'Playing now' : 'Carry on'} grow={1.6} art={light ? null : app} background={`linear-gradient(120deg, ${tint.mid}, ${tint.deep})`} onPress={() => openGame(tileFor({ id: now.game_id, title: now.title, cover: now.cover }))}>
        <div style={{ fontSize: 20, fontWeight: 800, lineHeight: '25px', ...cut }}>{now.title}</div>
        <Foot><div style={{ ...small, color: '#e3e7ef', marginBottom: ahead ? 5 : 0, ...cut }}>{ahead ? `${time(ahead.remaining_minutes)} left of the story` : `${time(now.week_minutes)} in the last 7 days`}</div>{ahead && <Bar percent={ahead.percent ?? 0} height={6} />}</Foot></Card>}
      <Card title="Last 7 days" onPress={() => go('/vestigo/stats')}>
        <div style={{ fontSize: 20, fontWeight: 800, lineHeight: '25px' }}>{time(data.week.minutes)}</div>
        <Foot><div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 38 }}>{data.week.days.map((d) => <div key={d.day} style={{ flex: 1, height: d.minutes ? Math.max(4, (d.minutes / most) * 38) : 3, borderRadius: 3, background: d.minutes ? 'linear-gradient(180deg,#a693ff,#5b8def)' : 'rgba(255,255,255,.16)' }} />)}</div></Foot></Card>
      {pick && <Card title="Play next" grow={1.25} onPress={() => openPick(pick)}>
        <div style={{ display: 'flex', gap: 11, minHeight: 0 }}><Cover url={pick.cover_url} title={pick.title} width={47} /><div style={{ minWidth: 0 }}><div style={{ fontSize: 16, fontWeight: 700, lineHeight: '20px', ...two }}>{pick.title}</div><div style={{ ...small, marginTop: 3, ...two }}>{pick.reasons[0]?.text}</div></div></div></Card>}
      {mile && <Card title="Coming up" onPress={() => go('/vestigo/trophies')}>
        <div style={{ fontSize: 15, fontWeight: 700, lineHeight: '20px', ...two }}>{mile.text}</div><Foot><div style={{ ...small, marginBottom: 5 }}>{`${mile.percent}% there`}</div><Bar percent={mile.percent} height={6} /></Foot></Card>}
      {fact && <Card title={fact.title} grow={1.35} onPress={() => go('/vestigo/insights')}><div style={{ fontSize: 13, lineHeight: '18px', color: '#d5dae4', display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}><Said parts={fact.parts} /></div></Card>}
    </Focusable>
  </div>;
}
