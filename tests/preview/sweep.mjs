// Opens many games, one after the other, and says which of them trip or read oddly.
// VESTIGO_URL=http://127.0.0.1:7797 [GAMES=40] node tests/preview/sweep.mjs
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import './build.mjs';
const { chromium } = createRequire('/opt/')('playwright');
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const port = 7970 + Math.floor(Math.random() * 9), many = Number(process.env.GAMES || 40);
const back = spawn('python3', [at('backend.py'), String(port), process.env.VESTIGO_URL], { env: { ...process.env, no_proxy: '127.0.0.1', SAMPLE_PLAYERS: '48211' }, stdio: ['ignore', 'ignore', 'inherit'] });
process.on('exit', () => back.kill());
await new Promise((r) => setTimeout(r, 2500));
const browser = await chromium.launch(), p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
let where = '', bad = 0;
const say = (what) => { bad++; console.log(`${where}: ${what.slice(0, 200)}`); };
p.on('pageerror', (e) => say(e.message));
p.on('console', (m) => { if (/Vestigo|key/.test(m.text()) && m.type() === 'error') say(m.text()); });
await p.route(/^https:/, (r) => r.abort());
await p.goto(`file://${at('out/index.html')}#http://127.0.0.1:${port}`);
await p.waitForFunction(() => window.ready); await p.waitForTimeout(1000);
const card = '._inner_1x > [tabindex="0"]', odd = /undefined|NaN|\[object|\bnull\b|Infinity/;
const list = await (await fetch(`${process.env.VESTIGO_URL}/api/v1/games?limit=2000`)).json();
const ids = list.items.filter((_, i, a) => i % Math.max(1, Math.floor(a.length / many)) === 0);
await p.evaluate(() => window.go('/vestigo/library')); await p.waitForTimeout(700);
for (const g of ids) {
  where = `${g.id} ${g.title}`;
  // the card with this game's data, then its own page
  await fetch(`http://127.0.0.1:${port}`, { method: 'POST', body: JSON.stringify({ name: 'choose_game', args: [3000000001, { id: g.id, title: g.title, created_at: g.created_at }] }) });
  await p.evaluate(() => window.go('/library/app/3000000001')); await p.waitForTimeout(650);
  if (!(await p.locator(card).count())) { say('no card'); continue; }
  if (odd.test(await p.locator(card).innerText())) say(await p.locator(card).innerText());
  await p.locator(card).click(); await p.waitForTimeout(350);
  const text = await p.locator('#stage').innerText();
  if (!text.includes(g.title) || odd.test(text)) say(`page: ${text.match(new RegExp(`.{0,40}(${odd.source}).{0,40}`))?.[0] ?? text}`);
}
console.log(`${ids.length} games, ${bad} faults`);
await browser.close(); back.kill(); process.exit(bad ? 1 : 0);
