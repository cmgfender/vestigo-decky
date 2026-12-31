import type { CSSProperties } from 'react';
import { useStatus, useVestigo } from '../lib/store';
import type { Tile } from '../lib/steam';
import { STATUS } from '../lib/words';

export function Badge({ tile }: { tile: Tile }) {
  const f = useVestigo()?.features;
  const status = useStatus(tile, !!f?.badges);
  if (!f?.badges || !status || !STATUS[status].icon || (status === 'backlog' && !f.badge_backlog)) return null;
  const [y, x] = f.badge_corner.split('-');
  const at: CSSProperties = { [y]: 6, [x]: 6 };
  return (
    <div role="img" aria-label={STATUS[status].label} style={{
      position: 'absolute', ...at, zIndex: 5, width: 24, height: 24, borderRadius: 7, background: STATUS[status].color, color: '#fff',
      display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, boxShadow: '0 1px 4px rgba(0,0,0,.55), inset 0 0 0 1px rgba(255,255,255,.22)', pointerEvents: 'none',
    }}>{STATUS[status].icon}</div>
  );
}
