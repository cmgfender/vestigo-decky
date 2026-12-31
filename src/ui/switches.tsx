import { toaster } from '@decky/api';
import { ConfirmModal, DialogButton, DropdownItem, Focusable, showModal, SliderField, ToggleField } from '@decky/ui';
import { useEffect, useRef, useState } from 'react';
import { api, type Corner, type Features } from '../lib/api';
import { setFeature, setFeatures, useFeatures, useVestigo, useSaving } from '../lib/store';
import { time } from '../lib/words';
import { Muted } from './bits';

type Key = keyof Features;
interface Switch { key: Key; label: string; about: string; under?: Key }

export const SWITCHES: Record<'page' | 'library' | 'play' | 'quick', Switch[]> = {
  page: [
    { key: 'page', label: 'Vestigo card', about: 'The card on every game\'s page, between the picture and the Play button.' },
    { key: 'page_time', under: 'page', label: 'Your time', about: 'On every platform, not only Steam.' },
    { key: 'page_left', under: 'page', label: 'Time left', about: 'How long the main story takes, and how much of it you still have.' },
    { key: 'page_history', under: 'page', label: 'Your last year', about: 'A bar for each month, and when you last played.' },
    { key: 'page_achievements', under: 'page', label: 'Achievements', about: 'How many you have, as Vestigo counts them.' },
    { key: 'page_status', under: 'page', label: 'Status and rating', about: 'Playing, beaten, dropped and so on, and your stars.' },
    { key: 'page_reviews', under: 'page', label: 'Steam reviews', about: 'What share of players recommend it, as Vestigo knows it.' },
    { key: 'page_proton', under: 'page', label: 'ProtonDB rating', about: 'How well it runs on Linux. Asks protondb.com about the game.' },
    { key: 'page_players', under: 'page', label: 'Playing now', about: 'How many people are in the game. Asks Steam.' },
    { key: 'page_tip', under: 'page', label: 'What is close', about: 'One line below: a round number of hours, the easiest achievement left, the series.' },
    { key: 'page_tint', under: 'page', label: 'Colours of the game', about: 'The card and the game\'s Vestigo page take their colour from its picture.' },
  ],
  library: [
    { key: 'home', label: 'Vestigo on Home', about: 'A row under your recent games: carry on, play next, your week and what is coming up.' },
    { key: 'badges', label: 'Status on covers', about: 'A small sign on each cover: playing, beaten, 100%, dropped.' },
    { key: 'badge_backlog', under: 'badges', label: 'Backlog too', about: 'Also mark the games you still want to get to.' },
    { key: 'badge_hours', label: 'Hours on covers', about: 'Your hours on every platform, above or below the status sign.' },
    { key: 'menu', label: 'Vestigo in the game menu', about: 'Press the menu button on any game to set its status or see your time.' },
  ],
  play: [
    { key: 'log_other', label: 'Log non-Steam games', about: 'Emulators, Epic, GOG and everything else you added to Steam. Sleep and pauses are left out.' },
    { key: 'ask_first', under: 'log_other', label: 'Ask before logging', about: 'Choose after each play or remember a choice for that game.' },
    { key: 'log_steam', label: 'Log Steam games from here', about: 'Only if your Steam account is not linked in Vestigo. Otherwise the hours would count twice.' },
    { key: 'sync_after', label: 'Update after a Steam game', about: 'Vestigo reads your Steam account shortly after you stop. With live presence on, your server does this by itself and nothing is asked twice.' },
    { key: 'summary', label: 'Summary when you stop', about: 'How long you played, and your total.' },
    { key: 'celebrate', label: 'Celebrate round hours', about: 'A note when you pass 10, 50, 100 hours and so on in a game.' },
    { key: 'breaks', label: 'Break reminder', about: 'A small note while you play.' },
    { key: 'limit', label: 'Daily limit reminder', about: 'A note when today\'s play passes your limit. It never closes a game.' },
  ],
  quick: [
    { key: 'quick_now', label: 'What is running', about: 'The game you are in and how long you have played.' },
    { key: 'quick_pause', under: 'quick_now', label: 'Pause button', about: 'Freezes a game completely, even one with no pause of its own. Online games will disconnect.' },
    { key: 'quick_today', label: 'Today and this week', about: 'Your minutes per day, on every platform.' },
    { key: 'quick_next', label: 'Play next', about: 'Three games Vestigo would pick, the installed ones first.' },
    { key: 'quick_timer', label: 'Timer', about: 'For play Vestigo can\'t see, such as a board game or an old console.' },
    { key: 'quick_fact', label: 'Did you know', about: 'Something Vestigo noticed about how you play. Another one each time.' },
    { key: 'quick_tidy', label: 'Status suggestions', about: 'Such as a game with every achievement that is not marked completed. One press sets it.' },
    { key: 'quick_recent', label: 'Last plays', about: 'What you played lately.' },
  ],
};

export function Toggle({ item }: { item: Switch }) {
  const f = useFeatures();
  if (!f) return null;
  const off = !!item.under && !f[item.under];
  return <ToggleField label={item.label} description={item.about} indentLevel={item.under ? 1 : 0} checked={!!f[item.key]} disabled={off}
    onChange={async (on) => { const wrong = await setFeature(item.key, on as never); if (wrong) toaster.toast({ title: 'Vestigo', body: wrong, duration: 8000 }); }} />;
}

