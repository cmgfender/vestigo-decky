// Clicks through the plugin in a stand-in Steam: VESTIGO_URL=http://127.0.0.1:7799 (a throwaway server: it is changed)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import './build.mjs';
const { chromium } = createRequire('/opt/')('playwright');
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const url = process.env.VESTIGO_URL, port = 7900 + Math.floor(Math.random() * 90);
const back = spawn('python3', [at('backend.py'), String(port), '-'], { env: { ...process.env, no_proxy: '127.0.0.1', SAMPLE_PLAYERS: '48211' }, stdio: ['ignore', 'ignore', 'inherit'] });
process.on('exit', () => back.kill());
const browser = await chromium.launch();
const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
p.setDefaultTimeout(6000);
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => { if (/Vestigo/.test(m.text()) && m.type() !== 'info') errors.push(m.text()); });
let n = 0;
const ok = (name, yes) => { assert.ok(yes, name); n++; console.log('ok', name); };
const go = (x) => p.evaluate((q) => window.go(q), x);
const call = (name, ...args) => p.evaluate(([a, b]) => fetch(window.BACKEND, { method: 'POST', body: JSON.stringify({ name: a, args: b }) }).then((r) => r.json()), [name, args]);
const see = (t) => p.getByText(t).first().waitFor();
const gone = (t) => p.getByText(t).first().waitFor({ state: 'detached' });
const card = '._inner_1x > [tabindex="0"]';
try {
  for (let i = 0; i < 40; i++) { try { await fetch(`http://127.0.0.1:${port}`, { method: 'OPTIONS' }); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  await p.goto(`file://${at('out/index.html')}#http://127.0.0.1:${port}`);
  await p.waitForFunction(() => window.ready);

  // before a server
  await go('/library/app/1245620'); await see('on ProtonDB'); ok('no server: the card still has ProtonDB and players', !(await p.getByText('played', { exact: true }).count()));
  await go('/library/app/3000000001'); await p.waitForTimeout(500); ok('no server, not from Steam: no card', !(await p.locator(card).count()));
  await go('/x?quick'); await see('Start here'); await p.getByText('Connect Vestigo').click(); await see('Address'); ok('quick menu leads to the setup', true);
  await p.getByText('Look again').waitFor();
  await p.locator('input[type=text]').fill('127.0.0.1:2');
  await p.getByRole('button', { name: 'Use API key' }).click();
  await p.locator('input[type=password]').fill('example-only');
  await p.locator('input[type=text]').fill('127.0.0.1:1');
  ok('changing servers clears the key and resets sign-in', !(await p.locator('input[type=password]').count()));
  await p.getByRole('button', { name: 'Use API key' }).click();
  ok('a new connection starts with an empty key', !(await p.locator('input[type=password]').inputValue()));
  await p.getByRole('button', { name: 'Back', exact: true }).click();
  await p.getByRole('button', { name: 'Connect', exact: true }).click(); await p.waitForTimeout(1200);
  ok('a wrong address is said, not hung', await p.getByRole('button', { name: 'Connect', exact: true }).isEnabled());
  console.log('   says:', (await p.locator('main').innerText()).split('\n').slice(3, 12).join(' | '));
  await p.locator('input[type=text]').fill(url); await p.getByRole('button', { name: 'Connect', exact: true }).click(); await see('Connected'); ok('connects', true);

  // game pages
  await go('/library/app/1245620'); await see('Your time'); ok('card on a Steam game', (await p.locator(card).count()) === 1);
  await go('/library/app/3000000001'); await see('67% in'); ok('card on a non-Steam game, matched by name', true);
  await go('/library/app/3000000002'); await see('Not in Vestigo yet'); await p.locator(card).click(); await p.getByText('Choose the game').click();
  await p.locator('#stage input[type=text]').fill('witcher'); await p.locator('#stage').getByText('The Witcher 3').click(); await see('Last plays'); ok('choosing another game', await p.locator('#stage').getByText('The Witcher 3: Wild Hunt').count() === 1);
  await p.getByText('This is another game').click(); await p.getByText('Let Vestigo work it out').click(); await see('Vestigo has no game'); ok('and back to by itself', true);

  // each part of the card goes with its switch, at once
  await go('/library/app/1245620');
  for (const [key, text] of [['page_time', 'Your time'], ['page_left', 'How far you are'], ['page_history', 'Last 12 months'], ['page_achievements', 'Achievements'], ['page_status', 'Your status'], ['page_reviews', 'Steam reviews'], ['page_proton', 'ProtonDB'], ['page_players', 'Playing now']]) {
    await see(text); await go('/vestigo/pages'); const label = { page_time: 'Your time', page_left: 'Time left', page_achievements: 'Achievements', page_status: 'Status and rating', page_history: 'Your last year', page_reviews: 'Steam reviews', page_proton: 'ProtonDB rating', page_players: 'Playing now' }[key];
    await p.getByRole('switch', { name: label }).click(); await go('/library/app/1245620'); await p.waitForTimeout(500);
    ok(`${key} off`, !(await p.locator(card).filter({ hasText: text }).count()));
    if (key !== 'page_players') { await call('set_feature', key, true); await p.evaluate(() => window.pump()); await go('/vestigo/pages'); await p.getByRole('switch', { name: label }).click(); if (!(await call('state')).features[key]) await p.getByRole('switch', { name: label }).click(); await go('/library/app/1245620'); }
  }
  await go('/vestigo/pages'); await p.locator('select').selectOption('slim'); await go('/library/app/1245620'); await see('on 2 platforms'); ok('the slim card', (await p.locator(card).boundingBox()).height < 70);
  await go('/vestigo/pages'); await p.getByRole('switch', { name: 'Vestigo card' }).click(); await go('/library/app/1245620'); await p.waitForTimeout(500); ok('the whole card off', !(await p.locator(card).count()));

  // Home
  await go('/library/home'); await see('Carry on'); const home = p.locator('.vestigo-home'); ok('one row on Home, between the recent games and the tabs', (await home.count()) === 1 && await p.evaluate(() => { const h = document.querySelector('.vestigo-home'); return h.previousElementSibling.className === 'recents-box' && h.nextElementSibling.className === 'tabs'; }));
  await p.evaluate(() => window.redraw()); await p.waitForTimeout(200); ok('still one when Home draws again', (await home.count()) === 1); ok('nothing odd on it', !/undefined|NaN|\[object|null/.test(await home.innerText()));
  await home.getByText('Carry on').click(); await see('Last plays'); ok('Carry on opens the game', true);
  await go('/vestigo/covers'); await p.getByRole('switch', { name: 'Vestigo on Home' }).click(); await go('/library/home'); await p.waitForTimeout(400); ok('Home row off', !(await home.count()));

  // covers
  await go('/'); await p.locator('.vestigo-hours').first().waitFor(); ok('hours on covers', (await p.locator('.vestigo-hours').count()) > 5);
  await go('/vestigo/covers'); await p.getByRole('switch', { name: 'Hours on covers' }).click(); await go('/'); await p.waitForTimeout(400); ok('hours off', !(await p.locator('.vestigo-hours').count()));
  await go('/'); await p.locator('.box [role=img]').first().waitFor(); const badges = await p.locator('.box [role=img]').count(); ok(`badges on covers (${badges})`, badges > 3);
  await go('/vestigo/covers'); await p.getByRole('switch', { name: 'Backlog too' }).click(); await go('/'); await p.waitForTimeout(400); ok('Backlog too', (await p.locator('.box [role=img]').count()) > badges);
  await go('/vestigo/covers'); await p.getByRole('switch', { name: 'Status on covers' }).click(); ok('a switch under another one is off with it', await p.getByRole('switch', { name: 'Backlog too' }).isDisabled());
  await go('/'); await p.waitForTimeout(400); ok('covers off', !(await p.locator('.box [role=img]').count()));

  // menu, status
  await go('/x?menu 1145360'); await p.locator('.mitem', { hasText: 'Vestigo' }).waitFor(); await p.evaluate(() => window.redraw()); await p.waitForTimeout(200);
  ok('one line in the game menu, above Properties', (await p.locator('.mitem').allInnerTexts()).join().endsWith('Vestigo,Properties…'));
  await p.locator('.mitem', { hasText: 'Vestigo' }).click(); await p.locator('#stage').getByRole('button', { name: 'Dropped' }).click(); await p.waitForTimeout(700);
  ok('a status set here is on the server', (await (await fetch(`${url}/api/v1/games/1`)).json()).status === 'dropped');
  await p.locator('#stage').getByRole('button', { name: 'Completed' }).click(); await p.waitForTimeout(500);
  await p.locator('#stage input[type=range]').fill('3.5'); await p.waitForTimeout(1500); ok('a rating too', (await (await fetch(`${url}/api/v1/games/1`)).json()).rating === 7);
  ok('nothing odd on the game\'s own page', !/undefined|NaN|\[object|null/.test(await p.locator('#stage').innerText()));
  await go('/vestigo/covers'); await p.getByRole('switch', { name: 'Vestigo in the game menu' }).click(); await go('/x?menu 1145360'); await p.waitForTimeout(300); ok('menu off', !(await p.locator('.mitem', { hasText: 'Vestigo' }).count()));

  // play: ask, answer, log
  await p.evaluate(() => window.run(3000000002)); await p.waitForTimeout(900); await call('_shift', 3000000002, 25 * 60_000);
  await go('/x?quick'); await see('0:25:'); ok('the running game counts in the quick menu', true);
  await p.getByRole('button', { name: 'Pause' }).click(); await see('can\'t be paused'); ok('a pause that is not possible is said', true);
  await p.evaluate(() => window.run()); await see('Log Chrono Trigger?'); await p.locator('.toast').click(); await p.locator('.modal').getByRole('switch', { name: 'Remember for this game' }).click(); await p.locator('.modal').getByText('Always log').click(); await p.waitForTimeout(1500);
  const chrono = (await (await fetch(`${url}/api/v1/games?q=chrono`)).json()).items[0]; ok('answered yes: logged on the server', chrono?.minutes === 25);
  await p.evaluate(() => window.run(3000000002)); await p.waitForTimeout(900); await call('_shift', 3000000002, 10 * 60_000); await p.evaluate(() => window.run()); await see('10m played, 35m in all'); ok('then without a question, with the total', true);

  // Steam logging would count twice
  await go('/vestigo/playing'); await p.getByRole('switch', { name: 'Log Steam games' }).click(); await see('would count them twice'); await p.waitForTimeout(300); ok('refused with a linked Steam account', (await p.getByRole('switch', { name: 'Log Steam games' }).getAttribute('aria-checked')) === 'false');
  // everything off, everything back
  await go('/vestigo/switches'); await p.getByText('All off').click(); await p.getByRole('button', { name: 'Yes' }).click(); await p.waitForTimeout(400); ok('all off', !(await p.locator('[role=switch][aria-checked=true]').count()));
  await go('/x?quick'); await p.waitForTimeout(400); ok('nothing left in the quick menu', !(await p.getByText('Play next').count()));
  await go('/vestigo/switches'); await p.getByText('Defaults').click(); await p.getByRole('button', { name: 'Yes' }).click(); await p.waitForTimeout(400); ok('defaults', (await p.locator('[role=switch][aria-checked=true]').count()) > 15);
  for (const r of ['stats', 'year', 'trophies', 'insights', 'library', 'series', 'next', 'plays', 'timer', 'server']) { await go(`/vestigo/${r}`); await p.waitForTimeout(700); ok(`page ${r}`, !/undefined|NaN|\[object/.test(await p.locator('main').innerText())); }

  await go('/vestigo/library'); await see('Halo Infinite'); await p.locator('main').getByText('Halo Infinite').last().click(); await see('Last plays'); ok('a game this Steam does not have opens too', await p.locator('#stage').getByText('Halo Infinite').count() > 0 && !(await p.getByText('This is another game').count()));
  await go('/x?quick'); await see('Did you know'); await p.getByRole('button', { name: 'Mark completed' }).click(); await p.waitForTimeout(700); ok('a suggested status is set with one press', (await (await fetch(`${url}/api/v1/games/15`)).json()).status === 'completed');
  await p.evaluate(() => window.run(3000000002)); await p.waitForTimeout(900); await call('_shift', 3000000002, (600 - 35 + 1) * 60_000); await p.evaluate(() => window.run()); await see('10 hours in Chrono Trigger'); ok('a round number of hours is celebrated', true);

  // goes without a trace
  await p.evaluate(() => window.plugin.onDismount()); ok('unloading takes its pages back', await p.evaluate(() => !window.routes.size && !window.patches.size));
  await go('/'); await p.waitForTimeout(300);
  assert.deepEqual(errors, []);
  console.log(`${n} checks passed`);
} catch (e) { console.log(errors.join('\n')); await p.screenshot({ path: at('out/failed.png') }); console.error(e); process.exitCode = 1; } finally { await browser.close(); back.kill(); }
