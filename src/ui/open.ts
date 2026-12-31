import { Navigation } from '@decky/ui';
import { tileFor, type Tile } from '../lib/steam';

export const GAME_ROUTE = '/vestigo-game';
let shown: Tile | null = null;
export const shownGame = () => shown;
/** The game's own Vestigo page, over whatever is on screen: B goes back. */
export function openGame(tile: Tile) {
  shown = tile;
  Navigation.CloseSideMenus();
  Navigation.Navigate(GAME_ROUTE);
}

/** A suggested game: its Steam page when this Steam has it, else its Vestigo page. */
export function openPick(p: { appid: number | null; game_id: number; title: string; cover_url: string | null }) {
  if (!p.appid) { openGame(tileFor({ id: p.game_id, title: p.title, cover: p.cover_url })); return; }
  Navigation.CloseSideMenus();
  Navigation.Navigate(`/library/app/${p.appid}`);
}
