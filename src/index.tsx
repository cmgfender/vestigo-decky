import { addEventListener, definePlugin, removeEventListener, routerHook, toaster } from '@decky/api';
import { staticClasses } from '@decky/ui';
import { api } from './lib/api';
import { getState, isSaving, startStore } from './lib/store';
import { watchGames, type Tile } from './lib/steam';
import { time } from './lib/words';
import { markPassed } from './lib/tips';
import { patchCovers } from './patches/covers';
import { patchGamePage } from './patches/gamePage';
import { patchHome } from './patches/home';
import { patchMenu } from './patches/menu';
import { Mark, Muted, Safe } from './ui/bits';
import { FullPage } from './ui/FullPage';
import { askToLog, GamePage } from './ui/GamePage';
import { GAME_ROUTE, openGame } from './ui/open';
import { QuickMenu } from './ui/QuickMenu';

async function ended(tile: Tile) {
  const e = await api.stopped(tile.appid);
  if (!e || e.minutes < 1) return;
  const state = getState();
  const tracking = e.logged || (tile.steam && state?.server?.writes && state.features.sync_after);
  const mark = tracking && e.before !== null && state?.features.celebrate ? markPassed(e.before, e.before + e.minutes) : null;
  const playId = e.ask_id;
  if (e.ask && playId) {
    const minutes = e.ask_minutes ?? e.minutes;
    toaster.toast({ title: `Log ${e.name}?`, body: `${time(minutes)} played. Press to choose.`, duration: 10_000, onClick: () => askToLog(tile.appid, e.name, minutes, playId) });
  } else if (mark) {
    toaster.toast({ title: `${mark} hours in ${e.name}`, body: `You passed it just now, with ${time(e.minutes)} this time.`, duration: 8000, onClick: () => openGame(tile) });
  } else if (getState()?.features.summary) {
    const total = e.logged && state?.online === false ? ' · Saved on this Deck'
      : tracking && e.before !== null ? `, ${time(e.before + e.minutes)} in all` : '';
    toaster.toast({ title: e.name, body: `${time(e.minutes)} played${total}`, onClick: () => openGame(tile) });
  }
}

/** Where a page of ours would be, had it not tripped. */
const Lost = () => <div style={{ marginTop: 60, padding: 32 }}><Muted style={{ fontSize: 15 }}>This page could not be shown. Go back and open it again.</Muted></div>;

/** One part that fails to start must not take the others with it. */
function start(name: string, part: () => () => void): () => void {
  try { return part(); } catch (e) { console.error(`[Vestigo] ${name} did not start`, e); return () => {}; }
}

export default definePlugin(() => {
  const quiet = (work: Promise<unknown>) => { work.catch((e) => console.error('[Vestigo]', e)); };
  const parts = [
    start('store', startStore),
    start('games', () => watchGames({
      first: (now) => quiet(api.running(now)),
      started: (t) => quiet(api.started(t.appid, t.name, t.steam)),
      stopped: (t) => quiet(ended(t)),
    }, isSaving)),
    start('game page', patchGamePage),
    start('home', patchHome),
    start('covers', patchCovers),
    start('menu', patchMenu),
    start('page', () => { routerHook.addRoute('/vestigo', () => <Safe name="page" instead={<Lost />}><FullPage /></Safe>); return () => routerHook.removeRoute('/vestigo'); }),
    start('game', () => { routerHook.addRoute(GAME_ROUTE, () => <Safe name="game" instead={<Lost />}><GamePage /></Safe>); return () => routerHook.removeRoute(GAME_ROUTE); }),
    start('notes', () => {
      const a = addEventListener<[number]>('break', (m) => { toaster.toast({ title: 'Time for a break?', body: `You have played for ${time(m)}.` }); });
      const b = addEventListener<[number]>('limit', (m) => { toaster.toast({ title: 'That was your limit for today', body: `${time(m)} played today.` }); });
      return () => { removeEventListener('break', a); removeEventListener('limit', b); };
    }),
  ];
  return {
    name: 'Vestigo',
    titleView: <div className={staticClasses.Title} style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Mark size={20} />Vestigo</div>,
    content: <Safe name="quick menu"><QuickMenu /></Safe>,
    icon: <Mark size={20} />,
    onDismount() { for (const stop of parts.reverse()) { try { stop(); } catch (e) { console.error('[Vestigo]', e); } } },
  };
});
