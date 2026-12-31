// Exercise the real plugin and a disposable Vestigo server through the Steam preview.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const { createApp } = await import(pathToFileURL(path.resolve(process.env.VESTIGO_SERVER, 'src/server.js')));
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const temp = mkdtempSync(path.join(tmpdir(), 'vestigo-plays-'));
const app = createApp({ dbFile: path.join(temp, 'test.db'), scheduler: false, password: '', log: { info() {}, warn() {}, error() {} } });
const listen = async (port) => {
  app.server.listen(port, '127.0.0.1');
  await once(app.server, 'listening');
  return app.server.address().port;
};
const back = spawn('python3', [here('backend.py'), '0', '-'], {
  env: { ...process.env, TMPDIR: temp, SAMPLE_PLAYERS: '100' }, stdio: ['ignore', 'pipe', 'inherit'],
});
let browser, page;
const errors = [];
try {
  const bridgePort = Number((await once(back.stdout, 'data', { signal: AbortSignal.timeout(15000) }))[0].toString().trim());
  assert.ok(bridgePort > 0);
  const bridge = 'http://127.0.0.1:' + bridgePort + '/';
  const port = await listen(0);
  const url = 'http://127.0.0.1:' + port;
  const rpc = async (name, ...args) => (await fetch(bridge, { method: 'POST', body: JSON.stringify({ name, args }) })).json();
  const play = async (id, title, minutes) => {
    await rpc('game_started', id, title, false);
    await rpc('_shift', id, minutes * 60000);
    return rpc('game_stopped', id);
  };
  const until = async (check, description) => {
    for (let i = 0; i < 80; i++) { if (await check()) return; await wait(100); }
    assert.fail(description);
  };
  const total = async () => (await (await fetch(url + '/api/v1/sessions')).json()).total_minutes;
  assert.ok((await rpc('connect', url, '', '')).ok);
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const address = route.request().url().split('#')[0];
    if (address === bridge + 'preview') return route.fulfill({ path: here('out/index.html'), contentType: 'text/html' });
    if (address === bridge + 'bundle.js') return route.fulfill({ path: here('out/bundle.js'), contentType: 'text/javascript' });
    if (address === bridge && route.request().method() === 'POST') return route.continue();
    return route.abort();
  });
  await page.goto(bridge + 'preview#' + bridge);
  await page.waitForFunction(() => window.ready);
  const go = (where) => page.evaluate((to) => window.go(to), where);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const see = (text) => page.getByText(text, { exact: false }).first().waitFor();
  const remember = page.getByRole('switch', { name: 'Remember for this game' });
  await go('/x?quick');
  const long = 'A very long game title with an unusually long subtitle for the narrow menu';
  await play(3000000003, long, 12);
  await play(3000000003, long, 30);
  await see('30m ·');
  await button('View all plays (2)').waitFor();
  assert.equal(await button('Log once').count(), 1);
  assert.ok(await page.locator('.qam').evaluate((el) => el.scrollWidth <= el.clientWidth + 1), 'quick menu overflows');
  await button('Log once').press('Enter');
  await until(async () => await total() === 30, 'the 30-minute session should be saved on its own');
  await see('12m ·');
  await button('Skip once').click();
  await button('Skip once').waitFor({ state: 'detached' });
  assert.equal(await total(), 30);
  console.log('PASS Narrow quick menu and independent decisions for two plays of one game');

  await play(3000000003, long, 8);
  await remember.click();
  await button('Never log').click();
  await until(async () => (await rpc('state')).never.length === 1, 'missing preference');
  const ignored = await play(3000000003, long, 10);
  assert.ok(!ignored.logged && !ignored.ask);
  assert.equal(await total(), 30);
  console.log('PASS Remember applies to this play and future plays');

  await go('/vestigo/plays');
  await page.locator('main').getByText('Recent plays in Vestigo').waitFor();
  await new Promise((resolve) => app.server.close(resolve));
  await play(3000000004, 'Offline puzzle', 40);
  await button('Log once').click();
  await see('Saved on this Deck');
  await see('Offline.');
  await see('1 play · 40m');
  await listen(port);
  await button('Send now').click();
  await button('Send now').waitFor({ state: 'detached' });
  await until(async () => await total() === 70, 'reconnect must save 40 minutes exactly once');
  await see('Offline puzzle');
  assert.deepEqual(errors, []);
  console.log('PASS Offline save, manual retry, confirmed server history and 70 minutes total');
} catch (err) {
  if (page) console.error((await page.locator('body').innerText().catch(() => '')).slice(-1200), errors);
  throw err;
} finally {
  await browser?.close();
  back.kill();
  app.close();
  rmSync(temp, { recursive: true, force: true });
}
