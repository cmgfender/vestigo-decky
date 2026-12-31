import { afterPatch } from '@decky/ui';
import { tileOf } from '../lib/steam';
import { getState } from '../lib/store';
import { nearest } from '../lib/tree';
import { findTile, isTileImage } from '../lib/tiles';
import { Badge } from '../ui/Badge';
import { Safe } from '../ui/bits';

const KEY = 'vestigo-badge';

export function addBadge(props: any, ret: any): any {
  try {
    const f = getState()?.features;
    if (f && !f.badges && !f.badge_hours) return ret;
    const tile = tileOf(props?.app);
    if (!tile) return ret;
    const box = nearest(ret, (x) => Array.isArray(x?.props?.children) && x.props.children.some(isTileImage));
    if (box && !box.props.children.some((c: any) => c?.key === KEY)) {
      box.props.children.push(<Safe key={KEY} name="cover"><Badge tile={tile} /></Safe>);
    }
  } catch { /* the cover stays as Steam draws it */ }
  return ret;
}

export function patchCovers(): () => void {
  let undo: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const attempt = (left: number) => {
    const tile = findTile();
    if (tile) {
      const patch = afterPatch(tile, 'type', (args: any[], ret: any) => addBadge(args[0], ret));
      undo = () => patch.unpatch();
    } else if (left) timer = setTimeout(() => attempt(left - 1), 5000);
    else console.warn('[Vestigo] Steam\'s covers were not found: no badges until Steam starts again');
  };
  attempt(60);
  return () => { clearTimeout(timer); try { undo?.(); } catch { /* gone */ } };
}
