import { ConfirmModal, DialogButton, Field, Focusable, showModal, TextField } from '@decky/ui';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { refresh, useVestigo } from '../lib/store';
import { plural } from '../lib/words';
import { Muted } from './bits';

export function Server() {
  const server = useVestigo()?.server;
  return server ? <Connected /> : <Connect />;
}

function Connected() {
  const state = useVestigo()!;
  const [note, setNote] = useState('');
  const [again, setAgain] = useState(false);
  if (again || state.refused) return <><Muted style={{ marginBottom: 12, color: '#ffb4ad', fontSize: 15 }}>{state.refused ? 'Your server no longer takes this device\'s key. Connect again to carry on. Nothing you played is lost.' : 'Connect to another server, or again to this one.'}</Muted><Connect from={state.server!.url} done={() => setAgain(false)} /></>;
  return <>
    <Field focusable label={state.server!.url.replace(/^https?:\/\//, '')} description={`Vestigo ${state.server!.version ?? ''}${state.server!.writes ? '' : ', view only: this key can\'t change or log anything'}`}>
      <span style={{ color: state.online === false ? '#fbbf24' : '#4ade80', fontWeight: 600 }}>{state.online === false ? 'Can\'t be reached' : 'Connected'}</span>
    </Field>
    {state.online === false && <Muted style={{ margin: '10px 0' }}>What you play is kept here and sent when the server is back.</Muted>}
    <Focusable flow-children="row" style={{ display: 'flex', gap: 8, marginTop: 14 }}>
      <DialogButton onClick={async () => { setNote('Asking…'); const r = await api.sync(); setNote(r.ok ? 'Vestigo is reading your accounts now.' : r.error); }}>Sync all accounts</DialogButton>
      <DialogButton onClick={() => setAgain(true)}>Change server</DialogButton>
      <DialogButton onClick={() => showModal(<ConfirmModal strTitle="Disconnect this device?" strDescription="Its key is taken back. Your library on the server stays as it is." strOKButtonText="Disconnect" onOK={async () => { await api.disconnect(); refresh(); }} />)}>Disconnect</DialogButton>
    </Focusable>
    {note && <Muted style={{ marginTop: 10 }}>{note}</Muted>}
  </>;
}

function Connect({ from = '', done }: { from?: string; done?: () => void }) {
  const [url, setUrl] = useState(from);
  const [secret, setSecret] = useState('');
  const [need, setNeed] = useState<'' | 'password' | 'key'>('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'' | 'find' | 'connect'>('');
  const [found, setFound] = useState<{ url: string; version: string }[] | null>(null);

  const find = async () => {
    setBusy('find'); setNote('');
    const r = await api.find().catch(() => null);
    setBusy('');
    if (!r?.ok) { setNote(r?.error ?? 'Looking for servers did not work.'); return; }
    setFound(r.data);
    if (r.data.length === 1) setUrl((u) => u || r.data[0].url);
  };
  useEffect(() => { if (!from) find(); }, []);

  const connect = async (to = url) => {
    setUrl(to); setBusy('connect'); setNote('');
    const r = await api.connect(to, need === 'password' ? secret : '', need === 'key' ? secret : '').catch(() => null);
    setBusy('');
    if (r?.ok) { setNote(`Connected. ${plural(r.data.games, 'game')} found.`); await refresh(); done?.(); return; }
    if (r?.code === 'needs_password' || r?.code === 'needs_key') { setNeed(r.code === 'needs_key' ? 'key' : 'password'); setSecret(''); }
    setNote(r?.error ?? 'That did not work. Try again.');
  };

  return <>
    <Muted style={{ marginBottom: 12, fontSize: 15 }}>Vestigo runs on your own server. This plugin talks to that server only.</Muted>
    {busy === 'find' && <Muted>Looking for Vestigo on your network…</Muted>}
    {found?.map((s) => <Field key={s.url} label={s.url.replace(/^https?:\/\//, '')} description={`Vestigo ${s.version}, on your network`} childrenContainerWidth="min"><DialogButton disabled={!!busy} onClick={() => connect(s.url)}>Connect</DialogButton></Field>)}
    {found && !found.length && <Muted>None found by itself. Type the address you open Vestigo with.</Muted>}
    <div style={{ marginTop: 12 }}><TextField label="Address" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="192.168.1.20:7720" /></div>
    {need && <div style={{ marginTop: 8 }}><TextField label={need === 'key' ? 'API key' : 'Password'} bIsPassword value={secret} onChange={(e) => setSecret(e.target.value)}
      description={need === 'key' ? 'Make one in Vestigo under Settings, API keys. It must be allowed to make changes.' : 'Used once to make a key for this device. The password is not kept.'} /></div>}
    {note && <Muted style={{ margin: '10px 0', color: '#ffd9a8' }}>{note}</Muted>}
    <Focusable flow-children="row" style={{ display: 'flex', gap: 8, marginTop: 14 }}>
      <DialogButton disabled={!!busy || !url.trim() || (!!need && !secret)} onClick={() => connect()}>{busy === 'connect' ? 'Connecting…' : 'Connect'}</DialogButton>
      <DialogButton disabled={!!busy} onClick={find}>Look again</DialogButton>
      {!need && <DialogButton onClick={() => { setNeed('key'); setNote(''); }}>I have an API key</DialogButton>}
      {done && <DialogButton onClick={done}>Cancel</DialogButton>}
    </Focusable>
  </>;
}
