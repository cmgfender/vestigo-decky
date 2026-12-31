// The bad days: a server that goes away, a library with nothing in it, Potato mode, a big library in pages.
// VESTIGO_URL=http://127.0.0.1:7797 node tests/preview/rough.mjs
import { spawn } from 'node:child_process';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import './build.mjs';
const { chromium } = createRequire('/opt/')('playwright');
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const port = 7940 + Math.floor(Math.random() * 9), door = port + 10, to = new URL(process.env.VESTIGO_URL), shots = process.env.SHOTS;
// a door in front of the server that can be shut, or made slow
let shut = false, slow = 0; const asked = [];
const web = createServer((q, r) => {
  if (shut) return q.socket.destroy();
  asked.push(q.url);
  setTimeout(() => { const o = request({ host: to.hostname, port: to.port, path: q.url, method: q.method, headers: q.headers }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); }); o.on('error', () => r.destroy()); q.pipe(o); }, slow);
}).listen(door, '127.0.0.1');
const back = spawn('python3', [at('backend.py'), String(port), `http://127.0.0.1:${door}`], { env: { ...process.env, no_proxy: '127.0.0.1', SAMPLE_PLAYERS: '48211' }, stdio: ['ignore', 'ignore', 'inherit'] });
process.on('exit', () => back.kill());
await new Promise((r) => setTimeout(r, 2500));
const browser = await chromium.launch(), p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
p.setDefaultTimeout(6000);
const errors = []; let calls = [], pictures = 0, n = 0;
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => { if (/Vestigo/.test(m.text()) && m.type() === 'error') errors.push(m.text()); });
p.on('request', (r) => { if (r.method() === 'POST' && r.url().includes(`:${port}`)) { const b = JSON.parse(r.postData()); if (b.name !== '_events') calls.push(`${b.name} ${b.args?.[0] ?? ''}`); } });
await p.route(/^https:/, (r) => { if (!/library_hero|logo\.png/.test(r.request().url())) pictures++; return r.abort(); });
const ok = (name, yes) => { assert.ok(yes, name); n++; console.log('ok', name); };
const go = async (x, wait = 900) => { calls = []; pictures = 0; await p.evaluate((q) => window.go(q), x); await p.waitForTimeout(wait); };
const call = (name, ...args) => p.evaluate(([a, b]) => fetch(window.BACKEND, { method: 'POST', body: JSON.stringify({ name: a, args: b }) }).then((r) => r.json()), [name, args]);
const text = () => p.locator('main').innerText(), shot = async (name) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png` }); };
const card = '._inner_1x > [tabindex="0"]';
try {
  await p.goto(`file://${at('out/index.html')}#http://127.0.0.1:${port}`); await p.waitForFunction(() => window.ready); await p.waitForTimeout(800);

  await go('/x?quick', 1500); const twice = calls.filter((c, i) => c.startsWith('read') && calls.indexOf(c) !== i);
  ok(`the quick menu asks each thing once (${calls.length})`, !twice.length); await go('/vestigo/server'); await go('/x?quick', 1200);
  ok(`opened again: nothing it still knows is asked (${calls.join(', ')})`, calls.filter((c) => c.startsWith('read')).every((c) => c === 'read timer'));

  slow = 1500; await go('/library/app/3100000001', 500); const room = (await p.locator('.playbar').boundingBox()).y; await shot('slow-1');
  await p.locator(card).waitFor(); await p.waitForTimeout(600); const full = (await p.locator('.playbar').boundingBox()).y; await shot('slow-2');
  ok(`the page does not jump when a slow answer comes (${room} to ${full})`, Math.abs(room - full) <= 2); slow = 0;

  await go('/vestigo/library'); await p.getByRole('button', { name: 'More' }).click(); await p.waitForTimeout(600); ok('the library in pages', /25 to 48 of/.test(await text())); await shot('library-2'); ok('a new page starts at its first game', await p.evaluate(() => document.activeElement?.getBoundingClientRect().top > 0 && document.activeElement?.innerText.length > 3 && !/More/.test(document.activeElement.innerText)));
  await p.getByRole('button', { name: 'Back' }).last().click(); await p.waitForTimeout(300); ok('and back', /1 to 24 of/.test(await text()));

  await call('set_feature', 'light', true); await go('/vestigo/switches'); await p.getByRole('switch', { name: 'Potato mode' }).click(); await p.waitForTimeout(300);
  if (!(await call('state')).features.light) await p.getByRole('switch', { name: 'Potato mode' }).click(); await p.waitForTimeout(300);
  await go('/library/app/3100000004'); await p.locator(card).waitFor(); await shot('potato-card'); await p.locator(card).click(); await p.waitForTimeout(600); await shot('potato-page');
  ok(`Potato mode: no pictures (${pictures})`, pictures === 0); await go('/library/home'); await shot('potato-home'); ok('and Home still has its row', (await p.locator('.vestigo-home').count()) === 1);
  await go('/vestigo/switches'); await p.getByRole('switch', { name: 'Potato mode' }).click(); await p.waitForTimeout(300);

  // Battery saver: only at work while unplugged
  const plug = async (out) => { await call('_unplug', out); await call('state'); await p.evaluate(() => window.pump()); await p.waitForTimeout(400); };
  await plug(false); await p.getByRole('switch', { name: 'Battery saver' }).click(); await p.waitForTimeout(400);
  ok('Battery saver on the charger: nothing changes', (await call('state')).features.battery && !(await call('state')).saving);
  await plug(true); ok('unplugged: it says so', /It is working now/.test(await text())); await shot('battery-switches');
  await go('/library/app/1245620'); await p.locator(card).waitFor(); await p.waitForTimeout(700); ok('and the card has no ProtonDB and no players', !/ProtonDB|Playing now/.test(await p.locator(card).innerText())); await shot('battery-card');
  await p.locator(card).click(); await p.waitForTimeout(600); ok(`and no big picture (${pictures})`, pictures === 0); await go('/x?quick', 900); ok('the quick menu says so', /Battery saver is on/.test(await p.locator('.qam').innerText()));
  await plug(false); ok('plugged in: gone by itself', !/Battery saver is on/.test(await p.locator('.qam').innerText()));
  await go('/library/app/1245620'); await p.waitForTimeout(900); ok('and ProtonDB is back', /ProtonDB/.test(await p.locator(card).innerText()));
  await call('set_feature', 'battery', false); await go('/vestigo/switches');

  shut = true; await go('/library/app/3100000004', 1200); ok('server away: a card seen before is still there', (await p.locator(card).count()) === 1);
  await call('read', 'records', null); await p.waitForTimeout(900); await p.locator(card).click(); await p.waitForTimeout(700); await shot('away-seen'); ok('and its page says the numbers are old', /can't be reached/.test(await p.locator('#stage').innerText()));
  await go('/library/app/3100000007', 1500); await shot('away-card'); ok('and a game not seen before has what the kept list says', (await p.locator(card).count()) === 1);
  await p.locator(card).click(); await p.waitForTimeout(600); await shot('away-page'); ok('its page says so', /can't be reached/.test(await p.locator('#stage').innerText()));
  for (const x of ['stats', 'year', 'trophies', 'insights', 'library', 'series', 'next', 'plays', 'timer', 'server']) { await go(`/vestigo/${x}`, 900); const t = await text(); ok(`away: ${x} says something`, t.length > 20 && (x === 'library' || x === 'server' || x === 'timer' || t.length > 200 || /Try again/.test(t)) && !/undefined|NaN|Loading…|Looking…/.test(t)); }
  await go('/x?quick', 1200); await shot('away-quick'); ok('away: the quick menu says so', /said last/.test(await p.locator('.qam').innerText())); await go('/library/home', 1200); await shot('away-home');
  await go('/vestigo/trophies', 900); shut = false; await p.getByRole('button', { name: 'Try again' }).click(); await p.waitForTimeout(1200); ok('back again: read without a restart', !/can't be reached/.test(await text()));

  // pressing a switch many times quickly ends where the last press left it
  await go('/vestigo/covers'); const sw = p.getByRole('switch', { name: 'Status on covers' }), was = await sw.getAttribute('aria-checked');
  for (let i = 0; i < 7; i++) await sw.click({ delay: 0 }); await p.waitForTimeout(700);
  ok('seven quick presses', (await sw.getAttribute('aria-checked')) !== was && String((await call('state')).features.badges) === await sw.getAttribute('aria-checked'));
  assert.deepEqual(errors, []); console.log(`${n} checks passed`);
} catch (e) { console.log(errors.join('\n')); await p.screenshot({ path: at('out/failed.png') }); console.error(e.message.slice(0, 900)); process.exitCode = 1; } finally { await browser.close(); back.kill(); web.close(); process.exit(); }
