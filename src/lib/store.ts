import { addEventListener, removeEventListener } from '@decky/api';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { api, type Answer, type Features, type State, type Status } from './api';
import type { Tile } from './steam';

const listeners = new Set<() => void>();
let state: State | null = null;
let library = 0;
const tell = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

export const getState = () => state;
export const useVestigo = () => useSyncExternalStore(subscribe, () => state);
/** Goes up when the library changed: what is on screen reads again. */
export const useLibrary = () => useSyncExternalStore(subscribe, () => library);

let reading: Promise<void> | null = null;
export function refresh(): Promise<void> {
  reading ??= api.state().then((s) => { state = s; tell(); }).catch((e) => console.error('[Vestigo]', e)).finally(() => { reading = null; });
  return reading;
}

export async function setFeature<K extends keyof Features>(key: K, value: Features[K]): Promise<string | null> {
  if (!state) return null;
  const before = state.features;
  state = { ...state, features: { ...before, [key]: value } }; // (the switch moves under the thumb)
  tell();
  const r = await api.setFeature(key, value).catch(() => ({ ok: false as const, error: 'That was not saved.' }));
  state = { ...state, features: r.ok ? r.data : before };
  tell();
  return r.ok ? null : r.error;
}
export async function setFeatures(work: Promise<Answer<Features>>) {
  const r = await work;
  if (r.ok && state) { state = { ...state, features: r.data }; tell(); }
}

// ---------- the status on each cover: asked for together, a screen of covers at a time ----------
const statuses = new Map<number, [Status, number] | null>();
const wanted = new Map<number, Tile>();
let asking: ReturnType<typeof setTimeout> | null = null;
function ask(tile: Tile) {
  wanted.set(tile.appid, tile);
  asking ??= setTimeout(async () => {
    asking = null;
    const tiles = [...wanted.values()];
    wanted.clear();
    try {
      const got = await api.statuses(tiles.map((t) => [t.appid, t.name, t.steam]));
      for (const t of tiles) statuses.set(t.appid, got[String(t.appid)] ?? null);
      tell();
    } catch { /* asked again with the next change */ }
  }, 60);
}
export function useStatus(tile: Tile | null, on: boolean): [Status, number] | null {
  const now = useSyncExternalStore(subscribe, () => (tile && on ? statuses.get(tile.appid) : null));
  const version = useLibrary();
  useEffect(() => { if (tile && on && !statuses.has(tile.appid)) ask(tile); }, [tile?.appid, on, version]);
  return now ?? null;
}

// ---------- reading a page ----------
export function useRead<T>(read: () => Promise<Answer<T>>, deps: unknown[]): { data: T | null; error: string | null; loading: boolean; again: () => void } {
  const [out, set] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    set((o) => ({ ...o, loading: true }));
    read().then((r) => { if (live) set((o) => (r.ok ? { data: r.data, error: null, loading: false } : { data: o.data, error: r.error, loading: false })); })
      .catch(() => { if (live) set((o) => ({ ...o, error: 'Something went wrong. Try again.', loading: false })); });
    return () => { live = false; };
  }, [...deps, turn]);
  return { ...out, again: () => setTurn((n) => n + 1) };
}

export function startStore(): () => void {
  refresh();
  const changed = () => { refresh(); };
  const lib = () => { statuses.clear(); library++; tell(); refresh(); };
  const a = addEventListener('plays', changed);
  const b = addEventListener('paused', changed);
  const c = addEventListener('library', lib);
  return () => { removeEventListener('plays', a); removeEventListener('paused', b); removeEventListener('library', c); };
}
