// End of a game (Tim, 2026-12-09): "Once a game finishes, the user wants to be able to see how everything
// went ... or just have a picture of the board". A real finished 4-player game (the real engine, medium
// computers in every seat), then: the result sheet shows; "See the board" puts it away and the table (every
// seat, the draw and discard piles) is in view with nothing on top; a "Game over" bar with "Show result" is on
// screen; "Show result" brings the sheet back (Replay, Play again). Phone 393x659 (WebKit), laptop 1280x800.
//   node tests/endview-ui.mjs [url] [--shots dir]      (no url: serves this folder itself)
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join, extname, dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { newGame, apply, view, waitingOn } from '../js/engine.js';
import { decide, makeRng } from '../js/ai.js';
const pw = createRequire(join(homedir(), '.claude/tools/') + 'x.js')('playwright');

const args = process.argv.slice(2);
const shots = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
if (shots) mkdirSync(shots, { recursive: true });
let url = args.find((a) => a.startsWith('http')), server = null;
if (!url) {
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
  const T = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
  server = createServer(async (rq, rs) => {
    let p = decodeURIComponent(rq.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
    try { const d = await readFile(join(ROOT, p)); rs.writeHead(200, { 'Content-Type': T[extname(p)] || 'application/octet-stream' }); rs.end(d); } catch { rs.writeHead(404); rs.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}/`;
}
let failed = 0;
const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) failed++; };

const CFG = { edition: 'original', players: 4, fast: false, stack: true, five: true, twoBoth: false };
let st = newGame(CFG, 5);
const r = makeRng(1);
for (let k = 0; k < 5000 && st.phase !== 'over'; k++) { const s = waitingOn(st)[0]; st = apply(st, decide(view(st, s), 'medium', r)); }
check(st.phase === 'over', 'fixture: a finished game');
const seats = [{ type: 'me', name: 'You' }, { type: 'bot', level: 'medium', name: 'Ada' }, { type: 'bot', level: 'medium', name: 'Bo' }, { type: 'bot', level: 'medium', name: 'Cy' }];
const store = JSON.stringify({ settings: { speed: 'fast' }, setup: { edition: 'original', players: 4, seats, myName: '' }, game: st, seats, review: [], tab: 'play', meta: { mode: null, helped: false, recorded: true, mine: 0, moves: [] }, undo: [] });

const LOOK = () => {
  const sh = document.querySelector('#sheet');
  const parts = [...document.querySelectorAll('.seat, .opp, #p-pile, .pile, .discard')].filter((e) => { const b = e.getBoundingClientRect(); return b.height > 0 && b.width > 0 && b.top < innerHeight && b.bottom > 0 && !e.closest('#sheet'); });
  const covered = parts.filter((e) => { const b = e.getBoundingClientRect(); const x = b.left + b.width / 2, y = Math.max(0, b.top) + Math.min(b.height / 2, 16); const hit = document.elementFromPoint(x, y); return !hit || !e.contains(hit); }).length;
  const bar = document.querySelector('.endbar');
  const bb = bar && bar.getBoundingClientRect();
  return { sheet: !!sh && !!sh.querySelector('[data-again]'), parts: parts.length, covered, bar: bar ? bar.textContent : '', barOn: !!bb && bb.height > 0 && bb.top >= 0 && bb.bottom <= innerHeight + 1 && document.elementFromPoint(bb.left + bb.width / 2, bb.top + bb.height / 2)?.closest('.endbar') === bar, scrollW: document.scrollingElement.scrollWidth - innerWidth };
};

for (const [label, engine, vp] of [['phone 393x659', 'webkit', { width: 393, height: 659 }], ['laptop 1280x800', 'chromium', { width: 1280, height: 800 }]]) {
  const browser = await pw[engine].launch();
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 });
  await ctx.addInitScript((v) => { try { if (!sessionStorage.getItem('s')) { localStorage.setItem('ek:v1', v); sessionStorage.setItem('s', '1'); } } catch (e) {} }, store);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.EK, null, { timeout: 15000 });
  const go = page.locator('[data-st-go]'); if (await go.count()) await go.click(); // the first screen: Continue
  await page.evaluate(() => { if (window.COACH) COACH.closeOffer(); document.querySelectorAll('.coach-offer').forEach((e) => e.remove()); });
  await page.waitForSelector('#sheet [data-again]', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(500);
  const a = await page.evaluate(LOOK);
  check(a.sheet, `${label}: result sheet shows`);
  if (shots) await page.screenshot({ path: join(shots, `${vp.width}-1-result.png`) });
  const see = page.locator('#sheet [data-seeboard]');
  check(await see.count() === 1, `${label}: "See the board" on the result sheet`);
  if (await see.count()) {
    await see.click(); await page.waitForTimeout(500);
    const b = await page.evaluate(LOOK);
    check(!b.sheet && b.parts >= 3 && b.covered === 0, `${label}: table uncovered (${b.covered}/${b.parts} covered, sheet ${b.sheet})`);
    check(/Game over/.test(b.bar) && /Show result/.test(b.bar) && b.barOn, `${label}: Game over bar on screen ("${b.bar}")`);
    check(b.scrollW <= 0, `${label}: no sideways scroll`);
    if (shots) await page.screenshot({ path: join(shots, `${vp.width}-2-board.png`) });
    await page.locator('.endbar [data-showresult]').click(); await page.waitForTimeout(500);
    const c = await page.evaluate(LOOK);
    check(c.sheet && await page.locator('#sheet [data-replay]').count() === 1, `${label}: Show result brings the sheet back (Replay, Play again)`);
  }
  check(!errors.length, `${label}: no console errors ${errors.join(' | ')}`);
  await browser.close();
}
if (server) server.close();
console.log(failed ? `${failed} FAILED` : 'ALL PASS');
process.exit(failed ? 1 : 0);
