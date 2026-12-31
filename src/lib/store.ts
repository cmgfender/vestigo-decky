import { addEventListener, removeEventListener } from '@decky/api';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api, type Answer, type Features, type State, type Status } from './api';
import { watchPower, type Tile } from './steam';

const listeners = new Set<() => void>();
let state: State | null = null;
let library = 0;
const tell = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Puts the news in place, and only what is new: whoever shows the rest is not drawn again. */
function put(next: State) {
  const changed = state && (state.connection !== next.connection || state.server?.url !== next.server?.url);
  if (state) {
    for (const k of Object.keys(next) as (keyof State)[]) if (same(state[k], next[k])) (next as any)[k] = state[k];
    if ((Object.keys(next) as (keyof State)[]).every((k) => state![k] === next[k])) return;
  }
  state = next;
  if (changed) {
    // Household members share a URL. Drop both pages and signs immediately.
    library++;
    pages.clear();
    signs.clear();
    wanted.clear();
    for (const { tell } of shown.values()) tell.forEach((f) => f());
    askAgain();
  }
  tell();
}

export const getState = () => state;
export const useVestigo = () => useSyncExternalStore(subscribe, () => state);
/** The switches alone: a cover must not be drawn again because a clock moved on. */
export const useFeatures = () => useSyncExternalStore(subscribe, () => state?.features);
/** Battery saver at work now. */
export const isSaving = () => !!state?.saving;
export const useSaving = () => useSyncExternalStore(subscribe, isSaving);
/** Draw it plain: Potato mode, or Battery saver at work. */
export const isLight = () => !!state?.features.light || isSaving();
export const useLight = () => useSyncExternalStore(subscribe, isLight);
/** True while the server can't be reached. */
export const useAway = () => useSyncExternalStore(subscribe, () => !!state?.server && state.online === false);
/** Goes up when the library changed: what is on screen reads again. */
export const useLibrary = () => useSyncExternalStore(subscribe, () => library);

let reading: Promise<void> | null = null, once_more = false, retry: ReturnType<typeof setTimeout> | undefined;
export function refresh(): Promise<void> {
  if (reading) { once_more = true; return reading; } // (what is on its way may be from before the change)
  reading = api.state().then((s) => { if (saving) missed = true; else put(s); })
    .catch((e) => { console.error('[Vestigo]', e); clearTimeout(retry); if (!state) retry = setTimeout(refresh, 5000); }) // (the background part may still be starting)
    .then(() => { reading = null; if (once_more) { once_more = false; return refresh(); } });
  return reading;
}

let saving = 0, turn = 0, missed = false;
export async function setFeature<K extends keyof Features>(key: K, value: Features[K]): Promise<string | null> {
  if (!state) return null;
  const before = state.features[key], mine = ++turn;
  put({ ...state, features: { ...state.features, [key]: value } }); // (the switch moves under the thumb)
  saving++;
  const r = await api.setFeature(key, value).catch(() => ({ ok: false as const, error: 'That was not saved.' }));
  saving--;
  if (!r.ok) put({ ...state!, features: { ...state!.features, [key]: before } });
  else if (mine === turn) put({ ...state!, features: r.data }); // (an older answer must not undo a newer press)
  if (!saving && missed) { missed = false; refresh(); }
  return r.ok ? null : r.error;
}
export async function setFeatures(work: Promise<Answer<Features>>) {
  const r = await work.catch(() => null);
  if (r?.ok && state) put({ ...state, features: r.data });
}

// ---------- the status on each cover: asked for together, a screen of covers at a time ----------
type Sign = [Status, number] | null;
const signs = new Map<number, Sign>();
const shown = new Map<number, { tile: Tile; tell: Set<() => void> }>();
const wanted = new Map<number, Tile>();
let asking: ReturnType<typeof setTimeout> | null = null;
function ask(tile: Tile) {
  wanted.set(tile.appid, tile);
  asking ??= setTimeout(async () => {
    asking = null;
    const tiles = [...wanted.values()], at = library;
    wanted.clear();
    try {
      const got = await api.statuses(tiles.map((t) => [t.appid, t.name, t.steam]));
      if (at !== library) return; // (the library changed meanwhile: they are asked again already)
      for (const t of tiles) {
        const was = signs.get(t.appid), now = got[String(t.appid)] ?? null;
        if (was !== undefined && was?.[0] === now?.[0] && was?.[1] === now?.[1]) continue;
        signs.set(t.appid, now);
        shown.get(t.appid)?.tell.forEach((f) => f());
      }
    } catch { /* asked again with the next change */ }
  }, 60);
}
/** The library changed: covers on screen ask again and keep their sign until the answer is in. The rest is forgotten. */
function askAgain() {
  for (const id of [...signs.keys()]) if (!shown.has(id)) signs.delete(id);
  for (const { tile } of shown.values()) ask(tile);
}
export function useStatus(tile: Tile, on: boolean): Sign {
  const listen = useCallback((f: () => void) => {
    if (!on) return () => {};
    const s = shown.get(tile.appid) ?? { tile, tell: new Set() };
    s.tell.add(f);
    shown.set(tile.appid, s);
    if (!signs.has(tile.appid)) ask(tile);
    return () => { s.tell.delete(f); if (!s.tell.size && shown.get(tile.appid) === s) shown.delete(tile.appid); };
  }, [tile.appid, tile.name, on]);
  return useSyncExternalStore(listen, () => (on ? signs.get(tile.appid) ?? null : null));
}

