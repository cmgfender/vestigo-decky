import { callable } from '@decky/api';

export type Status = 'unset' | 'backlog' | 'playing' | 'paused' | 'beaten' | 'completed' | 'dropped' | 'wishlist';
export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface Features {
  page: boolean; page_time: boolean; page_left: boolean; page_achievements: boolean; page_status: boolean; page_history: boolean; page_reviews: boolean; page_size: 'full' | 'slim'; light: boolean; battery: boolean; page_tip: boolean; page_tint: boolean; home: boolean; badge_hours: boolean; celebrate: boolean; quick_fact: boolean; quick_tidy: boolean; page_proton: boolean; page_players: boolean;
  badges: boolean; badge_backlog: boolean; menu: boolean;
  log_other: boolean; ask_first: boolean; log_steam: boolean; sync_after: boolean; summary: boolean; breaks: boolean; limit: boolean;
  quick_now: boolean; quick_today: boolean; quick_next: boolean; quick_timer: boolean; quick_recent: boolean; quick_pause: boolean;
  break_minutes: number; limit_minutes: number; badge_corner: Corner;
}

/** What the background part answers: the data, or why there is none. */
export type Answer<T> = { ok: true; data: T } | { ok: false; offline: boolean; error: string; code?: string | null };

export interface Play {
  id: string; appid: number; name: string; title: string; start: number; end: number; minutes: number;
  state: 'ask' | 'queued' | 'stuck' | 'sent'; error: string | null; game_id?: number;
}
export interface Running { appid: number; name: string; steam: boolean; paused: boolean; seconds: number }
export interface State {
  connection?: string; // Changes even when two libraries share an address.
  version: string;
  server: { url: string; version: string | null; writes: boolean } | null;
  online: boolean | null; refused: boolean;
  /** Battery saver is at work: its switch is on and the Deck is on its battery. */
  saving: boolean;
  features: Features; plays: Play[]; always?: number[]; never: { appid: number; name: string }[]; running: Running[];
}

export interface Standing { rank: number | null; of: number; share: number }
export interface Span { first_day: string | null; last_day: string; first_estimated: boolean; days: number; months: number; busiest: { key: string; minutes: number } | null }
export interface Chapter { id: string; title: string; parts: Said }
export interface Unlock { name: string; about: string | null; icon: string | null; at: number | null; rarity: number | null }
export interface Series { id: string; name: string; position: number | null; of: number; mainline: { total: number; owned: number; played: number; finished: number } | null; prev: { title: string; year: number | null } | null; next: { title: string; year: number | null; state?: string } | null }
/** Text with its numbers, games and days marked, as Vestigo writes it. */
export type Said = (string | { b: string } | { g: number; t: string } | { l: string; t: string } | { d: string; p: 'day' | 'month' | 'year' })[];
export interface Kept { id: number; title: string; status: Status; minutes: number; rating: number | null; favorite: boolean; cover_url: string | null }
export interface Shelf { counts: Partial<Record<Status, number>>; total: number; items: Kept[] }
export interface YearStats {
  year: number; total_minutes: number; sessions: number; games_played: number; days_played: number; new_games: number; finished: number; longest_streak: number;
  top_games: { game_id: number; title: string; cover_url: string | null; minutes: number }[]; months: { month: string; minutes: number }[];
  best_month: { month: string; minutes: number } | null; busiest_day: { day: string; minutes: number } | null; longest_session: { minutes: number; title: string } | null;
  finished_list: { game_id: number; title: string; cover_url: string | null; kind: string }[]; story: { parts: Said } | null;
}
export interface Trophies {
  achievements: number; gamerscore: number | null; platinums: number; completed: number;
  shelf: { game_id: number; title: string; cover_url: string | null; platform: string; kind: string }[];
  rarest_list: { name: string; icon_url: string | null; rarity: number; game_id: number; title: string }[];
}
export type Metal = 'bronze' | 'silver' | 'gold' | 'platinum';
export interface Milestones { total: number; reached: { id: string; text: string; grade: Metal; day: string; precision: string; notable: boolean }[]; coming: { id: string; text: string; grade: Metal; percent: number }[] }
export interface SeriesRow { id: string; name: string; minutes: number; games: number; mainline: { total: number; owned: number; played: number; finished: number } | null; next: { title: string; year: number | null } | null; covers: string[] }
export interface Tidy { game_id: number; title: string; cover_url: string | null; status: Status; why: string }
export interface Forecast { available: boolean; percent?: number; remaining_minutes?: number; weekly_minutes?: number; finish_day?: string | null; expected_minutes?: number; state?: 'past' | 'idle' | 'playing'; text?: string }
export interface Known {
  matched: true; connected: true; stale: boolean; id: number; title: string; status: Status; rating: number | null; minutes: number;
  last_played_at?: number | null; platforms?: string[]; favorite?: boolean;
  achievements?: { unlocked: number; total: number; percent: number } | null;
  time_to_beat?: { main: number | null; extra: number | null; complete: number | null } | null;
  cover_url?: string | null; recent_minutes?: number; history?: { key: string; minutes: number }[]; weekday?: number[] | null;
  summary?: { sessions: number; avg_session_minutes: number | null; longest_session_minutes: number | null } | null;
  story?: { standing: Standing | null; span: Span | null; chapters: Chapter[] | null };
  reviews?: { percent: number; label: string; total: number } | null; series?: Series | null; genres?: (string | { name: string })[]; released?: string | number | null;
  forecast?: Forecast; copies?: { platform: string; minutes: number }[]; sessions?: { minutes: number; at: number; platform: string }[];
}
export type GameInfo = Known | { matched: false; connected: boolean };
export interface About { proton: { tier: string; reports: number | null } | null; players: number | null }
export interface Found { id: number; title: string; status: Status; minutes: number; cover_url: string | null; created_at: number; platforms: string[] }

