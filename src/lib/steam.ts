// What this device's Steam knows. Everything here is read with a net under it: Steam renames things.
const SHORTCUT = 1073741824;
const GAME = 1, DEMO = 8;

export interface Tile { appid: number; name: string; steam: boolean }

type Overview = { appid?: number; display_name?: string; app_type?: number; local_per_client_data?: { installed?: boolean }; per_client_data?: { clientid?: string; installed?: boolean }[] } | null | undefined;

/** A game as Vestigo's background part names it; null for tools, soundtracks, videos and the like. */
export function tileOf(o: Overview): Tile | null {
  const appid = Number(o?.appid);
  if (!appid || !o?.display_name) return null;
  const shortcut = o.app_type === SHORTCUT || appid >= 0x80000000;
  if (!shortcut && o.app_type !== undefined && o.app_type !== GAME && o.app_type !== DEMO) return null;
  return { appid, name: o.display_name, steam: !shortcut };
}

export function overviewOf(appid: number): Overview {
  try { return (window as any).appStore?.GetAppOverviewByAppID?.(appid) ?? null; } catch { return null; }
}

export function isInstalled(appid: number): boolean {
  const o = overviewOf(appid);
  return !!(o?.local_per_client_data?.installed ?? o?.per_client_data?.some((c) => c.clientid === '0' && c.installed));
}

/** The Steam number in steam://rungameid/1145360, when this library has that game. */
export function steamIdOf(launchUrl: string | null | undefined): number | null {
  const id = Number(/^steam:\/\/rungameid\/(\d+)$/.exec(launchUrl ?? '')?.[1]);
  return id && overviewOf(id) ? id : null;
}

function running(): Tile[] {
  const w = window as any;
  const list = w.SteamUIStore?.RunningApps;
  const apps: Overview[] = Array.isArray(list) ? list : list?.length ? Array.from(list as ArrayLike<Overview>) : [];
  return apps.map(tileOf).filter((t): t is Tile => !!t);
}

/**
 * Tells which games started and stopped. Steam's own notice says a game changed but gives a non-Steam game
 * the number 0, so the notice only says when to look at the list of running games; a slow look finds what it missed.
 */
export function watchGames(on: { first: (now: Tile[]) => void; started: (t: Tile) => void; stopped: (t: Tile) => void }, slower: () => boolean = () => false): () => void {
  let known: Map<number, Tile> | null = null;
  const look = () => {
    if (!(window as any).SteamUIStore) return; // (Steam's screen is still loading)
    let now: Map<number, Tile>;
    try { now = new Map(running().map((t) => [t.appid, t])); } catch { return; }
    if (!known) { known = now; on.first([...now.values()]); return; }
    const before = known;
    known = now;
    for (const [id, t] of before) if (!now.has(id)) on.stopped(t);
    for (const [id, t] of now) if (!before.has(id)) on.started(t);
  };
  look();
  let every: ReturnType<typeof setTimeout>;
  const again = () => { every = setTimeout(() => { look(); again(); }, slower() ? 30_000 : 5000); };
  again();
  const soon: ReturnType<typeof setTimeout>[] = [];
  let notice: { unregister?: () => void } | undefined;
  try {
    notice = (window as any).SteamClient?.GameSessions?.RegisterForAppLifetimeNotifications?.(() => {
      look();
      soon.push(setTimeout(look, 500));
      if (soon.length > 20) soon.splice(0, 10);
    });
  } catch { /* the slow look does it */ }
  return () => { clearTimeout(every); soon.forEach(clearTimeout); try { notice?.unregister?.(); } catch { /* gone already */ } };
}

/** Calls when the charger goes in or out. Steam says more (each percent), which is not passed on. */
export function watchPower(changed: () => void): () => void {
  let was: unknown;
  try {
    const notice = (window as any).SteamClient?.System?.RegisterForBatteryStateChanges?.((b: any) => {
      const now = b?.eACState;
      if (now !== was) { was = now; changed(); }
    });
    return () => { try { notice?.unregister?.(); } catch { /* gone already */ } };
  } catch { return () => {}; } // (then it is seen when the quick menu opens, or at the next look at a running game)
}

/** The Steam number in a cover's address. */
export const coverApp = (url: string | null | undefined) => Number(/\/apps\/(\d+)\//.exec(url ?? '')?.[1]) || null;
/** A game from Vestigo's own lists: this Steam's tile when it has it, else minus its number in Vestigo. */
export function tileFor(g: { id: number; title: string; cover: string | null }): Tile {
  const app = coverApp(g.cover);
  return app && overviewOf(app) ? { appid: app, name: g.title, steam: true } : { appid: -g.id, name: g.title, steam: false };
}
