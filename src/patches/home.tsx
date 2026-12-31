/**
 * Puts the Vestigo row under the recent games on Steam's Home. The way in (a copy of Home's memo, never Steam's own,
 * and nothing at all when the shape is new) comes from Game Glance (MIT, see THIRD_PARTY_LICENSES.md).
 */
import { routerHook } from '@decky/api';
import { afterPatch } from '@decky/ui';
import { nearest } from '../lib/tree';
import { Safe } from '../ui/bits';
import { HomeRow } from '../ui/HomeRow';

const ROUTE = '/library/home', KEY = 'vestigo-home', MEMO = Symbol.for('react.memo');
const plainFunction = (t: any) => typeof t === 'function' && !t.prototype?.isReactComponent;
const isRecents = (x: any) => !!x?.props && 'autoFocus' in x.props && 'showBackground' in x.props;

/** In the wrappers Steam puts around the recent games (a focus group, an error boundary), never in a neighbour's list. */
const holds = (x: any, deep = 4): boolean => isRecents(x) || (deep > 0 && !!x?.props?.children && !Array.isArray(x.props.children) && holds(x.props.children, deep - 1));

/** Our row right after the recent games, once. */
export function addRow(tree: any): any {
  try {
    const box = nearest(tree, (x) => Array.isArray(x?.props?.children) && x.props.children.some((c: any) => holds(c)));
    const list: any[] | undefined = box?.props.children;
    if (list && !list.some((c) => c?.key === KEY)) list.splice(list.findIndex((c) => holds(c)) + 1, 0, <Safe key={KEY} name="home"><HomeRow /></Safe>);
  } catch (e) { console.warn('[Vestigo] Home stays as Steam draws it', e); }
  return tree;
}

const copies = new WeakMap<object, any>();
function copyOf(memo: any): any {
  let copy = copies.get(memo);
  if (!copy) {
    copy = { ...memo };
    afterPatch(copy, 'type', (_: unknown[], tree: any) => addRow(tree));
    copies.set(memo, copy);
  }
  return copy;
}

export function patchHome(): () => void {
  const patch = routerHook.addPatch(ROUTE, (route: any) => {
    try {
      if (plainFunction(route?.children?.type)) {
        afterPatch(route.children, 'type', (_: unknown[], el: any) => (el?.type?.$$typeof === MEMO && plainFunction(el.type.type) ? { ...el, type: copyOf(el.type) } : el));
      }
    } catch { /* Home stays as Steam draws it */ }
    return route;
  });
  return () => routerHook.removePatch(ROUTE, patch);
}