export interface Glance {
  week: { minutes: number; usual_minutes: number | null; text: string; days: { day: string; minutes: number }[]; games?: { game_id: number; title: string; minutes: number }[] };
  today: { minutes: number; title: string | null };
  streak: { current: number; longest: number };
  playing?: { game_id: number; title: string; live: boolean; cover: string | null; week_minutes: number; forecast?: { state: string; percent: number | null; remaining_minutes: number | null } | null } | null;
  milestones?: { id: string; text: string; percent: number; game_id: number | null }[];
}
export interface Stats {
  range: { label: string; fromDay: string; toDay: string }; total_minutes: number; sessions: number; games_played: number; days_played: number;
  series: { key: string; minutes: number; estimated: number }[];
  top_games: { title: string; cover_url: string | null; game_id: number; minutes: number }[];
}
export interface Pick { game_id: number; title: string; cover_url: string | null; status: Status; minutes: number; reasons: { id: string; text: string }[]; launch_url: string | null }
export interface Session { id: number; title: string; cover_url: string | null; platform: string; minutes: number; started_at: number | null; window_start: number | null }
export type Timer = { running: false } | { running: true; id: string; paused: boolean; seconds: number; title: string; forgotten: boolean };
export interface Ended { minutes: number; name: string; ask: boolean; ask_id: string | null; ask_minutes: number | null; logged: boolean; before: number | null; game_id: number | null }

export const api = {
  state: callable<[], State>('state'),
  setFeature: callable<[key: string, value: unknown], Answer<Features>>('set_feature'),
  setAll: callable<[on: boolean], Answer<Features>>('set_all'),
  resetFeatures: callable<[], Answer<Features>>('reset_features'),
  find: callable<[], Answer<{ url: string; version: string }[]>>('find_servers'),
  connect: callable<[url: string, password: string, key: string], Answer<{ url: string; version: string; writes: boolean; games: number }>>('connect'),
  checkConnection: callable<[], Answer<null>>('check_connection'),
  disconnect: callable<[], Answer<null>>('disconnect'),
  statuses: callable<[tiles: [number, string, boolean][]], Record<string, [Status, number]>>('statuses'),
  game: callable<[appid: number, name: string, steam: boolean], Answer<GameInfo>>('game'),
  unlocks: callable<[id: number], Answer<{ last: Unlock[]; easiest: Unlock[]; rarest: Unlock | null }>>('unlocks'),
  about: callable<[appid: number, proton: boolean, players: boolean], About>('about'),
  change: callable<[id: number, change: Partial<{ status: Status; rating: number | null; favorite: boolean }>], Answer<{ status: Status; rating: number | null; favorite: boolean }>>('change_game'),
  add: callable<[appid: number, name: string], Answer<{ id: number; title: string }>>('add_game'),
  search: callable<[text: string], Answer<Found[]>>('search'),
  choose: callable<[appid: number, game: Found | null], Answer<null>>('choose_game'),
  read: callable<[what: string, arg?: string | number | null | { status: string | null; first: number; many: number }], Answer<any>>('read'),
  timer: callable<[action: string, body: Record<string, unknown>], Answer<any>>('timer'),
  sync: callable<[], Answer<{ started: number }>>('sync_now'),
  answer: callable<[appid: number, log: boolean, playId: string, remember: boolean], Answer<null>>('answer_play'),
  setRule: callable<[connection: string, appid: number, name: string, mode: 'default' | 'always' | 'never'], Answer<null>>('logging_rule'),
  sendWaiting: callable<[connection: string], Answer<null>>('send_waiting'),
  play: callable<[action: 'drop' | 'retry' | 'ask_again', target: string | number], Answer<null>>('play_action'),
  pause: callable<[appid: number, on: boolean], Answer<null>>('pause_game'),
  started: callable<[appid: number, name: string, steam: boolean], void>('game_started'),
  stopped: callable<[appid: number], Ended | null>('game_stopped'),
  running: callable<[games: { appid: number; name: string; steam: boolean }[]], void>('games_running'),
};
