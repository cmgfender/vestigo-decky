import { DialogButton, Focusable } from '@decky/ui';
import { useState } from 'react';
import { api, type Pick, type Play } from '../lib/api';
import { useNamed, useVestigo } from '../lib/store';
import { isInstalled, steamIdOf } from '../lib/steam';
import { time } from '../lib/words';
import { Cover, Muted } from './bits';

const half = { flex: 1, minWidth: 0, padding: '8px 10px', fontSize: 14 } as const;
const line = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const;

/** Plays that wait for an answer or for the server. */
export function Waiting() {
  const plays = useVestigo()?.plays ?? [];
  const [error, setError] = useState('');
  const run = async (work: Promise<{ ok: boolean; error?: string }>) => { const r = await work; setError(r.ok ? '' : r.error ?? ''); };
  const ask = new Map<number, Play[]>();
  for (const p of plays) if (p.state === 'ask') ask.set(p.appid, [...(ask.get(p.appid) ?? []), p]);
  const queued = plays.filter((p) => p.state === 'queued');
  const stuck = plays.filter((p) => p.state === 'stuck');
  if (!ask.size && !queued.length && !stuck.length) return null;
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
    {[...ask].map(([appid, list]) => <div key={appid}>
      <div style={{ fontWeight: 600 }}>{`Log ${list[0].name}?`}</div>
      <Muted style={{ marginBottom: 6 }}>{`${time(list.reduce((n, p) => n + p.minutes, 0))} played. You are asked once per game.`}</Muted>
      <Focusable flow-children="row" style={{ display: 'flex', gap: 8 }}><DialogButton style={half} onClick={() => run(api.answer(appid, true, list[0].id))}>Yes, log it</DialogButton><DialogButton style={half} onClick={() => run(api.answer(appid, false, list[0].id))}>Never</DialogButton></Focusable>
    </div>)}
    {stuck.map((p) => <div key={p.id}>
      <div style={{ fontWeight: 600 }}>{`${p.title}, ${time(p.minutes)}`}</div><Muted style={{ marginBottom: 6 }}>{`Not logged: ${p.error ?? 'the server said no.'}`}</Muted>
      <Focusable flow-children="row" style={{ display: 'flex', gap: 8 }}><DialogButton style={half} onClick={() => run(api.play('retry', p.id))}>Try again</DialogButton><DialogButton style={half} onClick={() => run(api.play('drop', p.id))}>Leave it out</DialogButton></Focusable>
    </div>)}
    {!!queued.length && <Muted>{`${time(queued.reduce((n, p) => n + p.minutes, 0))} of play waits for your server and is sent by itself.`}</Muted>}
    {error && <Muted style={{ color: '#ffb4ad' }}>{error}</Muted>}
  </div>;
}

export function useNext(minutes: number | null, on = true) {
  const r = useNamed<{ picks: Pick[] }>('next', minutes, { on, fresh: 300 });
  const picks = (r.data?.picks ?? []).map((p) => { const appid = steamIdOf(p.launch_url); return { ...p, appid, here: !!appid && isInstalled(appid) }; });
  return { ...r, picks: [...picks].sort((a, b) => Number(b.here) - Number(a.here)) };
}

export function PlayRow({ title, cover, note, side, big }: { title: string; cover: string | null; note: string; side?: string; big?: boolean }) {
  return <div style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', minWidth: 0 }}>
    <Cover url={cover} title={title} width={big ? 44 : 30} />
    <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 600, fontSize: big ? 17 : 15, ...line }}>{title}</div><Muted style={{ whiteSpace: 'normal', fontSize: big ? 14 : 12, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{note}</Muted></div>
    {side && <div style={{ fontSize: 14, whiteSpace: 'nowrap', color: '#d5dae4' }}>{side}</div>}
  </div>;
}

