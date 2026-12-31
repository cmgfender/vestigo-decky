import { useEffect, useState } from 'react';
import { hero } from './art';

export interface Tint { deep: string; mid: string; glow: string }
const known = new Map<number, Promise<Tint | null>>();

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

function read(app: number): Promise<Tint | null> {
  return new Promise((done) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () => done(null);
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 48; c.height = 16;
        const x = c.getContext('2d')!;
        x.drawImage(img, 0, 0, 48, 16);
        const h = pick(x.getImageData(0, 0, 48, 16).data);
        done(h === null ? null : { deep: `hsl(${h} 42% 15%)`, mid: `hsl(${h} 48% 26%)`, glow: `hsl(${h} 70% 62%)` });
      } catch { done(null); }
    };
    img.src = hero(app);
  });
}

/** Colours from a Steam game's own picture; Vestigo's violet until they are known, or when there is none. */
export const VIOLET: Tint = { deep: '#1d1838', mid: '#3a2d78', glow: '#a693ff' };
export function useTint(app: number | null, on = true): Tint {
  const [tint, set] = useState(VIOLET);
  useEffect(() => {
    let live = true;
    if (!app || !on) { set(VIOLET); return; }
    if (!known.has(app)) known.set(app, read(app));
    known.get(app)!.then((t) => { if (live) set(t ?? VIOLET); });
    return () => { live = false; };
  }, [app, on]);
  return tint;
}
