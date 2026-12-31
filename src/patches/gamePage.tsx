import { routerHook } from '@decky/api';
import { afterPatch, appDetailsClasses, createReactTreePatcher, findInReactTree } from '@decky/ui';
import { tileOf } from '../lib/steam';
import { Safe } from '../ui/bits';
import { GameCard } from '../ui/GameCard';

const ROUTE = '/library/app/:appid';
const KEY = 'vestigo-card';

/** Puts the card between the game's picture and the Play bar. (Where: learnt from HLTB for Deck and Game Glance, both MIT.) */
export function insertCard(ret: any, inner: string | undefined, card: any): 'in' | 'there' | 'nowhere' {
  const box = inner && findInReactTree(ret, (x: any) => Array.isArray(x?.props?.children) && typeof x.props.className === 'string' && x.props.className.includes(inner))?.props?.children;
  if (!box) return 'nowhere';
  if (box.some((c: any) => c?.key === KEY)) return 'there';
  let at = box.findIndex((c: any) => c?.props?.navRef !== undefined && c.props.childFocusDisabled !== undefined && c.props.children?.props?.overview !== undefined);
  if (at < 0) at = Math.min(1, box.length); // (after the picture, whatever comes next)
  box.splice(at, 0, card);
  return 'in';
}

export function patchGamePage(): () => void {
  let said = false;
  const patch = routerHook.addPatch(ROUTE, (tree: any) => {
    try {
      const route = findInReactTree(tree, (x: any) => x?.renderFunc);
      if (!route) return tree;
      let overview: any = null;
      const handler = createReactTreePatcher(
        [(t: any) => {
          const page = findInReactTree(t, (x: any) => x?.props?.children?.props?.overview)?.props?.children;
          if (page) overview = page.props.overview;
          return page;
        }],
        (_: any, ret: any) => {
          try {
            const tile = tileOf(overview);
            if (tile && insertCard(ret, appDetailsClasses?.InnerContainer, <Safe key={KEY} name="game page"><GameCard key={tile.appid} tile={tile} /></Safe>) === 'nowhere' && !said) {
              said = true;
              console.warn('[Vestigo] this Steam version draws its game page differently: no card');
            }
          } catch (e) { console.warn('[Vestigo] game page', e); }
          return ret;
        },
      );
      afterPatch(route, 'renderFunc', handler);
    } catch (e) { console.warn('[Vestigo] game page', e); }
    return tree;
  });
  return () => routerHook.removePatch(ROUTE, patch);
}
