// Fit pass (2026-11-27): can you see everything, at every screen size, when the table is crowded?
//   node tests/fit-ui.mjs <url> [--shots dir] [--only 393x659]
// Two states per size: normal (Original, 4 players, 7-ish cards) and crowded (Party Pack, 10 players
// with 12-letter names, a 14-card hand with 9 cat cards, a busy discard), plus the See the Future and
// Favor sheets on the crowded table. Checks:
// - no page scroll either way; every seat, both piles, the hand and the buttons are on screen
// - every held card's name prints >= 10 px and its visible strip shows >= 80% of the name
// - counts that matter (cards left, discard, seat counts, the dial %) >= 12 px
// - seat names >= 10 px and show at least 6 letters (or the whole name)
// - buttons >= 36 px tall; sheet cards' names >= 10 px, sheet fits the screen (or scrolls inside)
// - no console errors
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(join(homedir(), '.claude/tools/') + 'x.js');
const pw = require('playwright');

const args = process.argv.slice(2);
const url = (args.find((a) => a.startsWith('http')) || 'http://127.0.0.1:8762/').replace(/[#?].*$/, '') + '?nosw';
const shots = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
let failed = 0;
const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) failed++; };
const SIZES = [
  ['393x659', 'webkit', 393, 659, true], ['320x568', 'webkit', 320, 568, true],
  ['659x393', 'webkit', 659, 393, true], ['1280x800', 'chromium', 1280, 800, false],
  ['1440x900', 'chromium', 1440, 900, false],
].filter((s) => !only || s[0] === only);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(page, fn, ms = 8000, arg) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await wait(80); }
  return false;
}
const LONG = ['Bartholomew', 'Maximiliana', 'Christopher', 'Alexandrina', 'Gwendolynne', 'Throckmorton', 'Evangelina', 'Fitzgerald', 'Persephone'];

// deal a game, wait for your turn, then (crowded) stack the hand and discard from the pile
async function setup(page, crowded) {
  await page.goto(url);
  await until(page, () => !!window.EK);
  await page.evaluate((o) => {
    if (window.COACH) COACH.closeOffer();
    const n = o.crowded ? 10 : 4;
    EK.S.settings.speed = 'fast';
    EK.S.setup.players = n; EK.S.setup.edition = o.crowded ? 'party' : 'original';
    EK.S.setup.seats = [{ type: 'me', name: 'You' }, ...o.LONG.slice(0, n - 1).map((nm, i) => ({ type: 'bot', level: ['easy', 'medium', 'hard'][i % 3], name: o.crowded ? nm : nm.slice(0, 5) }))];
    EK.S.screen = null; EK.startGame('', true); // true = the last one may go, don't ask
  }, { crowded, LONG });
  // the computers wait while you're asked something (Nope it?, Favor, Defuse): answer, until it's your turn
  const t0 = Date.now();
  while (Date.now() - t0 < 40000) {
    const s = await page.evaluate(() => ({ my: EK.S.game && EK.S.game.phase === 'turn' && EK.S.game.cur === 0 && !document.querySelector('#sheet'), ask: !!document.querySelector('#sheet [data-pass], #sheet [data-insert], #sheet [data-give], #sheet [data-close]') }));
    if (s.my) break;
    if (s.ask) { await wait(350); await page.click('#sheet [data-pass], #sheet [data-insert], #sheet [data-give], #sheet [data-close]').catch(() => {}); }
    await wait(150);
  }
  check(await page.evaluate(() => EK.S.game.phase === 'turn' && EK.S.game.cur === 0), `${crowded ? 'crowded' : 'normal'}: reached your turn`);
  if (crowded) {
    await page.evaluate(() => {
      const g = EK.S.game, h = g.hands[0];
      const take = (pred, k) => { for (let i = g.deck.length - 1; i >= 0 && k > 0; i--) if (pred(g.deck[i].t)) { h.push(...g.deck.splice(i, 1)); k--; } };
      const cats = ['TACO', 'MELON', 'POTATO', 'BEARD', 'RAINBOW', 'FERAL'];
      take((t) => cats.includes(t), Math.max(0, 9 - h.filter((c) => cats.includes(c.t)).length));
      take((t) => t !== 'EK' && t !== 'IK', Math.max(0, 14 - h.length));
      for (let k = 0; k < 8; k++) { const i = g.deck.findIndex((c) => c.t !== 'EK' && c.t !== 'IK'); g.discard.push(...g.deck.splice(i, 1)); }
    });
    await page.evaluate(() => dispatchEvent(new Event('resize'))); await wait(450);
  }
}

