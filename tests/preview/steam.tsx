// A stand-in for Steam's screens, built in the shapes the patches look for.
import { Component, Fragment, memo, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useToasts } from '@decky/api';
import { MenuItem, useModal, usePath } from '@decky/ui';
import { FaCog, FaInfoCircle, FaPlay } from 'react-icons/fa';

const w = window as any;
const CDN = 'https://cdn.cloudflare.steamstatic.com/steam/apps';
const GAMES: [number, string, boolean?][] = [[1145360, 'Hades'], [1086940, 'Baldur\'s Gate 3'], [413150, 'Stardew Valley'], [367520, 'Hollow Knight'], [1245620, 'ELDEN RING'], [620, 'Portal 2'], [292030, 'The Witcher 3: Wild Hunt'], [1091500, 'Cyberpunk 2077'], [105600, 'Terraria'], [2379780, 'Balatro'], [1794680, 'Vampire Survivors'], [753640, 'Outer Wilds']];
const overview = ([appid, display_name]: any) => ({ appid, display_name, app_type: appid >= 0x80000000 ? 1073741824 : 1, local_per_client_data: { installed: appid % 3 !== 0 } });
const extra = [[3000000001, 'God of War'], [3000000002, 'Chrono Trigger']] as [number, string][];
const all = new Map([...GAMES, ...extra].map((g) => [g[0], overview(g)]));
w.appStore = { GetAppOverviewByAppID: (id: number) => all.get(id) };
w.SteamUIStore = { RunningApps: [] };
let notice: any; w.SteamClient = { GameSessions: { RegisterForAppLifetimeNotifications: (f: any) => { notice = f; return { unregister() {} }; } } };
w.run = (...ids: number[]) => { w.SteamUIStore.RunningApps = ids.map((i) => all.get(i)); notice?.({ unAppID: 0 }); };

class Picture extends Component<any> { OnVerticalCapsuleLoad() {} GetAssetImage() {} render() { return <img src={`${CDN}/${this.props.app.appid}/library_600x900.jpg`} />; } }
const Tile = memo(function Tile({ app }: any) { return <div className="tile"><div className="box">{[<Picture key="p" app={app} />, null]}</div></div>; });
class GameMenu extends Component<any> {
  AddToFavorites() {} AddToNewCollection() {} BuildManageSubmenu() {}
  render() { return <MenuBody overview={this.props.overview} />; }
}
const MenuBody = ({ overview: o }: any) => <div className="menu"><b>{o.display_name}</b>{[<MenuItem key="play" onSelected={() => 'launchSource'}>Play</MenuItem>, <MenuItem key="fav">Add to Favorites</MenuItem>, <MenuItem key="col">Add to</MenuItem>, <MenuItem key="man">Manage</MenuItem>, <MenuItem key="prop" onSelected={() => 'AppProperties'}>Properties…</MenuItem>]}</div>;
w.steamModules = [{ a: Picture, b: Tile }, { m: function GameMenuMaker(props: any) { const nav = {}, inst = {}; return <GameMenu navigator={nav} instance={inst} {...props} />; } }];

const Hero = ({ o }: any) => <div className="hero"><img className="art" src={`${CDN}/${o.appid}/library_hero.jpg`} onError={(e) => { e.currentTarget.style.display = 'none'; }} /><img className="logo" src={`${CDN}/${o.appid}/logo.png`} onError={(e) => { e.currentTarget.style.display = 'none'; }} />{o.appid >= 0x80000000 && <h1 className="logo">{o.display_name}</h1>}</div>;
const PlayBar = ({ overview: o }: any) => <><div className="playbar"><button className="play"><FaPlay size={14} />Play</button><div><small>LAST PLAYED</small>Dec 29</div><div><small>PLAY TIME</small>{o.appid >= 0x80000000 ? '-' : ({ 1245620: '150', 1086940: '217', 1145360: '127', 753640: '8.7' } as any)[o.appid] + ' hours'}</div><span style={{ flex: 1 }} /><FaCog /><FaInfoCircle /></div><div className="tabs"><span className="on">Activity</span><span>Your Stuff</span><span>Community</span><span>Game Info</span></div><div className="blocks"><div /><div /></div></>;
const Pass = ({ children }: any) => children;
const Inner = ({ overview: o, details }: any) => <div className="page"><div className="scroll _inner_1x">{[<Hero key="h" o={o} />, <Pass key="b" childFocusDisabled={false} navRef={{}}><PlayBar overview={o} details={details} /></Pass>]}</div></div>;
const Outer = ({ id }: any) => <Pass><Inner overview={all.get(id)} details={{}} /></Pass>;