/** A slider that saves once it rests. */
function Minutes({ name, label, min, max, step }: { name: 'break_minutes' | 'limit_minutes'; label: string; min: number; max: number; step: number }) {
  const saved = useFeatures()?.[name] ?? min;
  const [n, set] = useState(saved);
  const later = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => { set(saved); }, [saved]);
  return <SliderField label={label} description={time(n)} indentLevel={1} value={n} min={min} max={max} step={step}
    onChange={(v) => { set(v); clearTimeout(later.current); later.current = setTimeout(() => setFeature(name, v), 500); }} />;
}

export function Switches({ group }: { group: keyof typeof SWITCHES }) {
  const f = useFeatures();
  return <>
    {SWITCHES[group].filter((s) => s.key !== 'menu').map((s) => <Toggle key={s.key} item={s} />)}
    {group === 'page' && f?.page && <DropdownItem indentLevel={1} label="Card size" description="Full shows charts. Slim is one line and leaves more room for the picture." selectedOption={f.page_size}
      rgOptions={[{ data: 'full', label: 'Full' }, { data: 'slim', label: 'Slim' }]} onChange={(o) => setFeature('page_size', o.data as 'full' | 'slim')} />}
    {group === 'library' && (f?.badges || f?.badge_hours) && <DropdownItem indentLevel={1} label="Corner" description="Where the status sign sits. The hours go above or below it." selectedOption={f.badge_corner}
      rgOptions={[['top-left', 'Top left'], ['top-right', 'Top right'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right']].map(([data, label]) => ({ data, label }))}
      onChange={(o) => setFeature('badge_corner', o.data as Corner)} />}
    {group === 'library' && <Toggle item={SWITCHES.library.find((s) => s.key === 'menu')!} />}
    {group === 'play' && f?.breaks && <Minutes name="break_minutes" label="Remind me every" min={15} max={240} step={15} />}
    {group === 'play' && f?.limit && <Minutes name="limit_minutes" label="Daily limit" min={15} max={720} step={15} />}
    {group === 'play' && <Never />}
  </>;
}

function Never() {
  const state = useVestigo();
  const never = state?.never ?? [];
  if (!never.length || !state?.connection || !state.server?.writes || state.refused) return null;
  const connection = state.connection;
  const restore = async (appid: number, name: string) => {
    const r = await api.setRule(connection, appid, name, 'default').catch(() => null);
    if (!r?.ok) toaster.toast({ title: 'Vestigo', body: r?.error ?? 'Couldn’t change logging. Try again.' });
  };
  return <><Muted style={{ margin: '16px 0 6px' }}>Games you keep out of Vestigo</Muted>
    <Focusable style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{never.map((n) => (
      <DialogButton key={n.appid} onClick={() => restore(n.appid, n.name)} style={{ display: 'flex', justifyContent: 'space-between' }}><span>{n.name}</span><span style={{ opacity: .7 }}>{state.features.ask_first ? 'Ask again' : 'Log again'}</span></DialogButton>))}</Focusable></>;
}

export function Everything() {
  const saving = useSaving();
  const sure = (title: string, about: string, yes: () => void) => showModal(<ConfirmModal strTitle={title} strDescription={about} strOKButtonText="Yes" onOK={yes} />);
  return <>
    <Muted style={{ marginBottom: 12, fontSize: 15 }}>Every part of Vestigo has its own switch. Turn off what you don't want and it is gone, without a restart.</Muted>
    <Focusable flow-children="row" style={{ display: 'flex', gap: 8 }}>
      <DialogButton onClick={() => sure('Turn everything on?', 'Every switch goes on, except logging Steam games from here: with a linked Steam account that would count them twice.', () => setFeatures(api.setAll(true)))}>All on</DialogButton>
      <DialogButton onClick={() => sure('Turn everything off?', 'Vestigo stays installed and connected but shows and logs nothing.', () => setFeatures(api.setAll(false)))}>All off</DialogButton>
      <DialogButton onClick={() => sure('Back to how it came?', 'Every switch goes back to its first setting. Your server stays connected.', () => setFeatures(api.resetFeatures()))}>Defaults</DialogButton>
    </Focusable>
    <div style={{ height: 12 }} /><Toggle item={{ key: 'light', label: 'Potato mode', about: 'Leaves out the big pictures, the colours taken from them and all motion. For when every bit of speed and network counts.' }} />
    <Toggle item={{ key: 'battery', label: 'Battery saver', about: `Everything Potato mode does, and less work behind it: no ProtonDB or player counts, and far fewer looks and saves. Only while you are unplugged; it stops by itself on the charger.${saving ? ' It is working now.' : ''}` }} />
    {([['page', 'Game pages'], ['library', 'Home and library'], ['play', 'While you play'], ['quick', 'Quick menu']] as const).map(([group, title]) => <div key={group}>
      <div style={{ margin: '22px 0 4px', fontSize: 18, fontWeight: 700 }}>{title}</div><Switches group={group} /></div>)}
  </>;
}