// every measure the checks need, from the live page
const measure = () => {
  const vw = innerWidth, vh = innerHeight, de = document.documentElement;
  const px = (el) => parseFloat(getComputedStyle(el).fontSize);
  const onScreen = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.left >= -0.5 && r.top >= -0.5 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5; };
  const cards = [...document.querySelectorAll('#hand .card')];
  const hand = cards.map((b, i) => {
    const svg = b.querySelector('svg'), tx = svg && [...svg.querySelectorAll('text')].pop(); // the name is the card's last text (icons have "2×", "?")
    if (!tx) return null;
    const unit = b.offsetWidth / svg.viewBox.baseVal.width;
    const fs = parseFloat(tx.getAttribute('font-size')) * unit;
    const r = tx.getBoundingClientRect(); // sample along the name's long side
    const vert = r.height > r.width;
    let hit = 0; const N = 9;
    for (let k = 0; k < N; k++) {
      const f = (k + 0.5) / N;
      const x = vert ? r.left + r.width / 2 : r.left + r.width * f, y = vert ? r.top + r.height * f : r.top + r.height / 2;
      const e = document.elementFromPoint(x, y); if (e && e.closest('.card') === b) hit++;
    }
    return { name: b.getAttribute('aria-label'), fs: +fs.toFixed(1), shown: hit / N, w: b.getBoundingClientRect().width };
  }).filter(Boolean);
  const handEl = document.querySelector('#hand');
  const scrolls = handEl && handEl.classList.contains('scrolls');
  const opps = [...document.querySelectorAll('#p-opps .opp')].map((o) => {
    const nm = o.querySelector('.nm'), cnt = o.querySelector('.cnt');
    const txt = nm.textContent.trim();
    // letters of the name that show before the box clips it (each letter measured; 99 = the whole name)
    // (WebKit reports clipped letters at the "…", so measure the text itself on a canvas)
    const tn = [...nm.childNodes].find((c) => c.nodeType === 3 && c.textContent.trim());
    const cs = getComputedStyle(nm), ctx = (window.__fitCtx ||= document.createElement('canvas').getContext('2d'));
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const av = nm.querySelector('.av'), avW = av && getComputedStyle(av).position !== 'absolute' ? av.getBoundingClientRect().width + parseFloat(getComputedStyle(av).marginLeft) + parseFloat(getComputedStyle(av).marginRight) : 0;
    const tags = [...nm.children].filter((c) => c !== av && getComputedStyle(c).display !== 'none').reduce((a, c) => a + c.getBoundingClientRect().width + 3, 0); // level letter etc.
    const room = nm.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - avW - tags;
    const name = tn ? tn.textContent.trim() : '';
    let fit = 99;
    if (ctx.measureText(name).width > room + 0.5) { fit = 0; while (fit < name.length && ctx.measureText(name.slice(0, fit + 1) + '…').width <= room) fit++; }
    return { nm: txt, nmPx: px(nm), fit, cntPx: cnt ? px(cnt) : 99, on: onScreen(o) };
  });
  const lbls = [...document.querySelectorAll('#p-felt .lbl')].map((l) => ({ t: l.textContent.trim(), px: px(l), on: onScreen(l) }));
  const dialTxt = [...document.querySelectorAll('#p-felt .dial .ring text, #p-felt .dial .pct, #p-felt .dial b')].map((e) => e.tagName === 'text' ? parseFloat(e.getAttribute('font-size')) * (e.ownerSVGElement.getBoundingClientRect().width / e.ownerSVGElement.viewBox.baseVal.width) : px(e));
  const cap = document.querySelector('#p-felt .dial .cap');
  const btns = [...document.querySelectorAll('#p-acts .btn, #p-status .btn')].filter((b) => b.offsetParent).map((b) => ({ t: b.textContent.trim() || b.getAttribute('aria-label'), h: b.getBoundingClientRect().height, on: onScreen(b) }));
  const piles = [...document.querySelectorAll('#p-felt .pile .stack, #p-felt .dial')].map(onScreen);
  return { vw, vh, sw: de.scrollWidth, sh: de.scrollHeight, hand, scrolls, handOn: handEl ? onScreen(handEl) || scrolls : false, opps, lbls, dial: dialTxt, capPx: cap ? px(cap) : 99, btns, piles };
};
const sheetMeasure = () => {
  const s = document.querySelector('#sheet .sheet') || document.querySelector('#sheet');
  if (!s) return null;
  document.getAnimations().forEach((a) => { try { a.finish(); } catch { /* infinite */ } }); // measure where the sheet comes to rest
  const r = s.getBoundingClientRect();
  const cards = [...s.querySelectorAll('.cards-pick button')].map((b) => {
    const svg = b.querySelector('svg'), tx = [...svg.querySelectorAll('text')].pop();
    const unit = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    const br = b.getBoundingClientRect();
    return { fs: tx ? parseFloat(tx.getAttribute('font-size')) * unit : 0, w: br.width, h: br.height };
  });
  const inner = s.scrollHeight > s.clientHeight + 1; // scrolls inside itself: fine
  return { top: r.top, bottom: r.bottom, vh: innerHeight, vw: innerWidth, sw: document.documentElement.scrollWidth, inner, cards, h3: (s.querySelector('h3') || {}).textContent || '' };
};

