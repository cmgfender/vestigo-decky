import { afterPatch, fakeRenderComponent, findModuleExport, MenuItem, moduleScopes } from '@decky/ui';
import { cloneElement, isValidElement } from 'react';
import { getState } from '../lib/store';
import { tileOf, type Tile } from '../lib/steam';
import { openGame } from '../ui/open';

const KEY = 'vestigo-menu';
const does = (el: any, what: string) => { try { return !!el?.props?.onSelected?.toString().includes(what); } catch { return false; } };

/** Adds "Vestigo" above Properties. False when this is not (yet) the list with Properties in it. */
export function addItem(node: any, tile: Tile, depth = 0): boolean {
  if (depth > 8 || !node) return false;
  if (Array.isArray(node)) {
    if (node.some((c) => c?.key === KEY)) return true;
    const at = node.findIndex((c) => does(c, 'AppProperties'));
    if (at >= 0) {
      node.splice(at, 0, <MenuItem key={KEY} onSelected={() => openGame(tile)}>Vestigo</MenuItem>);
      return true;
    }
    return node.some((c) => addItem(c, tile, depth + 1));
  }
  return isValidElement(node) ? addItem((node.props as any).children, tile, depth + 1) : false;
}

// Newer Steam draws the list one component further in: that one is wrapped, once, so React keeps seeing one type.
const wrapped = new Map<any, any>();
let live = false;
function wrap(type: any): any {
  if (!wrapped.has(type)) {
    const Inner = function VestigoMenu({ vestigoTile, vestigoDepth, ...props }: any) {
      return reach(type(props), vestigoTile, vestigoDepth);
    };
    wrapped.set(type, Object.assign(Inner, type));
  }
  return wrapped.get(type);
}
const isPlainFunction = (t: any) => typeof t === 'function' && !t.prototype?.render && !t.prototype?.isReactComponent;

export function reach(ret: any, tile: Tile | null, depth = 0): any {
  if (!live || !tile || !isValidElement(ret) || !getState()?.features.menu) return ret;
  if (addItem(ret, tile) || depth >= 3) return ret;
  const props = ret.props as any;
  if (isPlainFunction(ret.type)) return cloneAs(ret, tile, depth + 1);
  const kids = props.children;
  if (isValidElement(kids) && isPlainFunction(kids.type) && (kids.props as any).overview) return cloneElement(ret as any, undefined, cloneAs(kids, tile, depth + 1));
  return ret;
}
function cloneAs(el: any, tile: Tile, depth: number) {
  const Type = wrap(el.type);
  return <Type key={el.key ?? undefined} {...el.props} vestigoTile={tile} vestigoDepth={depth} />;
}

const isMenu = (e: any) => { try { return !!(e?.prototype?.AddToNewCollection && e.prototype.AddToFavorites && e.prototype.BuildManageSubmenu); } catch { return false; } };
const isMaker = (e: any) => typeof e === 'function' && !e.prototype?.render && /navigator:\s*[\w$]+,\s*instance:/.test(Function.prototype.toString.call(e).slice(0, 600));

/** The menu's class: handed out by its module, or kept inside it, or only reached through the small function that draws it. */
export function findMenu(): any {
  const ways = [
    () => findModuleExport(isMenu),
    () => { for (const s of (moduleScopes as any)?.values?.() ?? []) for (const n in s) { let v; try { v = s[n]; } catch { continue; } if (isMenu(v)) return v; } return null; },
    () => { const maker = findModuleExport(isMaker); const type = maker && (fakeRenderComponent(maker as any) as any)?.type; return isMenu(type) ? type : null; },
  ];
  for (const way of ways) { try { const m = way(); if (m) return m; } catch { /* the next way */ } }
  return null;
}

export function patchMenu(): () => void {
  const Menu = findMenu();
  if (!Menu) { console.warn('[Vestigo] Steam\'s game menu was not found: no Vestigo line in it'); return () => {}; }
  live = true;
  // (Steam locks each opened menu's own render at its first draw, so the line is put in there: a menu is opened anew each time)
  const patch = afterPatch(Menu.prototype, 'render', function (this: any, _args: any[], ret: any) {
    try { return reach(ret, tileOf(this?.props?.overview)); } catch { return ret; }
  });
  return () => { live = false; wrapped.clear(); patch.unpatch(); };
}
