// The first screen (a picture card per deck, one Continue bar), headless iPhone WebKit + laptop Chrome.
//   node tests/start-ui.mjs [shotDir]     SITE_ROOT=<other checkout> tests that one; ONLY=phone|laptop runs one of them
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = resolve(process.env.SITE_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..')), SHOTS = process.argv[2];
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const pw = createRequire(join(homedir(), '.claude/tools/package.json'))('playwright');
// card -> [the setup's deck, Streaking pack on]
const DECKS = { original: ['original', false], imploding: ['imploding', false], streak: ['original', true], party: ['party', false] };
// online.js without the network: a room this phone is still in comes back on resume() (unless ?gone)
const ROOM = `export function createOnline() { let f = () => {}; const snap = { status: 'lobby', code: '42', isHost: true, mySeat: 0, seats: [{ kind: 'human', name: 'Ann', online: true, isHost: true }, { kind: 'empty' }], options: { edition: 'party', levels: [] } };
  return { on: (k, g) => { if (k === 'change') f = g; }, leave: async () => {}, start: async () => ({ ok: true }), setSeat: async () => ({ ok: true }), createRoom: async () => { f(snap); return { ok: true }; }, joinRoom: async () => ({ ok: false, message: 'no' }),
  resume: async () => { if (sessionStorage.gone) return false; f(snap); return true; } }; }
export function findPlayers() {}`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

for (const [name, engine, viewport] of [['phone', 'webkit', { width: 393, height: 659 }], ['laptop', 'chromium', { width: 1280, height: 800 }]]) {
  if (process.env.ONLY && process.env.ONLY !== name) continue;
  test(name, { timeout: 240000 }, async (t) => {
    const srv = http.createServer(async (q, r) => {
      const p = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html');
      if (p === '/js/online.js') { r.writeHead(200, { 'content-type': 'text/javascript' }); r.end(ROOM); return; }
      try { const b = await readFile(join(ROOT, p)); r.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    t.after(() => { srv.closeAllConnections(); srv.close(); });
    const browser = await pw[engine].launch(); t.after(() => browser.close());
    const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', reducedMotion: 'reduce', ...(name === 'phone' ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
    await ctx.addInitScript(() => { try { if (!localStorage.getItem('ek:v1')) localStorage.setItem('ek:v1', JSON.stringify({ settings: { speed: 'fast', five: false, study: false }, setup: { edition: 'original', players: 3 } })); } catch (e) { /* no storage */ } });
    await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort());
    const p = await ctx.newPage(), errs = [], URL0 = `http://127.0.0.1:${srv.address().port}/`;
    p.setDefaultTimeout(6000); p.on('pageerror', (e) => errs.push(e.message));
    const wait = (ms) => p.waitForTimeout(ms);
    const shot = async (n) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, `${n}-${name}.png`) }); };
    const calm = async () => { const no = p.getByText('No thanks', { exact: true }); if (await no.isVisible().catch(() => false)) { await no.click(); await wait(200); } };
    const open = async (h = '') => { await p.goto('about:blank'); await p.goto(URL0 + h); await p.waitForFunction(() => window.EK); await wait(500); await calm(); };
    const cards = () => p.locator('[data-st-card]:visible').count();
    const saved = () => p.evaluate(() => { const d = JSON.parse(localStorage['ek:v1']); return d.game ? { gid: d.meta.gid, ed: d.game.cfg.edition, streak: !!d.game.cfg.streak, n: d.game.log.length } : null; });
    const games = () => p.evaluate(() => Profile.stats().games);
    const inGame = () => p.locator('#p-felt').isVisible();
    const picked = () => p.evaluate(() => [document.querySelector('[data-edition][aria-pressed="true"]').dataset.edition, document.querySelector('#v-play [data-set="streak"]').checked]);
    const back = async () => { await p.goBack({ waitUntil: 'commit' }).catch(() => {}); await wait(400); };
    const yes = '.pf-ask [data-a="1"]', no = '.pf-ask [data-a="0"]', asks = () => p.locator('.pf-ask').count();
    // my decisions, picked by the Easy computer, until I've made n moves; stops = 'mine' (my turn again) or 'bot' (a computer is next)
    const play = async (n, stops) => { for (let i = 0; i < 400; i++) {
      const done = await p.evaluate(async ([n, stops]) => {
        const at = (f) => new URL('js/' + f, location.href).href, [{ decide }, { view, waitingOn }] = [await import(at('ai.js')), await import(at('engine.js'))], g = EK.S.game, mine = waitingOn(g).includes(0);
        if (EK.S.mine >= n && (stops === 'mine' ? mine && g.phase === 'turn' : !waitingOn(g).includes(0))) return true;
        if (!EK.S.drawing && mine) { const a = decide(view(g, 0), 'easy', Math.random, undefined); if (a) EK.act({ ...a, seat: 0 }); }
        return EK.S.mine >= n && stops === 'bot' && !waitingOn(EK.S.game).includes(0) ? (document.querySelector('nav.tabs [data-tab=play]').click(), true) : false;
      }, [n, stops]);
      if (done) return; await wait(60);
    } throw new Error('never got there'); };

    await t.test('opening the site shows the four decks on one screen', async () => {
      await open(); assert.equal(await cards(), 4);
      const s = await p.evaluate(() => { const e = document.querySelector('#start'), nav = document.querySelector('nav.tabs').getBoundingClientRect(), foot = document.querySelector('.st-foot').getBoundingClientRect().bottom; return { scroll: e.scrollHeight - e.clientHeight, page: document.documentElement.scrollWidth - innerWidth, foot, bar: nav.top > 100 ? nav.top : innerHeight, low: Math.min(...[...document.querySelectorAll('.st-card')].map((c) => c.offsetHeight)) }; });
      assert.ok(s.scroll <= 0 && s.page <= 0 && s.foot <= s.bar && s.low >= (name === 'phone' ? 180 : 280), JSON.stringify(s));
      assert.equal(await p.locator('[data-st-go]').count(), 0, 'nothing to continue yet');
      assert.equal(await p.locator('a[href="../"]:visible').count(), 1, 'the Hub icon');
    });
    for (const id of Object.keys(DECKS)) await t.test(`${id}: its card opens the setup with that deck; back leads to the cards`, async () => {
      await p.click(`[data-st-card="${id}"]`); await p.waitForSelector('[data-start]'); assert.deepEqual(await picked(), DECKS[id]); assert.equal(await cards(), 0);
      if (id === 'imploding') { await p.reload(); await p.waitForSelector('[data-start]'); assert.deepEqual(await picked(), DECKS[id], 'reloaded in the setup'); await shot('setup'); await back(); }
      else { await p.click('.st-back:visible'); await wait(200); }
      assert.equal(await cards(), 4);
    });
    await t.test('a card changes only its own deck and pack; every mix can still be made in the setup', async () => {
      const set = () => p.evaluate(() => { const s = { ...EK.S.settings }; delete s.streak; return s; }), was = await set(); assert.equal(was.five, false);
      await p.click('[data-st-card="streak"]'); await p.click('[data-edition="imploding"]'); assert.deepEqual(await picked(), ['imploding', true], 'Imploding + Streaking');
      await p.click('[data-edition="party"]'); assert.deepEqual(await picked(), ['party', false]); assert.ok(await p.locator('#v-play [data-set="streak"]').isDisabled(), 'not with the Party Pack');
      await p.click('[data-edition="original"]'); assert.deepEqual(await picked(), ['original', true]); await back();
      await p.click('[data-st-card="party"]'); assert.equal(await p.evaluate(() => EK.S.settings.streak), true, 'the Party Pack leaves the switch alone'); await back();
      await p.click('[data-st-card="imploding"]'); await p.click('#v-play .addon .switch'); assert.deepEqual(await picked(), ['imploding', true]); await back();
      await p.click('[data-st-card="original"]'); assert.deepEqual(await picked(), ['original', false]); await back(); assert.deepEqual(await set(), was);
    });
    await t.test('"?" opens the rules and doesn’t start that deck', async () => {
      for (const id of ['original', 'streak']) {
        await p.click(`[data-st-rules="${id}"]`); await p.waitForSelector('.coach-rules'); await wait(300);
        const seen = await p.evaluate(() => { const r = document.querySelector('.coach-rules-body').getBoundingClientRect(); return [...document.querySelectorAll('.coach-rules-body h3')].filter((h) => { const b = h.getBoundingClientRect(); return b.top >= r.top - 2 && b.bottom <= r.bottom; }).map((h) => h.textContent); });
        assert.ok(seen.includes(id === 'original' ? 'Goal' : 'Decks and options'), id + ': ' + seen);
        if (id === 'streak') await back(); else await p.click('.coach-x');
        await wait(300); assert.equal(await p.locator('.coach-rules').count(), 0); assert.equal(await cards(), 4);
      }
    });
    let g = null;
    await t.test('a game started from a card survives a reload in the middle', async () => {
      await p.click('[data-st-card="imploding"]'); await p.click('#v-play .addon .switch'); await p.click('[data-start]'); await wait(400); assert.ok(await inGame());
      await play(1, 'mine'); await wait(200); g = await saved(); assert.deepEqual([g.ed, g.streak], ['imploding', true]);
      await p.reload(); await p.waitForFunction(() => window.EK); await wait(400);
      assert.ok(await inGame(), 'straight back in the game'); assert.equal(await cards(), 0); assert.deepEqual(await saved(), g);
    });
    await t.test('Back shows the cards; opened in the middle of a computer’s turn, the computers wait for Continue', async () => {
      await back(); assert.equal(await cards(), 4); await shot('continue');
      assert.match(await p.locator('[data-st-go]').innerText(), /Continue\s+Original \+ Imploding · 3 players · Your turn/); assert.match(await p.locator('[data-st-card="imploding"]').innerText(), /Playing/);
      await p.click('[data-st-go]'); await wait(300); assert.ok(await inGame()); assert.deepEqual(await saved(), g);
      await play(2, 'bot'); await wait(200); assert.equal(await cards(), 4, 'Play tapped in the game: the cards');
      const s = await saved(); await wait(2500); assert.deepEqual(await saved(), s, 'the computers wait');
      await p.click('nav.tabs [data-tab=settings]'); await wait(1500); await back(); assert.equal(await cards(), 4); assert.deepEqual(await saved(), s, 'also from Settings');
      await p.click('[data-st-go]'); for (let i = 0; i < 60 && (await saved()).n === s.n; i++) await wait(100); assert.ok((await saved()).n > s.n, 'and go on after it');
      await play(3, 'mine'); await wait(200); g = await saved();
    });
    await t.test('opening the site again shows the cards with Continue', async () => {
      await open(); assert.equal(await cards(), 4); await p.click('[data-st-go]'); await wait(300); assert.ok(await inGame()); assert.deepEqual(await saved(), g);
      await p.click('nav.tabs [data-tab=learn]'); await p.click('nav.tabs [data-tab=play]'); await wait(300); assert.ok(await inGame(), 'from another section: the game');
      await p.click('nav.tabs [data-tab=play]'); await wait(300); assert.equal(await cards(), 4);
    });
    await t.test('a card with a game saved: the setup keeps it (Back to game), Deal asks first; no keeps it, yes counts the loss once', async () => {
      const n = await games();
      await p.click('[data-st-card="party"]'); await p.click('[data-resume]'); await wait(300); assert.ok(await inGame()); assert.deepEqual(await saved(), g); await back(); assert.equal(await cards(), 4);
      await p.click('[data-st-link="daily"]'); await p.waitForSelector(yes); assert.match(await p.locator('.pf-ask').innerText(), /counts as a loss/); await shot('asks'); await p.click(no); await wait(400); assert.equal(await cards(), 4, 'Daily: no stays on the cards'); assert.deepEqual(await saved(), g);
      await p.click('[data-st-link="daily"]'); await p.waitForSelector(yes); await wait(300); await back(); assert.equal(await asks(), 0); assert.equal(await cards(), 4, 'the phone’s Back = no'); assert.deepEqual(await saved(), g);
      await p.click('[data-st-card="party"]'); await p.click('[data-start]'); await p.waitForSelector(yes); assert.match(await p.locator('.pf-ask').innerText(), /counts as a loss/); await p.click(no); await wait(400); assert.ok(await inGame(), 'Keep playing'); assert.deepEqual(await saved(), g); assert.equal(await games(), n);
      await back(); assert.equal(await cards(), 4); await p.click('[data-st-card="party"]'); await p.click('[data-start]'); await p.click(yes); await wait(500);
      assert.ok(await inGame()); const s = await saved(); assert.equal(s.ed, 'party'); assert.notEqual(s.gid, g.gid); assert.equal(await games(), n + 1);
      await back(); assert.equal(await cards(), 4); assert.match(await p.locator('[data-st-go]').innerText(), /Party Pack/); g = s;
    });
    await t.test('Play online, Daily and My stats from the cards', async () => {
      await p.click('[data-st-link="stats"]'); await p.waitForSelector('.pf-panel'); await wait(300); await back(); assert.equal(await p.locator('.pf-panel').count(), 0); assert.equal(await cards(), 4);
      await p.click('[data-st-link="online"]'); await wait(200); assert.ok(await p.evaluate(() => { const b = document.querySelector('[data-join]').getBoundingClientRect(), d = document.querySelector('.dealbar').getBoundingClientRect(); return b.top > 0 && b.bottom <= d.top; }), 'the room code box is on screen'); await back(); assert.equal(await cards(), 4);
      await p.click('[data-st-link="daily"]'); await p.click(yes); await wait(500); assert.ok(await inGame()); await back(); assert.match(await p.locator('[data-st-go]').innerText(), /Daily game/);
      await p.click('[data-st-link="daily"]'); await wait(400); assert.equal(await asks(), 0); assert.ok(await inGame(), 'today’s Daily goes on');
    });
    await t.test('straight in: #play and an online room; the cards never cover a room; a room that is gone shows the cards', async () => {
      g = await saved(); await open('#play'); assert.ok(await inGame()); assert.equal(await cards(), 0);
      await p.evaluate(() => { localStorage['online.exploding-kittens'] = '42'; }); await open(); assert.equal(await cards(), 0); assert.equal(await p.locator('.roomcode').innerText(), '42');
      await p.click('nav.tabs [data-tab=play]'); await wait(200); assert.equal(await cards(), 0, 'Play tapped in a room');
      await p.click('[data-leave]'); await wait(300); assert.equal(await p.locator('[data-resume]').count(), 1, 'the game from before the room is back'); await p.click('.st-back:visible'); assert.equal(await cards(), 4); assert.match(await p.locator('[data-st-go]').innerText(), /Daily game/);
      await p.evaluate(() => { localStorage['online.exploding-kittens'] = '42'; sessionStorage.gone = 1; }); await open(); assert.equal(await cards(), 4); await p.click('[data-st-card="original"]'); await p.waitForSelector('[data-start]'); assert.deepEqual(await picked(), DECKS.original);
    });
    await t.test('no page errors', () => assert.deepEqual(errs, []));
  });
}
