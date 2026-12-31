import { time } from '../lib/words';

/** Minutes per day or month. The tallest carries its number; the rest is read against it. */
export function Bars({ rows, height = 90, label }: { rows: { key: string; minutes: number }[]; height?: number; label: (key: string, i: number) => string }) {
  const top = Math.max(1, ...rows.map((r) => r.minutes));
  const best = rows.findIndex((r) => r.minutes === top);
  return <div role="img" aria-label={rows.map((r, i) => `${label(r.key, i) || r.key} ${time(r.minutes)}`).join(', ')} style={{ display: 'flex', alignItems: 'flex-end', gap: rows.length > 14 ? 3 : 8, width: '100%' }}>
    {rows.map((r, i) => <div key={r.key} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ height: height + 16, width: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }}>
        {i === best && r.minutes > 0 && <div style={{ fontSize: 11, color: '#d5dae4', whiteSpace: 'nowrap', lineHeight: '16px' }}>{time(r.minutes)}</div>}
        <div style={{ width: '100%', maxWidth: 46, height: r.minutes ? Math.max(3, (r.minutes / top) * height) : 2, borderRadius: '4px 4px 0 0', background: r.minutes ? 'linear-gradient(180deg,#8b73ff,#5b8def)' : 'rgba(255,255,255,.14)' }} />
      </div>
      <div style={{ fontSize: 11, color: '#a5adbd', height: 16, lineHeight: '18px', whiteSpace: 'nowrap' }}>{label(r.key, i)}</div>
    </div>)}
  </div>;
}

const LEVELS = ['rgba(255,255,255,.07)', '#3b3580', '#5847c9', '#7f69ff', '#b3a5ff'];
/** A year of days, a column per week. */
export function Heatmap({ year, days }: { year: number; days: Record<string, number> }) {
  const most = Object.values(days).filter(Boolean).sort((a, b) => a - b);
  const at = (q: number) => most[Math.floor((most.length - 1) * q)] ?? 1;
  const steps = [at(0.25), at(0.5), at(0.8)];
  const first = new Date(Date.UTC(year, 0, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const n = (Date.UTC(year + 1, 0, 1) - first.getTime()) / 86_400_000;
  const months: { x: number; name: string }[] = [];
  const cells = Array.from({ length: n }, (_, i) => {
    const d = new Date(first.getTime() + i * 86_400_000), key = d.toISOString().slice(0, 10), m = days[key] ?? 0, x = Math.floor((i + lead) / 7);
    if (d.getUTCDate() === 1) months.push({ x, name: d.toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' }) });
    return <rect key={key} x={x * 13} y={((i + lead) % 7) * 13 + 16} width={10.5} height={10.5} rx={2.5} fill={LEVELS[m ? 1 + steps.filter((s) => m > s).length : 0]} />;
  });
  // (in a box of its own: Steam draws an svg right inside one of its rows at the size of an icon)
  return <div style={{ width: '100%' }}><svg viewBox="0 0 689 108" width="100%" role="img" aria-label={`Days played in ${year}: ${most.length}`}>
    {months.map((m) => <text key={m.name} x={m.x * 13} y={10} fontSize="10" fill="#a5adbd">{m.name}</text>)}{cells}
  </svg></div>;
}
