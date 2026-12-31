import { Navigation } from '@decky/ui';
import type { Tile } from '../lib/steam';

export const GAME_ROUTE = '/vestigo-game';
let shown: Tile | null = null;
export const shownGame = () => shown;
/** The game's own Vestigo page, over whatever is on screen: B goes back. */
export function openGame(tile: Tile) {
  shown = tile;
  Navigation.CloseSideMenus();
  Navigation.Navigate(GAME_ROUTE);
}
