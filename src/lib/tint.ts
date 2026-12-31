import { useEffect, useState } from 'react';
import { capsule, hero } from './art';

export interface Tint { deep: string; mid: string; glow: string }
const KEPT = 'vestigo-tints', MOST = 400;
let hues: Record<string, number> | null = null;   // app id -> hue, -1 when its picture has none
const coming = new Map<number, Promise<void>>();

const load = () => { if (!hues) { try { hues = JSON.parse(localStorage.getItem(KEPT) ?? '{}') ?? {}; } catch { hues = {}; } } return hues!; };
function keep(app: number, hue: number) {
  const all = load(), ids = Object.keys(all);
  if (ids.length >= MOST) for (const id of ids.slice(0, MOST / 4)) delete all[id];
  all[app] = hue;
  try { localStorage.setItem(KEPT, JSON.stringify(all)); } catch { /* worked out again next time */ }
}

/** The colour most of a picture leans to, leaving out what is grey, black or white. */
export function pick(data: ArrayLike<number>): number | null {
  const weight = new Array(24).fill(0);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255, max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    if (max < 0.16 || d < 0.1) continue;
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    weight[Math.floor(h * 4) % 24] += d * max;
  }
  const best = weight.indexOf(Math.max(...weight));
  return weight[best] > 1 ? best * 15 + 7 : null;
}

function look(url: string): Promise<number | null | undefined> {
  return new Promise((done) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () => done(undefined);
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 48; c.height = 18;
        const x = c.getContext('2d', { willReadFrequently: true })!;
        x.drawImage(img, 0, 0, 48, 18);
        done(pick(x.getImageData(0, 0, 48, 18).data));
      } catch { done(undefined); }
    };
    img.src = url;
  });
}
/** From the smallest picture Steam has (4 KB), once per game: the answer is kept. */
async function find(app: number) {
  let hue = await look(capsule(app));
  if (hue === undefined) hue = await look(hero(app));
  if (hue !== undefined) keep(app, hue ?? -1);
}

/** Colours from a Steam game's own picture; Vestigo's violet until they are known, or when there is none. */
export const VIOLET: Tint = { deep: '#1d1838', mid: '#3a2d78', glow: '#a693ff' };
export function useTint(app: number | null, on = true): Tint {
  const [, draw] = useState(0);
  const hue = app && on ? load()[app] : undefined;
  useEffect(() => {
    if (!app || !on || load()[app] !== undefined) return;
    let live = true;
    if (!coming.has(app)) coming.set(app, find(app).finally(() => coming.delete(app)));
    coming.get(app)!.then(() => { if (live) draw((n) => n + 1); });
    return () => { live = false; };
  }, [app, on]);
  return hue === undefined || hue < 0 ? VIOLET : { deep: `hsl(${hue} 42% 15%)`, mid: `hsl(${hue} 48% 26%)`, glow: `hsl(${hue} 70% 62%)` };
}
