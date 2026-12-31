import { ConfirmModal, DialogButton, Field, Focusable, showModal, TextField } from '@decky/ui';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { refresh, useVestigo } from '../lib/store';
import { plural } from '../lib/words';
import { Muted } from './bits';

const actions = { display: 'flex', gap: 8, marginTop: 12 };
const button = { minWidth: 0, flex: 1, padding: '10px 6px', fontSize: 15 };

export function Server() {
  const state = useVestigo();
  if (!state) return <Muted>Checking settings…</Muted>;
  return state.server ? <Connected key={state.connection} /> : <Connect />;
}

function Connected() {
  const state = useVestigo()!;
  const [note, setNote] = useState('');
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const server = state.server!;
  const check = async () => {
    setBusy(true); setNote('');
    const r = await api.checkConnection().catch(() => null);
    await refresh();
    if (!r?.ok) setNote(r?.error ?? 'Couldn’t check the connection.');
    setBusy(false);
  };
  useEffect(() => { if (state.online === null) check(); }, []);
  const disconnect = () => showModal(<ConfirmModal strTitle="Disconnect this Deck?"
    strDescription="Play logging will stop. Your server library stays intact. Queued plays stay on this Deck with this connection. Revoke any personal API key in Vestigo settings."
    strOKButtonText="Disconnect" onOK={async () => {
      setBusy(true);
      const r = await api.disconnect().catch(() => null);
      if (!r?.ok) setNote(r?.error ?? 'Couldn’t disconnect. Try again.');
      await refresh(); setBusy(false);
    }} />);
  const sync = async () => {
    setBusy(true); setNote('Asking Vestigo…');
    const r = await api.sync().catch(() => null);
    setNote(r?.ok ? 'Vestigo is reading your accounts now.' : r?.error ?? 'Couldn’t start a sync.');
    await refresh(); setBusy(false);
  };
  const pending = state.plays.filter((p) => p.state !== 'sent').length;
  const status = state.refused ? 'Key rejected' : state.online === null ? (busy ? 'Checking…' : 'Not checked') : state.online ? 'Connected' : 'Offline';
  return <>
    <Field focusable label={server.url.replace(/^https?:\/\//, '')} description={server.writes ? `Vestigo ${server.version ?? ''}` : 'View only. This key can’t log plays or edit games.'}>
      <span style={{ color: state.refused ? '#ffb4ad' : state.online === true ? '#4ade80' : '#fbbf24', fontWeight: 600 }}>{status}</span>
    </Field>
    {state.refused && <Muted style={{ marginTop: 10 }}>Vestigo no longer accepts this key. Check the server address and sign in again.</Muted>}
    {pending > 0 && <Muted style={{ marginTop: 10 }}>{plural(pending, 'play')} waiting on this Deck. If you use a personal key, reconnect with the same key to resume.</Muted>}
    {note && <Muted style={{ marginTop: 10 }}>{note}</Muted>}
    {again ? <Connect from={server.url} done={() => setAgain(false)} /> : <>
      <Focusable flow-children="row" style={actions}>
        {state.online === true && !state.refused
          ? server.writes && <DialogButton style={button} disabled={busy} onClick={sync}>Sync all accounts</DialogButton>
          : <DialogButton style={button} disabled={busy} onClick={check}>Check connection</DialogButton>}
        <DialogButton style={button} disabled={busy} onClick={() => { setAgain(true); setNote(''); }}>{state.refused ? 'Sign in again' : 'Change connection'}</DialogButton>
        <DialogButton style={button} disabled={busy} onClick={disconnect}>Disconnect</DialogButton>
      </Focusable>
    </>}
  </>;
}

type Method = '' | 'password' | 'key';

function Connect({ from = '', done }: { from?: string; done?: () => void }) {
  const [url, setUrl] = useState(from);
  const [secret, setSecret] = useState('');
  const [need, setNeed] = useState<Method>('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'' | 'find' | 'connect'>('');
  const [found, setFound] = useState<{ url: string; version: string }[] | null>(null);

  const method = (value: Method) => { setSecret(''); setNeed(value); setNote(''); };
  const address = (next: string) => {
    if (next !== url) { method(''); setUrl(next); }
  };
  const find = async () => {
    setBusy('find'); setNote('');
    const r = await api.find().catch(() => null);
    setBusy('');
    if (!r?.ok) { setNote(r?.error ?? 'Couldn’t search this network. Enter the address below.'); return; }
    setFound(r.data);
    if (r.data.length === 1) setUrl((u) => u || r.data[0].url);
  };
  useEffect(() => { if (!from) find(); }, []);

  const connect = async () => {
    if (busy) return;
    setBusy('connect'); setNote(''); setSecret('');
    const r = await api.connect(url, need === 'password' ? secret : '', need === 'key' ? secret.trim() : '').catch(() => null);
    if (r?.ok) { await refresh(); done?.(); }
    else {
      if (r?.code === 'needs_password' || r?.code === 'needs_key') method(r.code === 'needs_key' ? 'key' : 'password');
      setNote(r?.error ?? 'Couldn’t connect. Try again.');
    }
    setBusy('');
  };
  const ready = !!url.trim() && (need === 'key' ? !!secret.trim() : !need || !!secret);
  return <>
    <Muted style={{ margin: '12px 0', fontSize: 15 }}>Use the address you open Vestigo with. In a household, use an API key from your own profile.</Muted>
    {busy === 'find' && <Muted>Looking for Vestigo on your network…</Muted>}
    {found?.map((s) => <Field key={s.url} label={s.url.replace(/^https?:\/\//, '')} description={`Vestigo ${s.version}, on your network`} childrenContainerWidth="min"><DialogButton disabled={!!busy} onClick={() => address(s.url)}>Use address</DialogButton></Field>)}
    {found && !found.length && <Muted>No servers found. You can still type the address.</Muted>}
    <div style={{ marginTop: 12 }}><TextField label="Address" value={url} onChange={(e) => { if (busy !== 'connect') address(e.target.value); }} placeholder="192.168.1.20:7720" /></div>
    {need && <div style={{ marginTop: 8 }}><TextField key={need} label={need === 'key' ? 'API key' : 'Password'} bIsPassword value={secret} onChange={(e) => { if (!busy) setSecret(e.target.value); }}
      description={need === 'key' ? 'In Vestigo, open Settings → API keys. Choose full access to log plays or read-only to browse.' : 'Used once to make a key for this Deck. Your password isn’t saved.'} /></div>}
    {note && <Muted style={{ margin: '10px 0', color: '#ffd9a8' }}>{note}</Muted>}
    <Focusable flow-children="row" style={actions}>
      <DialogButton style={button} disabled={!!busy || !ready} onClick={() => connect()}>{busy === 'connect' ? 'Connecting…' : 'Connect'}</DialogButton>
      <DialogButton style={button} disabled={!!busy || !url.trim()} onClick={() => method(need === 'key' ? '' : 'key')}>{need === 'key' ? 'Back' : 'Use API key'}</DialogButton>
      <DialogButton style={button} disabled={!!busy} onClick={find}>Look again</DialogButton>
      {done && <DialogButton style={button} disabled={!!busy} onClick={done}>Cancel</DialogButton>}
    </Focusable>
  </>;
}
