// Challenge games + game log, headless: node tests/challenge-ui.mjs <url> [shotDir]
import { check } from '../../_profile/tools/challenge-check.mjs';
// one decision of my own, picked by the Easy computer (true when the game is over)
const step = (p) => p.evaluate(async () => {
  const at = (f) => new URL('js/' + f, location.href).href;
  const [{ decide }, { view, waitingOn }] = [await import(at('ai.js')), await import(at('engine.js'))];
  const g = EK.S.game; if (!g || g.phase === 'over') return true;
  if (!EK.S.drawing && waitingOn(g).includes(0)) { const a = decide(view(g, 0), 'easy', Math.random, undefined); if (a) EK.act({ ...a, seat: 0 }); }
  return EK.S.game.phase === 'over';
});
// wait for my turn, answering the Nope question on the way
const calm = async (p) => { for (let i = 0; i < 40; i++) { if (await p.evaluate(() => EK.S.game && EK.S.game.phase === 'turn' && EK.S.game.cur === 0 && !document.querySelector('#sheet'))) return; const b = p.getByText('Let it happen'); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); await p.waitForTimeout(250); } };
await check({
  game: 'exploding-kittens', url: process.argv[2], out: process.argv[3],
  init: () => { try { if (!localStorage.getItem('ek:v1')) localStorage.setItem('ek:v1', JSON.stringify({ settings: { speed: 'fast', odds: true, study: true }, setup: { edition: 'original', players: 2, seats: [{ type: 'me', name: 'You' }, { type: 'bot', level: 'easy', name: 'Ada' }] } })); } catch (e) {} },
  ready: async (p) => { await p.waitForTimeout(800); const no = p.getByText('No thanks', { exact: true }); if (await no.isVisible().catch(() => false)) await no.click();
    // the first screen: on with the saved game, else the Original card
    const go = p.locator('[data-st-go]:visible'), card = p.locator('[data-st-card="original"]:visible');
    if (await go.count()) await go.click(); else if (await card.count()) await card.click();
    await p.waitForTimeout(150); },
  start: async (p) => { await p.click('[data-start]'); await p.waitForTimeout(500); const d = p.locator('.pf-dlg [data-a="1"]'); if (await d.isVisible()) await d.click(); await p.waitForTimeout(300); await calm(p); },
  off: (p) => p.evaluate(() => !document.querySelector('[data-undo], [data-hint], #p-felt .dial, .tracker')),
  move: async (p) => { for (let i = 0; i < 20; i++) { const n = await p.evaluate(() => EK.S.mine); await step(p); if (n || await p.evaluate(() => EK.S.mine)) break; await p.waitForTimeout(200); } await p.waitForTimeout(400); },
  leave: async (p) => { await calm(p); await p.click('[data-newgame]'); await p.waitForTimeout(300); await p.click('[data-start]'); },
  home: async (p) => { await calm(p); await p.click('[data-newgame]'); await p.waitForTimeout(300); },
  lost: () => { const s = JSON.parse(localStorage['ek:v1']); s.game = null; s.meta = null; localStorage['ek:v1'] = JSON.stringify(s); },
  finish: async (p) => { for (let i = 0; i < 1500; i++) { if (await step(p)) return; await p.waitForTimeout(60); } },
  finishMs: 4000, need: ['n', 'f', 'k', 'l', 'v', 'o'], x: ['place', 'draws', 'kittens', 'defuses', 'nopes'],
});