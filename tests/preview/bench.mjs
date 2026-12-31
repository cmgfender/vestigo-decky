// What each screen costs on a slow processor: VESTIGO_URL=http://127.0.0.1:7797 [SLOW=10] node tests/preview/bench.mjs
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import './build.mjs';
const { chromium } = createRequire('/opt/')('playwright');
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const port = 7990 + Math.floor(Math.random() * 9), slow = Number(process.env.SLOW || 10);
const back = spawn('python3', [at('backend.py'), String(port), process.env.VESTIGO_URL], { env: { ...process.env, no_proxy: '127.0.0.1', SAMPLE_PLAYERS: '48211' }, stdio: ['ignore', 'ignore', 'inherit'] });
process.on('exit', () => back.kill());
await new Promise((r) => setTimeout(r, 2500));
const browser = await chromium.launch(), p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
let calls = 0, bytes = 0, pictures = 0;
p.on('response', async (r) => { if (r.url().includes(`:${port}`) && r.request().method() === 'POST' && !r.request().postData().includes('"_events"')) { calls++; bytes += Number(r.headers()['content-length'] || 0); } });
await p.route(/^https:/, (r) => { pictures++; return r.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="#a63"/></svg>' }); });
const cdp = await p.context().newCDPSession(p);
await cdp.send('Performance.enable');
const read = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
await p.goto(`file://${at('out/index.html')}#http://127.0.0.1:${port}`);
await p.waitForFunction(() => window.ready); await p.waitForTimeout(1500);
await p.evaluate(() => { window.long = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.long.push(e.duration))).observe({ entryTypes: ['longtask'] }); });
const step = async (name, act, wait = 2200) => {
  await p.evaluate(() => { window.long = []; }); calls = bytes = pictures = 0; const a = await read(); await act(); await p.waitForTimeout(wait); const b = await read(), long = await p.evaluate(() => window.long);
  console.log(`${name.padEnd(30)} work ${((b.TaskDuration - a.TaskDuration) * 1000).toFixed(0).padStart(5)} ms   script ${((b.ScriptDuration - a.ScriptDuration) * 1000).toFixed(0).padStart(5)}   longest ${Math.max(0, ...long).toFixed(0).padStart(4)}   questions ${calls}, ${(bytes / 1024).toFixed(0)} KB   pictures ${pictures}   nodes ${b.Nodes}`);
};
const go = (x) => step(x, () => p.evaluate((q) => window.go(q), x));
const set = (name, ...args) => p.evaluate(([n, a]) => fetch(window.BACKEND, { method: 'POST', body: JSON.stringify({ name: n, args: a }) }), [name, args]);
if (process.env.OFF || process.env.LIGHT) { // everything off, or Potato mode: what the stand-in Steam costs by itself
  await (process.env.OFF ? set('set_all', false) : set('set_feature', 'light', true));
  await p.reload(); await p.waitForFunction(() => window.ready); await p.waitForTimeout(1500);
  await p.evaluate(() => { window.long = []; });
}
await go('/library/home'); await go('/many'); await go('/'); await go('/many');
await step('news of the library, on covers', () => p.evaluate(() => fetch(window.BACKEND, { method: 'POST', body: JSON.stringify({ name: 'choose_game', args: [1, null] }) })));
await go('/library/home'); await go('/library/app/3100000001'); await step('its own page', () => p.evaluate(() => document.querySelector('._inner_1x > [tabindex="0"]')?.click()));
for (const x of ['stats', 'year', 'trophies', 'insights', 'library', 'series', 'switches']) await go(`/vestigo/${x}`);
await go('/x?quick'); await step('quick menu left open 5 s', async () => {}, 5000);
await step('quiet for 5 s', () => p.evaluate(() => window.go('/vestigo/server')), 5000);
await browser.close(); back.kill(); process.exit(0);
