import type { Known, Unlock } from './api';
import { time } from './words';

const MARKS = [10, 25, 50, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 5000];
/** The round number of hours passed between two totals, if any. */
export const markPassed = (before: number, after: number) => MARKS.filter((h) => before < h * 60 && after >= h * 60).pop() ?? null;
/** The next one, once it is in reach. */
export function markAhead(minutes: number): { hours: number; left: number } | null {
  const h = MARKS.find((x) => x * 60 > minutes);
  if (!h || minutes < 60) return null;
  const left = h * 60 - minutes;
  return left <= Math.max(120, h * 60 * 0.1) ? { hours: h, left } : null;
}

export interface Tip { id: string; name: string; text: string }
export function tips(g: Known, easiest?: Unlock): Tip[] {
  const out: Tip[] = [];
  const mark = markAhead(g.minutes);
  if (mark) out.push({ id: 'mark', name: 'Coming up', text: `${mark.hours} hours, ${time(mark.left)} to go` });
  if (easiest) out.push({ id: 'ach', name: 'Next achievement', text: `${easiest.name}, ${Math.round(easiest.rarity!)}% of players have it` });
  if (g.forecast?.weekly_minutes && g.forecast.state === 'playing') out.push({ id: 'pace', name: 'Lately', text: `${time(g.forecast.weekly_minutes)} a week` });
  const main = g.series?.mainline;
  if (g.series && main && main.total > 1) out.push({ id: 'series', name: g.series.name, text: `${main.played} of ${main.total} main games played` });
  if (!out.length && g.summary?.longest_session_minutes) out.push({ id: 'long', name: 'Longest session', text: time(g.summary.longest_session_minutes) });
  return out.slice(0, 3);
}