// ---------- reading a page ----------
interface Page { data: any; at: number; library: number; coming: Promise<string | null> | null }
const pages = new Map<string, Page>();
const MOST = 30;

/** Reads once for everyone who asks: who comes second waits for the same answer. Returns what went wrong. */
function fetchPage(key: string, read: () => Promise<Answer<any>>): Promise<string | null> {
  const page = pages.get(key) ?? { data: null, at: 0, library: -1, coming: null };
  if (page.coming && page.library === library) return page.coming;
  const at = library;
  page.library = at;
  const coming: Promise<string | null> = read().catch(() => ({ ok: false as const, error: 'Something went wrong. Try again.' })).then((r) => {
    if (pages.get(key) !== page) return null;
    if (page.coming === coming) page.coming = null;
    if (!r.ok) { if (page.library === at) page.library = -1; return r.error; }
    if (page.library !== at) return null; // (a newer question is out)
    if (!same(page.data, r.data)) page.data = r.data;
    page.at = Date.now();
    return null;
  });
  page.coming = coming;
  pages.delete(key); pages.set(key, page); // (the last used last)
  while (pages.size > MOST) pages.delete(pages.keys().next().value!);
  return coming;
}

/**
 * A page of the server, drawn at once from what was read before and brought up to date behind it.
 * key null: nothing to read. on false: nobody is looking, so nothing is asked.
 */
export function usePage<T>(key: string | null, read: () => Promise<Answer<T>>, { on = true, fresh = 60 }: { on?: boolean; fresh?: number } = {}): { data: T | null; error: string | null; loading: boolean; again: () => void } {
  const version = useLibrary();
  const [, draw] = useState(0);
  const [failed, setFailed] = useState<{ key: string | null; error: string } | null>(null);
  const [turns, setTurns] = useState(0), asked = useRef(0);
  useEffect(() => {
    if (!key || !on) return;
    const kept = pages.get(key);
    const again = asked.current !== turns;
    asked.current = turns;
    if (!again && kept && !kept.coming && kept.library === version && Date.now() - kept.at < fresh * 1000) return;
    let live = true;
    fetchPage(key, read).then((error) => { if (live) { setFailed(error ? { key, error } : null); draw((n) => n + 1); } });
    return () => { live = false; };
  }, [key, version, on, turns]);
  const page = key ? pages.get(key) : undefined, error = failed?.key === key ? failed!.error : null;
  return { data: page?.data ?? null, error, loading: !!key && !page?.at && !error, again: () => setTurns((n) => n + 1) };
}
/** One of the pages the background part has by name. */
export const useNamed = <T>(what: string, arg: string | number | null = null, how?: { on?: boolean; fresh?: number }) => usePage<T>(`${what} ${arg ?? ''}`, () => api.read(what, arg), how);

export function startStore(): () => void {
  refresh();
  const changed = () => { refresh(); };
  const lib = () => { library++; tell(); askAgain(); refresh(); };
  const a = addEventListener('plays', changed);
  const d = addEventListener('online', changed);
  const b = addEventListener('paused', changed);
  const e = addEventListener('power', changed);
  let late: ReturnType<typeof setTimeout> | undefined;
  const look = () => { if (state?.features.battery) refresh(); };
  const power = watchPower(() => { look(); clearTimeout(late); late = setTimeout(look, 4000); }); // (the kernel may say it a moment after Steam)
  const c = addEventListener('library', lib);
  return () => {
    power(); clearTimeout(late); removeEventListener('power', e);
    removeEventListener('plays', a); removeEventListener('online', d); removeEventListener('paused', b); removeEventListener('library', c);
    if (asking) clearTimeout(asking);
    clearTimeout(retry);
  };
}