function judge(label, st, m) {
  const tag = `${label} ${st}`;
  check(m.sw <= m.vw && m.sh <= m.vh + 1, `${tag}: no page scroll (${m.sw}x${m.sh} in ${m.vw}x${m.vh})`);
  const minFs = Math.min(...m.hand.map((c) => c.fs)), minShown = Math.min(...m.hand.slice(0, -1).map((c) => c.shown));
  check(m.hand.length > 0 && minFs >= 10, `${tag}: ${m.hand.length} held card names >= 10 px (min ${minFs})`);
  const bad = m.hand.slice(0, -1).filter((c) => c.shown < 0.8).map((c) => `${c.name} ${Math.round(c.shown * 100)}%`);
  check(m.hand.length < 2 || minShown >= 0.8, `${tag}: every held card's name shows past the next card (min ${Math.round(minShown * 100)}%${bad.length ? '; ' + bad.slice(0, 4).join(', ') : ''})`);
  check(m.handOn, `${tag}: hand on screen`);
  check(m.opps.every((o) => o.on), `${tag}: all ${m.opps.length} seats on screen`);
  const nmMin = Math.min(...m.opps.map((o) => o.nmPx)), fitMin = Math.min(...m.opps.map((o) => o.fit));
  check(nmMin >= 10 && fitMin >= 6, `${tag}: seat names >= 10 px (${nmMin}) and >= 6 letters show (${fitMin === 99 ? 'whole' : fitMin})`);
  const cntMin = Math.min(...m.opps.map((o) => o.cntPx));
  check(cntMin >= 12, `${tag}: seat card counts >= 12 px (${cntMin})`);
  const lblMin = Math.min(...m.lbls.map((l) => l.px));
  check(lblMin >= 12 && m.lbls.every((l) => l.on), `${tag}: pile counts >= 12 px and on screen (${m.lbls.map((l) => `${l.t} ${l.px}`).join(', ')})`);
  if (m.dial.length) check(Math.min(...m.dial) >= 12 && m.capPx >= 12, `${tag}: dial % >= 12 px (${m.dial.map((d) => d.toFixed(1)).join('/')}), caption ${m.capPx}`);
  check(m.piles.every(Boolean), `${tag}: piles and dial on screen`);
  const bMin = Math.min(...m.btns.map((b) => b.h));
  check(bMin >= 36 && m.btns.every((b) => b.on), `${tag}: buttons >= 36 px tall and on screen (${m.btns.map((b) => `${b.t} ${Math.round(b.h)}`).join(', ')})`);
}
function judgeSheet(tag, s) {
  check(!!s, `${tag}: sheet open`);
  if (!s) return;
  check(s.sw <= s.vw && s.top >= -0.5 && s.bottom <= s.vh + 0.5, `${tag}: sheet fits the screen (${Math.round(s.top)}..${Math.round(s.bottom)} of ${s.vh}${s.inner ? ', scrolls inside' : ''})`);
  const fs = Math.min(...s.cards.map((c) => c.fs)), h = Math.min(...s.cards.map((c) => c.h));
  check(s.cards.length > 0 && fs >= 10 && h >= 36, `${tag}: ${s.cards.length} sheet card names >= 10 px (${fs.toFixed(1)}), cards >= 36 px tall (${Math.round(h)})`);
}

async function run(size) {
  const [label, engine, w, h, mobile] = size;
  const browser = await pw[engine].launch();
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: mobile && engine !== 'chromium' ? true : undefined, hasTouch: mobile });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Fetch API cannot load .*\?nosw due to access control/.test(m.text())) errors.push(m.text()); });
  const shot = async (n) => { if (shots) await page.screenshot({ path: join(shots, `${label}-${n}.png`) }); };
  try {
    await setup(page, false);
    judge(label, 'normal', await page.evaluate(measure)); await shot('normal');
    await setup(page, true);
    judge(label, 'crowded', await page.evaluate(measure)); await shot('crowded');
    // See the Future result on the crowded table
    await page.evaluate(() => { EK.S.sheet = { type: 'saw', cards: ['EK', 'TACO', 'DEF'] }; dispatchEvent(new Event('resize')); });
    await wait(900); // past the sheet's slide-in
    judgeSheet(`${label} future`, await page.evaluate(sheetMeasure)); await shot('future');
    await page.evaluate(() => { EK.S.sheet = null; document.querySelector('#sheet [data-close]')?.click(); });
    await wait(400);
    // Favor asked of you with the 14-card hand
    await page.evaluate(() => { const g = EK.S.game; g.phase = 'favor'; g.pending = { by: 1, target: 0 }; dispatchEvent(new Event('resize')); });
    await wait(900);
    judgeSheet(`${label} favor`, await page.evaluate(sheetMeasure)); await shot('favor');
  } catch (e) { check(false, `${label}: ${e.message.split('\n')[0]}`); }
  check(!errors.length, `${label}: no console errors${errors.length ? ' — ' + errors.slice(0, 3).join(' | ') : ''}`);
  await browser.close();
}

for (const s of SIZES) await run(s);
console.log(failed ? `${failed} FAILED` : 'ALL PASS');
process.exit(failed ? 1 : 0);
