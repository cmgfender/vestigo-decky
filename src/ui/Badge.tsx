import type { CSSProperties } from 'react';
import { useStatus, useVestigo } from '../lib/store';
import type { Tile } from '../lib/steam';
import { brief, STATUS } from '../lib/words';

const OTHER = { 'top-left': 'bottom-left', 'top-right': 'bottom-right', 'bottom-left': 'top-left', 'bottom-right': 'top-right' } as const;
const spot = (corner: string): CSSProperties => { const [y, x] = corner.split('-'); return { position: 'absolute', [y]: 6, [x]: 6, zIndex: 5, pointerEvents: 'none' }; };
const shade = '0 1px 4px rgba(0,0,0,.55), inset 0 0 0 1px rgba(255,255,255,.2)';

export function Badge({ tile }: { tile: Tile }) {
  const f = useVestigo()?.features;
  const known = useStatus(tile, !!(f?.badges || f?.badge_hours));
  if (!f || !known) return null;
  const [status, minutes] = known;
  const sign = f.badges && STATUS[status].icon && (status !== 'backlog' || f.badge_backlog);
  return <>
    {sign && <div role="img" aria-label={STATUS[status].label} style={{ ...spot(f.badge_corner), width: 24, height: 24, borderRadius: 7, background: STATUS[status].color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, boxShadow: shade }}>{STATUS[status].icon}</div>}
    {f.badge_hours && minutes > 0 && <div className="vestigo-hours" style={{ ...spot(OTHER[f.badge_corner]), padding: '0 7px', borderRadius: 7, background: 'rgba(10,13,20,.82)', color: '#fff', fontSize: 12, fontWeight: 700, lineHeight: '21px', boxShadow: shade }}>{brief(minutes)}</div>}
  </>;
}