function GamePage({ id }: { id: number }) {
  const [draw] = useState(() => {
    const route: any = { renderFunc: () => Outer({ id }) };
    const tree = { props: { children: route } };
    w.patches.get('/library/app/:appid')?.(tree);
    return route;
  });
  return draw.renderFunc();
}

// Home: a route whose one child is a plain function that returns a memo, with the recent games inside
const Recents = (_: { autoFocus: boolean; showBackground: boolean }) => <div className="recents"><img className="art" src={`${CDN}/1245620/library_hero.jpg`} /><div className="caps">{GAMES.slice(0, 6).map((g, i) => <img key={g[0]} className={i ? '' : 'first'} src={`${CDN}/${g[0]}/${i ? 'library_600x900' : 'header'}.jpg`} />)}</div></div>;
const Home = memo(function Home() { return <div className="home">{[<div key="r" className="recents-box"><Fragment><Recents autoFocus showBackground /></Fragment></div>, <div key="t" className="tabs"><span className="on">What's New</span><span>Friends</span><span>Recommended</span></div>]}</div>; });
function HomePage() {
  const [route] = useState(() => { const r: any = { path: '/library/home', children: { ...(<Frame />) } }; w.patches.get('/library/home')?.(r); return r; });
  return route.children;
}
const Frame = () => <Home />;

// a long shelf of a big library (named as playtracker's scripts/bench-api.js names them), for bench.mjs
const WORDS = ['Star', 'Dark', 'Legend', 'Space', 'Hollow', 'Final', 'Super', 'Iron', 'Shadow', 'Neon', 'Lost', 'Crystal', 'Dragon', 'Cyber', 'Silent', 'Wild'], NOUNS = ['Knight', 'Quest', 'Saga', 'Odyssey', 'Tactics', 'Racer', 'Souls', 'Frontier', 'Chronicles', 'Arena', 'Empire', 'Drift', 'Protocol', 'Hunter'];
const MANY = Array.from({ length: 150 }, (_, i) => overview([3100000000 + i, `${WORDS[i % 16]} ${NOUNS[(i * 7) % 14]} ${['', 'II', '3', 'Origins', 'Remastered'][i % 5]} ${i}`.replace(/\s+/g, ' ')]));
MANY.forEach((o: any) => all.set(o.appid, o));

function App() {
  const path = usePath(), modal = useModal(), toasts = useToasts();
  const [, more] = useState(0); useEffect(() => { w.redraw = () => more((n) => n + 1); }, []);
  const game = /^\/library\/app\/(\d+)/.exec(path);
  const Page = [...w.routes].find(([r]: any) => path === r || path.startsWith(`${r}/`))?.[1];
  const [, view] = path.split('?');
  return <>
    <header><span>{Page || path === '/library/home' ? '' : 'Library'}</span><time>9:41 PM</time></header>
    <div id="stage">{game ? <GamePage key={game[1]} id={Number(game[1])} /> : Page ? <Page /> : path === '/many' ? <div className="grid">{MANY.map((o: any) => <Tile key={o.appid} app={o} context={{}} />)}</div> : path.startsWith('/library/home') ? <HomePage key={String(w.patches.has('/library/home'))} /> : <div className="grid">{GAMES.map((g) => <Tile key={g[0]} app={all.get(g[0])} context={{}} />)}</div>}</div>
    {view?.startsWith('menu') && <div className="veil"><GameMenu overview={all.get(Number(view.slice(5)))} /></div>}
    {view === 'quick' && <aside><div className="rail">{w.plugin.icon}</div><div className="qam">{w.plugin.titleView}{w.plugin.content}</div></aside>}
    {modal && <div className="veil">{modal}</div>}
    {!!toasts.length && <div className="toast" onClick={toasts.at(-1).onClick}>{w.plugin.icon}<div><b>{toasts.at(-1).title}</b><div>{toasts.at(-1).body}</div></div></div>}
    <footer><b>STEAM</b> MENU<span style={{ flex: 1 }} /><i>A</i> SELECT <i>B</i> BACK</footer>
  </>;
}
import('../../src/index').then(({ default: make }: any) => { w.plugin = make(); createRoot(document.getElementById('root')!).render(<App />); w.ready = true; });
