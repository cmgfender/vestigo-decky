import { ConfirmModal, DialogButton, Field, Focusable, ToggleField, showModal } from '@decky/ui';
import { useRef, useState } from 'react';
import { api, type Pick as Suggestion, type Play } from '../lib/api';
import { refresh, useNamed, useVestigo } from '../lib/store';
import { isInstalled, steamIdOf } from '../lib/steam';
import { plural, time, when } from '../lib/words';
import { Cover, Muted } from './bits';

const half = { flex: 1, minWidth: 0, padding: '8px 10px', fontSize: 14 } as const;
const line = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const;

const stamp = (at: number) => `${when(at)} · ${new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
const actions = { display: 'flex', gap: 8, marginTop: 8 };
const primary = { ...half, background: 'linear-gradient(110deg, #6043d7, #2467af)', color: '#fff' };
const card = { background: 'rgba(144,166,218,.09)', padding: 12, borderRadius: 8, minWidth: 0, overflowWrap: 'anywhere' } as const;

function useAction() {
  const active = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (work: () => Promise<{ ok: boolean; error?: string }>, done?: () => void) => {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError('');
    try {
      const r = await work();
      if (r.ok) done?.();
      else setError(r.error || 'Open Plays to check this session.');
    } catch { setError('Couldn’t reach the plugin. Check Plays before trying again.'); }
    finally { await refresh(); active.current = false; setBusy(false); }
  };
  return { run, busy, warning: error && <Muted style={{ marginTop: 6, color: '#ffb4ad' }}>{error}</Muted> };
}

/** One sitting is selected. Remembering an answer never changes another waiting play. */
export function PlayDecision({ play, done }: { play: Pick<Play, 'id' | 'appid' | 'name' | 'minutes'> & { start?: number }; done?: () => void }) {
  const [remember, setRemember] = useState(false);
  const { run, busy, warning } = useAction();
  const answer = (log: boolean) => run(() => api.answer(play.appid, log, play.id, remember), done);
  return <div style={card}>
    <div style={{ fontWeight: 700, fontSize: done ? 21 : 16 }}>Log {play.name}?</div>
    <div style={{ color: '#cad7ee', marginTop: 3 }}>{time(play.minutes)}{play.start ? ' · ' + stamp(play.start) : ''}</div>
    <ToggleField label="Remember for this game" checked={remember} disabled={busy} onChange={setRemember} />
    <Muted>{remember ? 'Applies to this play and future plays. Earlier plays stay separate.' : 'Only this play will change.'}</Muted>
    <Focusable flow-children="row" style={actions}>
      <DialogButton disabled={busy} style={primary} onClick={() => answer(true)}>{remember ? 'Always log' : 'Log once'}</DialogButton>
      <DialogButton disabled={busy} style={half} onClick={() => answer(false)}>{remember ? 'Never log' : 'Skip once'}</DialogButton>
    </Focusable>
    {warning}
  </div>;
}

function Review({ play }: { play: Play }) {
  const { busy, run, warning } = useAction();
  const drop = () => showModal(<ConfirmModal strTitle="Remove this play from the Deck?"
    strDescription={`${play.title} · ${time(play.minutes)} · ${stamp(play.start)}. This removes only the local copy. Your server library stays unchanged.`}
    strOKButtonText="Remove play" onOK={() => { run(() => api.play('drop', play.id)); }} />);
  return <div style={card}>
    <div style={{ color: '#ffce86', fontSize: 13, fontWeight: 600 }}>Needs review</div>
    <div style={{ fontWeight: 700 }}>{play.title} · {time(play.minutes)}</div>
    <Muted style={{ marginBottom: 6 }}>{stamp(play.start)}</Muted>
    <Muted>{play.error || 'Vestigo couldn’t save this play.'}</Muted>
    <Focusable flow-children="row" style={actions}>
      <DialogButton disabled={busy} style={primary} onClick={() => run(() => api.play('retry', play.id))}>Try again</DialogButton>
      <DialogButton disabled={busy} style={half} onClick={drop}>Remove…</DialogButton>
    </Focusable>
    {warning}
  </div>;
}

function Queue({ plays, compact }: { plays: Play[]; compact: boolean }) {
  const state = useVestigo();
  const { busy, run, warning } = useAction();
  if (!state?.connection) return null;
  const connection = state.connection;
  const message = state.online === false ? 'Offline. Vestigo will retry when you reconnect.' : 'Vestigo will send these automatically.';
  const clock = plays.find((p) => p.error)?.error;
  return <div style={card}>
    <div style={{ color: '#9cd5ff', fontWeight: 600 }}>Saved on this Deck</div>
    <div style={{ margin: '3px 0 6px' }}>{plural(plays.length, 'play')} · {time(plays.reduce((n, p) => n + p.minutes, 0))}</div>
    <Muted>{clock || message}</Muted>
    {!compact && plays.map((p) => <Field key={p.id} focusable label={p.title} description={p.error || stamp(p.start)}><b>{time(p.minutes)}</b></Field>)}
    <DialogButton disabled={busy} style={{ ...half, width: '100%', marginTop: 8 }} onClick={() => run(() => api.sendWaiting(connection))}>
      {busy ? 'Sending…' : 'Send now'}
    </DialogButton>
    {warning}
  </div>;
}

export function Waiting({ open }: { open?: () => void }) {
  const state = useVestigo();
  const pending = state?.plays.filter((p) => p.state !== 'sent') ?? [];
  if (!state || !pending.length) return null;
  if (state.refused || !state.server?.writes) return <Muted>{plural(pending.length, 'play')} saved locally. Reconnect with the original writable key to continue.</Muted>;
  const review = pending.filter((p) => p.state === 'stuck' || p.state === 'ask');
  const queued = pending.filter((p) => p.state === 'queued');
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
    {(open ? review.slice(0, 1) : review).map((p) => p.state === 'ask'
      ? <PlayDecision key={p.id} play={p} /> : <Review key={p.id} play={p} />)}
    {!!queued.length && <Queue key={state.connection} plays={queued} compact={!!open} />}
    {open && (review.length > 1 || queued.length > 0) && <DialogButton style={half} onClick={open}>View all plays ({pending.length})</DialogButton>}
  </div>;
}

export function useNext(minutes: number | null, on = true) {
  const r = useNamed<{ picks: Suggestion[] }>('next', minutes, { on, fresh: 300 });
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

