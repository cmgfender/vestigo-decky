/**
 * Finds the component Steam draws every game tile with. Steam's code is minified and its bundles change, so
 * three ways are tried, each resting on something that survives that. The approach comes from Deck Progress
 * Tracker by Maron (BSD-3-Clause, see THIRD_PARTY_LICENSES.md).
 */
import { findModuleDetailsByExport, moduleScopes } from '@decky/ui';

const MEMO = Symbol.for('react.memo');
const TILE_PROPS = ['app', 'context', 'bShortLayout', 'bShowFriendsAsIcons'];

const read = (from: any, name: string) => { try { return from[name]; } catch { return undefined; } };
const isMemo = (v: any) => v?.$$typeof === MEMO && typeof v.type === 'function';
const isPortrait = (v: any) => typeof v === 'function' && typeof v.prototype?.OnVerticalCapsuleLoad === 'function';
const single = (found: Set<any>) => (found.size === 1 ? [...found][0] : null);
export const isTileImage = (el: any) => typeof el?.type?.prototype?.GetAssetImage === 'function' && typeof el.type.prototype.render === 'function';

/** Older builds: the module with the portrait picture has one memo export, the tile. */
export function fromExports(module: any): any {
  return module ? single(new Set(Object.keys(module).map((n) => read(module, n)).filter(isMemo))) : null;
}

/** Newer builds, one big scope: whatever is drawn there with a tile's four props is the tile. */
export function fromUse(scope: any): any {
  const names = scope ? Object.keys(scope) : [];
  if (!names.some((n) => isPortrait(read(scope, n)))) return null;
  const found = new Set<any>();
  for (const n of names) {
    const v = read(scope, n);
    const fn = typeof v === 'function' ? v : isMemo(v) ? v.type : null;
    if (!fn) continue;
    const code = Function.prototype.toString.call(fn);
    if (!TILE_PROPS.every((p) => code.includes(p))) continue;
    for (const [, name, props] of code.matchAll(/\(([\w$]+),\{([^{}]*)\}/g)) {
      if (TILE_PROPS.every((p) => new RegExp(`(^|[,\\s])${p}(:|,|$)`).test(props)) && isMemo(read(scope, name))) found.add(read(scope, name));
    }
  }
  return single(found);
}

/** Any build: up from a cover on screen to the memo that was given the game. */
export function fromScreen(images: Iterable<any>): any {
  const found = new Set<any>();
  for (const img of images) {
    const key = Object.keys(img).find((k) => k.startsWith('__reactFiber$'));
    let fiber = key ? img[key] : null, inside = false;
    for (let up = 0; fiber && up < 40; up++, fiber = fiber.return) {
      if (typeof fiber.stateNode?.GetAssetImage === 'function' && fiber.memoizedProps?.app) inside = true;
      else if (inside && isMemo(fiber.elementType) && fiber.memoizedProps?.app) { found.add(fiber.elementType); break; }
    }
  }
  return single(found);
}

export function findTile(): any {
  const ways = [
    () => fromExports((findModuleDetailsByExport(isPortrait) as any)?.[0]),
    () => { for (const s of (moduleScopes as any)?.values?.() ?? []) { const t = fromUse(s); if (t) return t; } return null; },
    () => fromScreen((window as any).SteamUIStore?.WindowStore?.GamepadUIMainWindowInstance?.BrowserWindow?.document?.querySelectorAll('img') ?? []),
  ];
  for (const way of ways) { try { const t = way(); if (t) return t; } catch { /* not in this build: the next way */ } }
  return null;
}
