// UI for Exploding Kittens Lab. One state object, render functions writing
// template strings, data-* attributes + event delegation.
import { CARD, EDITIONS, boxFor } from './cards.js';
import { newGame, apply, view, waitingOn, comboKind } from './engine.js';
import { decide, assess, placeWeights, habitOpts, makeRng } from './ai.js?v=13';
import { beliefFromLog } from './odds.js';
import { cardSVG, backSVG } from './art.js?v=13';
import { $, esc, pctColor, fmtPct, toast, spotLabel, help, sheet, closeSheet, dialHTML, futureHTML, settingsTap } from './ui.js';
import { renderTable, tableClick, tableInput, tableEvents } from './table.js';
import './fx.js?v=8';
import './tablekit.js?v=8';
import { cuesFor, runCues, tableCues, defineSounds, tensionOn, DANGER } from './sfx.js?v=13';
import { renderLearn, learnClick, learnInput } from './learn.js';
import { game as NETGAME, mergeView } from './netgame.js';
import { createOnline, findPlayers } from './online.js?v=b68202f2';
import { seenAfterReload, handGeom, nameMode, crowded, keepSel } from './guards.js?v=16';
import * as EKP from './ekprofile.js?v=11';
import * as EKC from './ekcoach.js?v=13';
import { faceSVG, momentSVG } from './faces.js?v=10';
import { replaySteps, replayHTML } from './replay.js?v=10';

export const VERSION = 'v1.1';
const LS = 'ek:v1';
const LAPTOP = matchMedia('(min-width: 900px)');
const BOT_NAMES = ['Ada', 'Bo', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy'];

// ------------------------------------------------------------------ state
const S = {
  tab: 'play',
  cards: false, // the first screen is up (a picture card per deck): the table and the computers wait
  settings: { fast: false, stack: true, five: true, twoBoth: false, streak: false, study: false, odds: true, speed: 'normal' },
  setup: { edition: 'original', players: 4, seats: null },
  game: null, seats: null, viewer: 0, shown: -1, sel: [], hint: null, review: [], seenLog: 0,
  gen: 0, sheet: null, newIds: new Set(),
  net: null, localBak: null, // online room snapshot; the local game waits in localBak
  // My stats, Undo and replay (local games only): mode null | 'daily' | 'tutorial',
  // helped = Hint/Undo/Study used, recorded = result already in My stats, gid = this game in the game log,
  // undo = the game before each of your moves, moves = every move (replay),
  // mine = moves the person made (leaving after the first counts as a loss)
  mode: null, helped: false, recorded: false, undo: [], moves: [], mine: 0, gid: null,
  react: {}, // seat -> { mood, until }: a computer's face for a moment
};
const UNDO_MAX = 30;

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(LS) || 'null');
    if (!d) return;
    Object.assign(S.settings, d.settings || {});
    if (d.setup && typeof d.setup === 'object') {
      const su = d.setup;
      S.setup = {
        edition: EDITIONS[su.edition] ? su.edition : 'original',
        players: Number.isInteger(su.players) ? su.players : 4,
        seats: Array.isArray(su.seats) ? su.seats.filter((x) => x && typeof x === 'object' && typeof x.name === 'string') : null,
        myName: typeof su.myName === 'string' ? su.myName.slice(0, 12) : '',
      };
    }
    if (d.game && d.game.log && d.game.hands && Array.isArray(d.seats)) {
      S.game = d.game; S.seats = d.seats; S.review = d.review || []; S.seenLog = seenAfterReload(d.game.log);
      const m = d.meta || { recorded: true }; // a save from before My stats: that game never counts
      S.mode = ['daily', 'tutorial'].includes(m.mode) ? m.mode : null;
      S.helped = !!m.helped; S.recorded = !!m.recorded; S.mine = +m.mine || 0; S.gid = m.gid || null;
      S.moves = Array.isArray(m.moves) ? m.moves : [];
      S.undo = Array.isArray(d.undo) ? d.undo.filter((u) => u && u.game && u.game.log).slice(-UNDO_MAX) : [];
    }
    if (d.tab) S.tab = d.tab;
  } catch { /* storage blocked: start fresh */ }
}
function save() {
  try {
    const loc = S.net ? S.localBak || {} : S;
    const meta = S.net ? (S.localBak || {}).meta || null : { mode: S.mode, helped: S.helped, recorded: S.recorded, mine: S.mine, moves: S.moves, gid: S.gid };
    const undo = (S.net ? (S.localBak || {}).undo || [] : S.undo).slice(-3); // whole games: keep the save small
    localStorage.setItem(LS, JSON.stringify({ settings: S.settings, setup: S.setup, game: loc.game || null, seats: loc.seats || null, review: loc.review || [], tab: S.tab, meta, undo }));
  } catch { /* private mode: play still works, just not saved */ }
}
export const settings = () => S.settings;

function defaultSeats(n, old) {
  old = Array.isArray(old) ? old : [];
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(old[i] || (i === 0 ? { type: 'me', name: 'You' } : { type: 'bot', level: 'medium', name: BOT_NAMES[i - 1] }));
  }
  return out;
}
if (!S.setup.seats) S.setup.seats = defaultSeats(4);

// ------------------------------------------------------------------ helpers
const name = (s) => (S.seats && S.seats[s] ? S.seats[s].name : 'Player ' + (s + 1));
const cname = (t) => (CARD[t] ? CARD[t].name : t);
// How each seat hides a defused kitten: computers by their known habit, people anywhere.
function placeOpts() {
  const seats = S.seats || [];
  return {
    key: seats.map((x) => (x.type === 'bot' ? x.level[0] : 'p')).join(''),
    place: (seat, N, left) => (seats[seat] && seats[seat].type === 'bot' ? placeWeights(seats[seat].level, N, left) : null),
  };
}
const isHuman = (s) => S.seats && S.seats[s] && S.seats[s].type !== 'bot';
const humans = () => (S.seats || []).map((x, i) => (x.type !== 'bot' ? i : -1)).filter((i) => i >= 0);

// ------------------------------------------------------------------ log text
function describe(e, me) {
  const n = (s) => (s === me ? 'You' : esc(name(s)));
  switch (e.t) {
    case 'setup': return `New game: <b>${e.deck}</b> cards in the pile, <b>${e.ek + e.ik}</b> kitten${e.ek + e.ik > 1 ? 's' : ''}. ${n(e.first)} go${e.first === me ? '' : 'es'} first.`;
    case 'play': {
      const who = n(e.seat);
      if (e.kind === 'pair') return `<b>${who}</b> play${e.seat === me ? '' : 's'} a pair to steal from ${n(e.target)}.`;
      if (e.kind === 'triple') return `<b>${who}</b> play${e.seat === me ? '' : 's'} three of a kind, asking ${n(e.target)} for <b>${cname(e.name)}</b>.`;
      if (e.kind === 'five') return `<b>${who}</b> play${e.seat === me ? '' : 's'} five different cards.`;
      const tgt = e.target != null ? ` on ${n(e.target)}` : '';
      return `<b>${who}</b> play${e.seat === me ? '' : 's'} <b>${cname(e.cards[0])}</b>${tgt}.`;
    }
    case 'nope': return `<b>${n(e.seat)}</b>: ${e.nopes % 2 ? 'Nope!' : 'Nope that Nope (Yup)!'}`;
    case 'resolve': return e.ok ? '' : 'Cancelled.';
    case 'draw':
      if (e.res === 'E') return `<b>${n(e.seat)}</b> drew an <b>Exploding Kitten</b>!`;
      if (e.res === 'I') return `<b>${n(e.seat)}</b> drew the <b>Imploding Kitten</b> (face down).`;
      if (e.res === 'U') return `<b>${n(e.seat)}</b> drew the face-up <b>Imploding Kitten</b>!`;
      return `${n(e.seat)} drew a card${e.from === 'bottom' ? ' from the bottom' : ''}.`;
    case 'got': return `You got <b>${cname(e.card)}</b>.`;
    case 'defuse': return `<b>${n(e.seat)}</b> defused it.`;
    case 'insert': return e.kind === 'U' ? `${n(e.seat)} put the Imploding Kitten back face up, ${e.pos} card${e.pos === 1 ? '' : 's'} down.` : `${n(e.seat)} hid the kitten in the pile.`;
    case 'insertAt': return `You hid it: ${spotLabel(e.pos, 1e9).toLowerCase()}.`;
    case 'explode': return `💥 <b>${n(e.seat)}</b> exploded!`;
    case 'shuffle': return `${n(e.seat)} shuffled the pile.`;
    case 'saw': return `You see: ${e.cards.map((t) => '<b>' + cname(t.replace('+', '')) + '</b>').join(', ')}.`;
    case 'altered': return `You set the top: ${e.cards.map((t) => cname(t.replace('+', ''))).join(', ')}.`;
    case 'altdone': return e.seat === me ? '' : `${n(e.seat)} rearranged the top cards.`;
    case 'attack': return `<b>${n(e.to)}</b> must take <b>${e.turns}</b> turns.`;
    case 'reverse': return 'Play order reversed.';
    case 'gave': return `${n(e.from)} gave ${n(e.to)} a card.`;
    case 'stole': return e.mk ? `${n(e.to)} stole the marked <b>${cname(e.mk)}</b> from ${n(e.from)}.` : `${n(e.to)} stole a card from ${n(e.from)}.`;
    case 'moved': return e.toSeat === me ? `You got <b>${cname(e.card)}</b>.` : `You lost <b>${cname(e.card)}</b>.`;
    case 'named': return e.ok ? `${n(e.from)} handed over <b>${cname(e.name)}</b>.` : `${n(e.from)} had no ${cname(e.name)}.`;
    case 'picked': return `${n(e.seat)} took <b>${cname(e.card)}</b> from the discard pile.`;
    case 'empty': return `${n(e.seat)} had no cards.`;
    case 'win': return `🏆 <b>${n(e.seat)}</b> win${e.seat === me ? '' : 's'}!`;
    // Streaking pack
    case 'kept': return 'You drew an <b>Exploding Kitten</b> and kept it: your Streaking Kitten holds it. Nobody else knows.';
    case 'handboom': return `💥 A kitten went off in ${e.seat === me ? 'your' : '<b>' + esc(name(e.seat)) + '</b>’s'} hand!`;
    case 'flip': return `${n(e.seat)} turned over <b>${cname(e.card)}</b>.`;
    case 'lost': return `${e.seat === me ? 'You lose' : n(e.seat) + ' loses'} <b>${cname(e.card)}</b>.`;
    case 'sees': return e.seat === me ? 'You can see your cards again.' : `${n(e.seat)} can see again.`;
    case 'curse': return `<b>${n(e.seat)}</b> ${e.seat === me ? 'are' : 'is'} cursed: playing blind until a safe draw.`;
    case 'mark': return `${e.seat === me ? 'Your' : esc(name(e.seat)) + '’s'} <b>${cname(e.card)}</b> is marked: face out for all to see.`;
    case 'catomic': return `<b>${e.kittens}</b> kitten${e.kittens === 1 ? '' : 's'} now on top of the pile!`;
    case 'swap': return `${n(e.seat)} swapped the top and bottom cards.`;
    case 'trash': return `${n(e.seat)} put a card in the pile.`;
    case 'trashed': return `You put in <b>${cname(e.card)}</b>.`;
    case 'garbage': return `The pile was shuffled with ${e.size} new card${e.size === 1 ? '' : 's'}.`;
    default: return '';
  }
}

// ------------------------------------------------------------------ tabs
// Each tab switch is a history step, so the phone's Back returns to the last
// tab instead of leaving the site.
// The address: the first screen has none, #play goes straight in (a reload in
// the middle of a game keeps it). cards = Play opens on its first screen
// (never over an online room).
const urlOf = (t, cards) => (t === 'play' && !cards ? '#play' : location.pathname + location.search);
function setTab(t, how = 'push', cards = false) {
  const was = S.cards;
  S.cards = t === 'play' && !!cards && !S.net;
  try {
    const st = S.cards ? { tab: t, cards: 1 } : { tab: t };
    if (how === 'push' && (t !== S.tab || S.cards !== was)) history.pushState(st, '', urlOf(t, S.cards));
    else if (how === 'replace') history.replaceState(st, '', urlOf(t, S.cards));
  } catch { /* history not available */ }
  if (S.cards) { S.screen = null; S.sheet = null; clearTimeout(timer); }
  S.tab = t;
  closeSheet();
  document.querySelectorAll('nav.tabs button').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === t ? 'page' : 'false'));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v.id === 'v-' + t));
  render();
  save();
  if (window.COACH) { if (t === 'play') offerTutorial(); else window.COACH.closeOffer(); }
}

const histState = () => { try { return history.state || {}; } catch { return {}; } };
const pushHist = (st) => { try { history.pushState(st, '', urlOf(st.tab, st.cards)); } catch { /* history not available */ } };
// Menu (setup) during a game is its own Back step, and the computers wait
// while it's open so typing there isn't interrupted.
function openMenu() {
  S.screen = 'setup'; S.sheet = null; closeSheet(); clearTimeout(timer);
  if (S.game && histState().screen !== 'setup') pushHist({ tab: 'play', screen: 'setup' });
  render();
}
function resumeGame() { S.cards = false; S.screen = null; render(); step(); }
function onPop(e) {
  const st = (e && e.state) || { tab: 'play', cards: !location.hash };
  // Back closes the rules sheet or My stats first
  if (window.COACH && window.COACH.rulesOpen()) { window.COACH.closeRules(); return; }
  if (P() && P().isOpen()) { P().closePanel(); return; }
  if (!S.net && S.tab === 'play' && st.tab === 'play') {
    if (st.cards) { if (!S.cards) setTab('play', 'none', true); return; }
    if (S.cards) { S.cards = false; if (S.game && st.screen !== 'setup') { resumeGame(); return; } }
    if (S.sheet === 'info' && st.sheet !== 'info') { S.sheet = null; closeSheet(); render(); return; }
    if (st.screen === 'setup' && S.game) { S.screen = 'setup'; clearTimeout(timer); closeSheet(); render(); return; }
    if (st.screen !== 'setup' && S.screen === 'setup' && S.game) { resumeGame(); return; }
  }
  if (S.sheet === 'info') { S.sheet = null; closeSheet(); }
  if (st.tab) { setTab(st.tab, 'none', st.cards); if (S.tab === 'play' && !S.cards) step(); }
}

// Timing probe for tests: window.EK.perf collects ms per step when switched on.
const perf = { on: false, t: {} };
function timed(k, f) {
  if (!perf.on) return f();
  const t0 = performance.now();
  try { return f(); } finally { const d = performance.now() - t0; const o = (perf.t[k] = perf.t[k] || { n: 0, sum: 0, max: 0 }); o.n++; o.sum += d; o.max = Math.max(o.max, d); }
}
// Game moves only redraw the Play tab; redrawing Table or Learn would reset
// what the person is reading or typing there.
function renderIfPlay() { if (S.tab === 'play' && (S.net || S.screen !== 'setup')) render(); }
function render() {
  if (S.tab === 'play') timed('render', renderPlay);
  else if (S.tab === 'table') $('#v-table').innerHTML = renderTable();
  else if (S.tab === 'learn') $('#v-learn').innerHTML = renderLearn();
  else if (S.tab === 'settings') renderSettings();
}

// ------------------------------------------------------------------ the first screen: a picture card per deck
// (js/start.js, the look shared with other games; pictures js/start-art.js)
const DECKS = [
  { id: 'original', name: EDITIONS.original.label, sub: '56 cards, 2–5 players' },
  { id: 'imploding', name: EDITIONS.imploding.label, sub: 'Adds 20 cards' },
  { id: 'streak', name: 'Streaking pack', sub: 'Adds 15 cards' },
  { id: 'party', name: EDITIONS.party.label, sub: '2–10 players' },
];
const deckOf = (cfg) => (cfg.edition === 'original' && cfg.streak ? 'streak' : cfg.edition);
// a card is a starting point: its own deck or pack, the other pack off (the setup has the switch to add it).
// The Party Pack can't take the Streaking pack, so there the switch stays as it was.
function pickDeck(k) {
  S.setup.edition = k === 'streak' ? 'original' : k;
  if (k !== 'party') S.settings.streak = k === 'streak';
  save(); openSetup();
}
// from the cards to the setup; the game you left stays on the table behind it (Back to game), as with Menu
function openSetup() {
  S.cards = false; S.screen = 'setup';
  pushHist({ tab: 'play', screen: 'setup', via: 'cards' });
  render(); $('#v-play .scroll').scrollTop = 0;
}
const leftTurn = (g) => (g.phase === 'over' ? 'Game over' : waitingOn(g).some((s) => isHuman(s)) ? 'Your turn' : g.alive.filter(Boolean).length + ' still in');
function renderCards() {
  const g = S.game;
  if (!$('#start')) $('#v-play').innerHTML = '<div class="cardtable tbl-surface tbl-wood-dark"><div class="st" id="start"></div></div>';
  window.START.show($('#start'), {
    cards: DECKS.map((d) => ({ ...d, art: window.EkStartArt(d.id), now: g && deckOf(g.cfg) === d.id ? (g.phase === 'over' ? 'Game over' : 'Playing') : '' })),
    cont: g ? [S.mode === 'tutorial' ? 'Guided first game' : S.mode === 'daily' ? 'Daily game' : DECKS.find((d) => d.id === deckOf(g.cfg)).name, S.seats.length + ' players', leftTurn(g)].join(' · ') : '',
    links: [['online', 'Play online'], ...(P() ? [['daily', dailyDone() ? 'Daily ✓' : 'Daily game'], ['stats', 'My stats']] : [])],
    pick: pickDeck,
    rules: window.COACH ? (k) => openRules(k === 'original' ? undefined : 'options') : undefined,
    go: () => { pushHist({ tab: 'play' }); resumeGame(); },
    link: (k) => {
      if (k === 'daily') openDaily();
      else if (k === 'stats') P().openPanel();
      else { openSetup(); const j = $('#joinpanel'); if (j) j.scrollIntoView({ block: 'end' }); }
    },
  });
}
function openDaily() { if (dailyDone()) P().openPanel({ tab: 'daily' }); else startGame('daily'); }

// ------------------------------------------------------------------ setup screen
function renderSetup() {
  const su = S.setup;
  const ed = EDITIONS[su.edition];
  su.players = Math.max(ed.min, Math.min(ed.max, su.players));
  su.seats = defaultSeats(su.players, su.seats);
  const seatRow = (x, i) => `<div class="seat">
      <span class="n">${i + 1}</span>
      <input value="${esc(x.name)}" maxlength="12" data-seatname="${i}" aria-label="Name for seat ${i + 1}">
      <select data-seattype="${i}" aria-label="Who plays seat ${i + 1}">
        <option value="me" ${x.type === 'me' ? 'selected' : ''}>Human</option>
        <option value="bot:easy" ${x.type === 'bot' && x.level === 'easy' ? 'selected' : ''}>Computer · Easy</option>
        <option value="bot:medium" ${x.type === 'bot' && x.level === 'medium' ? 'selected' : ''}>Computer · Medium</option>
        <option value="bot:hard" ${x.type === 'bot' && x.level === 'hard' ? 'selected' : ''}>Computer · Hard</option>
        <option value="online" ${x.type === 'online' ? 'selected' : ''}>Online friend</option>
      </select></div>`;
  const anyOnline = su.seats.some((x) => x.type === 'online');
  const deckInfo = (() => {
    try {
      const g = newGame({ ...S.settings, edition: su.edition, players: su.players }, 1);
      const e = g.log[0];
      return `${e.deck} cards in the pile · ${e.ek + e.ik} kitten${e.ek + e.ik > 1 ? 's' : ''} · hands of 8${e.streak ? ' · Streaking pack' : ''}`;
    } catch (err) { return esc(err.message); }
  })();
  $('#v-play').innerHTML = `<div class="scroll" style="flex:1"><div class="setup">
    <div class="hero">${window.START.back('All decks')}<div class="art">${cardSVG('EK')}</div>
      <div><h2>Play</h2><p>Last player not exploded wins. Odds shown as you play.</p></div></div>
    ${P() ? `<div class="more-row"><button class="btn small pf-open" data-stats>${P().avatarSVG(P().avatar, 22)}My stats</button><button class="btn small" data-daily>${dailyDone() ? 'Daily ✓' : 'Daily game'}</button>${window.COACH ? '<button class="btn small" data-rules>Rules</button>' : ''}</div>` : ''}
    <div class="panel"><h2>Deck</h2>
      <div class="seg" role="group">${Object.entries(EDITIONS).map(([k, v]) => `<button data-edition="${k}" aria-pressed="${su.edition === k}">${v.label}</button>`).join('')}</div>
      <p class="muted" style="font-size:13px;margin:8px 0 0">${deckInfo} ${help('Original: 56 cards, 2–5 players. Imploding adds 20 cards and a 6th player. Party Pack: 2–10 players, uses paw-print cards for 2–3 players, the rest for 4–7, all of them for 8–10.')}</p>
      <div class="addon${ed.streak ? '' : ' off'}"><span class="grow">Streaking pack ${help('Adds 15 cards from the Streaking Kittens expansion (not with the Party Pack).')}</span><label class="switch"><input type="checkbox" data-set="streak" ${S.settings.streak && ed.streak ? 'checked' : ''} ${ed.streak ? '' : 'disabled'} aria-label="Streaking pack"><span></span></label></div>
    </div>
    <div class="panel"><div class="row" style="margin-bottom:10px"><h2 class="grow" style="margin:0">Players</h2>
      <div class="stepper"><button data-players="-1" aria-label="Fewer players">−</button><b>${su.players}</b><button data-players="1" aria-label="More players">+</button></div></div>
      <div class="seats">${su.seats.map(seatRow).join('')}</div>
      <p class="muted" style="font-size:12.5px;margin:8px 0 0">More than one human: pass the phone. Online friend: they play on their own phone. Rule switches are in Settings.</p>
    </div>
    <div class="panel" id="joinpanel"><h2>Join a friend's game ${help('Your friend sets a seat to Online friend and taps Create online room. Type the 2-digit code they see, or tap Find players.')}</h2>
      <div class="seats">
        <div class="seat" style="grid-template-columns:1fr"><input id="joinname" value="${esc(su.myName || '')}" maxlength="12" placeholder="Your name" aria-label="Your name" data-myname></div>
        <div class="seat" style="grid-template-columns:1fr auto"><input id="joincode" maxlength="5" placeholder="Room code" autocapitalize="characters" autocomplete="off" spellcheck="false" aria-label="Room code" style="text-transform:uppercase;letter-spacing:2px"><button class="btn small" data-join>Join</button></div>
      </div>
    </div>
  </div></div>
  ${P() && su.seats.filter((x) => x.type === 'me').length === 1 ? `<div class="chalbar">${P().challengeHTML()}</div>` : ''}
  <div class="dealbar">${S.game && S.game.phase !== 'over' ? '<button class="btn" data-resume>Back to game</button>' : ''}${anyOnline ? '<button class="btn primary" data-create style="min-height:52px;font-size:17px">Create online room</button>' : '<button class="btn primary" data-start style="min-height:52px;font-size:17px">Deal</button>'}</div>`;
}

// ------------------------------------------------------------------ online
let net = null;
function getNet() {
  if (!net) {
    net = createOnline({ game: NETGAME, gameId: 'exploding-kittens', botDelayMs: 900 });
    net.on('change', onNet);
    net.on('error', (m) => toast(m));
  }
  return net;
}
// "Find players" (shared online.js): lists waiting rooms; a tap types the code and presses Join.
// "Make a room and wait" opens a room with seat 2 as the online friend if no seat is one yet.
findPlayers({
  online: getNet, code: '#joincode', join: '[data-join]', after: '[data-join]',
  onCreate: () => {
    const su = S.setup;
    if (!su.seats.some((x) => x.type === 'online') && su.seats[1]) { su.seats[1] = { type: 'online', name: 'Friend' }; save(); render(); }
    createRoom();
  },
});
const myName = () => {
  const su = S.setup;
  const seatName = (su.seats.find((x) => x.type === 'me') || {}).name;
  return (su.myName || (seatName && seatName !== 'You' ? seatName : '') || 'Player').slice(0, 12);
};
// the local game's My stats / Undo / replay notes, parked while an online room is open
const localMeta = () => ({ mode: S.mode, helped: S.helped, recorded: S.recorded, mine: S.mine, moves: S.moves, gid: S.gid });
function restoreMeta(m, undo) {
  m = m || {};
  S.mode = m.mode || null; S.helped = !!m.helped; S.recorded = !!m.recorded; S.mine = m.mine || 0; S.moves = m.moves || []; S.gid = m.gid || null;
  S.undo = undo || [];
}
function leaveNet() {
  if (S.localBak) { S.game = S.localBak.game; S.seats = S.localBak.seats; S.review = S.localBak.review || []; restoreMeta(S.localBak.meta, S.localBak.undo); }
  else { S.game = null; S.seats = null; S.review = []; restoreMeta(null, []); }
  S.localBak = null; S.net = null; S.sheet = null; S.screen = 'setup';
  S.seenLog = S.game ? S.game.log.length : 0;
  closeSheet();
}
function onNet(snap) {
  if (!snap || ['none', 'closed', 'left'].includes(snap.status)) {
    if (S.net) {
      if (P()) P()[snap && snap.status === 'closed' ? 'cancel' : 'abandon']('online');
      if (snap && snap.status === 'closed') toast('The host closed the room.');
      leaveNet(); render();
    }
    return;
  }
  if (!S.net) { S.localBak = { game: S.game, seats: S.seats, review: S.review, meta: localMeta(), undo: S.undo }; S.game = null; S.review = []; restoreMeta(null, []); S.gen++; clearTimeout(timer);
    if (S.cards) { S.cards = false; try { history.replaceState({ tab: S.tab }, '', urlOf(S.tab)); } catch { /* no history */ } } }
  S.net = snap;
  S.screen = null;
  let cues = null;
  if (snap.pub && snap.mySeat >= 0 && snap.mine) {
    const prev = S.game;
    const g = mergeView(snap.pub, snap.mine, snap.mySeat);
    const levels = (snap.options && snap.options.levels) || [];
    S.seats = snap.seats.map((x, i) => ({
      type: i === snap.mySeat ? 'me' : x.kind === 'computer' ? 'bot' : 'remote',
      name: x.name || 'Player ' + (i + 1), level: levels[i] || 'medium', online: x.online,
    }));
    if (prev) {
      // everyone hears every move: sounds come from what changed in the room
      const fresh = g.log.slice(prev.log.length), cur = prev.cur, me = snap.mySeat;
      cues = () => playCues(fresh, cur, (s) => s === me);
      const oldIds = new Set((prev.hands[snap.mySeat] || []).map((c) => c.id));
      S.newIds = new Set((g.hands[snap.mySeat] || []).filter((c) => !oldIds.has(c.id)).map((c) => c.id));
      if (g.turnNo !== prev.turnNo || g.phase !== prev.phase) S.hint = null;
    } else {
      S.seenLog = snap.status === 'playing' && g.turnNo > 1 ? g.log.length : 0;
      // the game just started (not a reload mid-game): shuffle, deal, maybe your turn
      if (snap.status === 'playing' && !g.log.some((e) => e.t === 'draw' || e.t === 'play')) { const me = snap.mySeat, log = g.log; cues = () => playCues(log, undefined, (s) => s === me); }
    }
    S.game = g; S.viewer = snap.mySeat;
    logSync(); recordOnline(g, snap.mySeat);
  } else S.game = null;
  if (S.tab === 'play') render();
  if (cues) cues();
}

function renderLobby() {
  const n = S.net;
  const root = $('#v-play');
  if (n.status === 'joining' || !n.seats) { root.innerHTML = '<div class="cover"><h2>Joining…</h2><p class="muted">Waiting for the host to seat you.</p><button class="btn" data-leave>Cancel</button></div>'; return; }
  const seatRow = (x, i) => `<div class="seat" style="grid-template-columns:26px 1fr auto;min-height:46px">
      <span class="n">${i + 1}</span>
      <span>${x.kind === 'empty' ? '<span class="muted">Waiting for a friend…</span>' : esc(x.name)}${i === n.mySeat ? ' <span class="muted">(you)</span>' : ''}${x.isHost ? ' <span class="muted">· host</span>' : ''}${x.kind === 'computer' ? ' <span class="muted">· computer</span>' : ''}</span>
      ${n.isHost && i !== n.mySeat && x.kind !== 'human' ? `<button class="btn small" data-seatkind="${i}">${x.kind === 'empty' ? 'Use computer' : 'Open seat'}</button>` : ''}</div>`;
  root.innerHTML = `<div class="scroll" style="flex:1"><div class="setup">
    <div class="panel" style="text-align:center"><h2>Room code</h2><div class="roomcode">${esc(n.code || '')}</div>
      <p class="muted" style="font-size:13px;margin:6px 0 0">Friends open this site, tap Play, and type the code under <b>Join a friend's game</b>.</p></div>
    <div class="panel"><h2>Players</h2><div class="seats">${n.seats.map(seatRow).join('')}</div>
      <p class="muted" style="font-size:12.5px;margin:8px 0 0">${EDITIONS[(n.options && n.options.edition) || 'original'].label} deck. Empty seats become computers when the game starts.</p></div>
  </div></div>
  <div class="dealbar"><button class="btn" data-leave>Leave</button>${n.isHost ? '<button class="btn primary" data-netstart style="min-height:52px;font-size:17px">Start game</button>' : '<span class="muted" style="flex:2;align-self:center;text-align:center">Waiting for the host to start…</span>'}</div>`;
}

async function createRoom() {
  const su = S.setup;
  const seats = su.seats.map((x) => (x.type === 'bot' ? { kind: 'computer', name: x.name } : x.type === 'online' ? 'empty' : 'human'));
  const options = { edition: su.edition, fast: S.settings.fast, stack: S.settings.stack, five: S.settings.five, twoBoth: S.settings.twoBoth, streak: !!S.settings.streak, levels: su.seats.map((x) => (x.type === 'bot' ? x.level : null)) };
  toast('Making a room…');
  const r = await getNet().createRoom({ name: myName(), seats, options });
  if (!r.ok) toast(r.message);
}
async function joinRoom() {
  const code = (($('#joincode') || {}).value || '').trim().toUpperCase();
  if (!/^([0-9]{2}|[A-Z0-9]{4,8})$/.test(code)) { FX.play('error'); toast('Type the room code.'); return; }
  toast('Joining…');
  const r = await getNet().joinRoom(code, myName());
  if (!r.ok) { toast(r.message); if (S.net) { leaveNet(); render(); } }
}

// ------------------------------------------------------------------ game flow
// kind: undefined (the setup screen's game) | 'daily' | 'tutorial'
function startGame(kind, sure) {
  // a game still going: say what leaving costs first (today's unfinished Daily just carries on)
  const left = S.game && S.game.phase !== 'over' && S.mode !== 'tutorial';
  if (!sure && !S.net && P() && (left || chalOpen('g')) && !(kind === 'daily' && S.mode === 'daily')) {
    P().confirmQuit('g', { always: true, title: chalOpen('g') ? '' : 'Quit this game?' + (S.mine > 0 && !S.recorded ? ' It counts as a loss.' : '') })
      .then((y) => { if (y) startGame(kind, true); else if (!S.cards && S.game) { ontoTable(); resumeGame(); } else render(); });
    return;
  }
  const su = S.setup;
  let cfg, seats, seed;
  if (kind === 'daily') {
    cfg = EKP.dailyCfg();
    seats = [{ type: 'me', name: myName() === 'Player' ? 'You' : myName() }, ...EKP.DAILY.names.map((n) => ({ type: 'bot', level: EKP.DAILY.level, name: n }))];
    seed = P().daily.seed() | 0;
    // one Daily a day: an unfinished one carries on, a played one can't be dealt again
    if (S.game && !S.net && S.mode === 'daily' && S.game.seed === seed && S.game.phase !== 'over') { ontoTable(); resumeGame(); return; }
    if (dailyDone()) { toast("Today's Daily is done. A new one comes tomorrow."); return; }
  } else if (kind === 'tutorial') {
    cfg = { ...EKC.CFG };
    seats = [{ type: 'me', name: 'You' }, ...EKC.NAMES.map((n) => ({ type: 'bot', level: 'easy', name: n }))];
    seed = EKC.SEED;
  } else {
    if (!su.seats.some((x) => x.type !== 'bot')) su.seats[0] = { type: 'me', name: su.seats[0].name || 'You' };
    cfg = { edition: su.edition, players: su.players, fast: S.settings.fast, stack: S.settings.stack, five: S.settings.five, twoBoth: S.settings.twoBoth, streak: !!S.settings.streak, first: Math.floor(Math.random() * su.players) };
    seats = su.seats.map((x) => ({ ...x }));
  }
  let ng;
  try { ng = newGame(cfg, seed); } catch (e) { toast(e.message); return; }
  recordGame(); // a game left after your first move counts as a loss
  ontoTable();
  S.game = ng;
  S.seats = seats;
  S.mode = kind || null; S.helped = !!S.settings.study && kind !== 'tutorial'; S.recorded = false; S.undo = []; S.moves = []; S.mine = 0; S.react = {}; S.gid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  if (kind === 'tutorial' && tour) { tour.reset(); setTimeout(() => tour.start(), 300); }
  S.review = []; S.sel = []; S.hint = null; S.sheet = null; S.shown = -1;
  S.seenLog = S.game.log.length;
  S.gen++;
  // the opening hands are dealt from the pile, one card at a time
  S.newIds = new Set(S.game.hands.flatMap((h, i) => (isHuman(i) ? h.map((c) => c.id) : [])));
  save();
  step();
  playCues(S.game.log, undefined);
}

// the game takes the screen: the setup's history entry becomes the table's, the cards stay one Back away
function ontoTable() {
  if (S.cards) pushHist({ tab: 'play' });
  else if (histState().screen === 'setup') { try { history.replaceState({ tab: 'play' }, '', urlOf('play')); } catch { /* no history */ } }
  S.cards = false; S.screen = null;
}

// The Daily and the guided game: the computers' choices follow from the game
// itself, so the same moves meet the same replies. Otherwise they're random.
const botRng = (g, seat) => (S.mode ? makeRng((g.seed ^ Math.imul(g.log.length + 1, 0x9e3779b1)) + seat * 7919) : Math.random);

const P = () => window.Profile || null;
const canUndo = () => !S.net && !isChal() && S.mode !== 'daily' && humans().length === 1 && S.undo.length > 0 && S.game && S.game.phase !== 'over';
// Undo (vs computers, not in the Daily): back to just before your last move.
function undo() {
  if (!canUndo()) return;
  const u = S.undo.pop();
  S.gen++; clearTimeout(timer); S.drawing = false;
  S.game = u.game; S.review = S.review.slice(0, u.review); S.moves = S.moves.slice(0, u.moves);
  S.helped = true; S.sel = []; S.hint = null; S.sheet = null; S.alter = null; S.place = null; S.react = {};
  S.seenLog = S.game.log.length; S.newIds = new Set();
  closeSheet(); FX.play('cardSlide');
  save(); step();
  COACH_UPDATE();
}

// ---- the game log (shared kit js/profile.js) follows the table: opens the record, or carries it on after a reload (repeats are ignored)
const slotNow = () => (S.net ? 'online' : 'g');
const isChal = () => !!P() && !!S.game && P().isChallenge(slotNow());
const chalOpen = (slot) => { const o = P() && P().openGame(slot); return !!(o && o.c); };
const odds = () => S.settings.odds && !isChal();
function logSync() {
  const pf = P(); if (!pf) return;
  let code = null; try { code = localStorage.getItem('online.exploding-kittens'); } catch { /* blocked */ }
  if (!S.net && !code) pf.settle(false, 'online');
  const bots = (me) => S.seats.filter((x, i) => x.type === 'bot' && i !== me).map((x) => x.level);
  if (S.net) {
    const g = S.game, me = S.net.mySeat;
    if (g && me >= 0 && g.phase !== 'over' && S.net.code) pf.begin({ slot: 'online', key: S.net.code, mode: 'online', players: S.seats.length, seat: EKP.seatOf(g, me), variant: EKP.variant(g), opp: bots(me) });
    return;
  }
  const g = S.game;
  if (!g || S.mode === 'tutorial') { pf.settle(false); return; }
  if (S.recorded || g.phase === 'over' || !S.gid) return;
  const me = humans()[0], solo = humans().length === 1;
  if (me == null) return;
  pf.begin({ key: S.gid, mode: solo ? 'computer' : 'friends', level: solo ? EKP.tableLevel(bots(me)) : null, players: S.seats.length, seat: EKP.seatOf(g, me), variant: EKP.variant(g), opp: bots(me), daily: S.mode === 'daily', seed: g.seed, challenge: solo ? undefined : false });
}
function recordOnline(g, me) {
  if (!P() || !P().openGame('online') || g.phase !== 'over') return;
  try { P().recordResult({ mode: 'online', level: null, won: g.winner === me, log: { ...EKP.details(g, me, null), slot: 'online' } }); } catch { /* the stats never stop the game */ }
}

// One result per game into My stats (the kit's Profile). Leaving a game after
// your first move is a loss; the guided game doesn't count; online games are logged, not rated.
function recordGame() {
  const g = S.game;
  if (!g || S.net || S.recorded || S.mode === 'tutorial' || !P()) return null;
  if (g.phase !== 'over' && S.mine === 0) return null; // never really started
  S.recorded = true;
  try {
    const r = EKP.result(g, S.seats || [], { helped: !isChal() && (S.helped || !!S.settings.study), daily: S.mode === 'daily' });
    if (!r) return null;
    r.log = { ...EKP.details(g, humans()[0], S.review), ...(g.phase === 'over' ? {} : { abort: true }) };
    const out = P().recordResult(r);
    S.lastResult = { ...r, elo: out && out.elo };
    return out;
  } catch { return null; } finally { save(); }
}

const DELAY = { fast: 280, normal: 700, slow: 1200 };
let timer = null, sureLeave = false;
// The ending is a moment: the last move stays on the table (winner glowing)
// a few seconds before the result sheet (Catan lesson, 2026-11-25).
const FINALE = { fast: 2300, normal: 4500, slow: 6000 };
let finaleUntil = 0, finaleTimer = null, phaseSeen = null;
const inFinale = () => !!S.game && S.game.phase === 'over' && Date.now() < finaleUntil;
const endKey = (g) => g.winner + ':' + (g.log ? g.log.length : 0); // which finished game "See the board" was for
function winTitle(g, me) {
  const won = S.net ? g.winner === me : isHuman(g.winner);
  return won ? (!S.net && humans().length > 1 ? esc(name(g.winner)) + ' wins!' : 'You win! 🏆') : esc(name(g.winner)) + ' wins';
}
function step() {
  clearTimeout(timer);
  const g = S.game;
  if (S.cards && !S.net) { renderIfPlay(); return; } // the first screen is up: the computers wait for Continue
  if (S.net) { if (g) S.viewer = S.net.mySeat; renderIfPlay(); return; } // the host's browser runs the computers
  if (!g) { renderIfPlay(); return; }
  if (g.phase === 'over') { S.viewer = humans()[0] ?? 0; renderIfPlay(); return; }
  if (S.screen === 'setup') return; // Menu open: the computers wait (resumeGame restarts them)
  const gen = S.gen;
  const waiting = waitingOn(g);
  const bot = waiting.find((s) => !isHuman(s));
  // a human who must answer comes first only if no bot is pending
  if (bot != null) {
    const human = waiting.find((s) => isHuman(s));
    if (human != null) S.viewer = human;
    else if (isHuman(g.cur)) S.viewer = g.cur;
    renderIfPlay();
    const d = g.phase === 'nope' ? 380 : DELAY[S.settings.speed] || 700;
    timer = setTimeout(() => {
      if (gen !== S.gen || S.game !== g) return;
      // page in the background: the computers wait until you look again
      if (document.hidden) { S.waitVisible = true; return; }
      const v = view(g, bot);
      const a = timed('bot', () => decide(v, S.seats[bot].level, botRng(g, bot), habitOpts(v, placeOpts())));
      if (a.type === 'draw') tenseDraw(bot, true);
      else act(a, true);
    }, d);
    return;
  }
  const h = waiting[0];
  if (h != null) S.viewer = h;
  renderIfPlay();
}

function act(a, fromBot = false) {
  const g = S.game;
  if (!g) return;
  const rv0 = S.review.length;
  // review: compare a human's turn choices with the Hard computer
  if (!fromBot && g.phase === 'turn' && (a.type === 'play' || a.type === 'draw')) {
    try {
      const v = view(g, a.seat);
      const A = assess(v, 'hard', placeOpts());
      const best = decide(v, 'hard', () => 0.5, placeOpts());
      S.review.push({ seat: a.seat, turn: g.turnNo, pE: A.pDeath, mine: summarize(v, a), best: summarize(v, best), same: sameAction(a, best), hasDef: A.hasDef });
    } catch { /* review is optional */ }
  }
  // where the played cards sit in the hand now, so they can glide onto the pile
  S.fromRects = {};
  for (const id of a.cards || (a.type === 'nope' ? [a.card] : [])) {
    const e = document.querySelector(`#hand [data-card="${id}"]`);
    if (e) S.fromRects[id] = e.getBoundingClientRect();
  }
  if (S.net) {
    const { seat: _seat, ...move } = a;
    S.sel = []; S.hint = null;
    getNet().act(move).then((r) => { if (!r.ok) toast(r.message); });
    renderIfPlay();
    return;
  }
  let next;
  try { next = timed('apply', () => apply(g, a)); } catch (e) { FX.play('error'); toast(e.message); return; }
  if (!fromBot) {
    S.undo.push({ game: g, review: rv0, moves: S.moves.length });
    if (S.undo.length > UNDO_MAX) S.undo.shift();
    S.mine++;
  }
  S.moves.push(a);
  const before = g.log.length;
  S.game = next;
  const fresh = next.log.slice(before);
  S.newIds = new Set();
  // new cards in the viewer's hand get the deal-in animation
  const oldIds = new Set((g.hands[S.viewer] || []).map((c) => c.id));
  for (const c of next.hands[S.viewer] || []) if (!oldIds.has(c.id)) S.newIds.add(c.id);
  S.sel = []; S.hint = null;
  if (next.phase === 'over') recordGame();
  save();
  step();
  playCues(fresh, g.cur); // after the redraw, so animations find the new screen
  COACH_UPDATE();
}

function summarize(v, a) {
  if (!a) return '';
  if (a.type === 'draw') return 'Draw';
  if (a.type === 'blind') return 'Play a random card';
  if (a.type !== 'play') return a.type;
  const ts = a.cards.map((id) => (v.hand.find((c) => c.id === id) || {}).t);
  if (ts.length === 1) return cname(ts[0]);
  return ts.length === 2 ? 'Pair' : ts.length === 3 ? 'Three of a kind' : 'Five different';
}
function sameAction(a, b) {
  if (a.type !== b.type) return false;
  if (a.type !== 'play') return true;
  return a.cards.length === b.cards.length;
}

function boom() {
  const d = document.createElement('div');
  d.className = 'boom';
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 800);
}

// ------------------------------------------------------------------ sound & effects (js/sfx.js -> js/fx.js)
const FX = window.FX;
const T = window.TABLE; // shared table kit (js/tablekit.js)
function fxClasses() {
  const s = FX.settings;
  document.documentElement.classList.toggle('fx-noanim', !s.animations);
  document.documentElement.classList.toggle('fx-fast', s.animations && s.animSpeed === 'fast');
}
FX.init({ game: 'exploding-kittens', accent: '#6ea8fe', onChange: fxClasses });
defineSounds(FX);
fxClasses();
// where each cue's animation happens
function fxEl(spec, role) {
  if (spec && typeof spec === 'object') {
    if (spec.seat === S.viewer) return role === 'from' ? $('#hand .card:last-child') : $('#hand');
    const opp = $(`#p-opps .opp[data-seat="${spec.seat}"]`);
    return opp && role === 'from' ? opp.querySelector('.mini') || opp : opp;
  }
  switch (spec) {
    case 'deck': return $('#p-felt .deck .stack');
    case 'discard': return $('#p-felt .discard .stack');
    case 'felt': return $('#p-felt');
    case 'hand': return $('#hand');
    case 'turn': return $('#p-status b.you');
    case 'dialHot': return odds() && S.danger >= DANGER ? $('#p-felt .dial .ring') : null;
    case 'game': return S.tab === 'play' ? $('#v-play .game') : $(`#v-${S.tab} .panel`);
    default: return null;
  }
}
// A computer's face for a moment: set the mood, redraw the seats, put it back after.
function react(a) {
  if (!S.seats || !S.seats[a.seat] || S.seats[a.seat].type !== 'bot') return;
  const until = Date.now() + (a.ms || 1600);
  S.react[a.seat] = { mood: a.mood, until };
  renderIfPlay();
  setTimeout(() => { const r = S.react[a.seat]; if (r && r.until === until) { delete S.react[a.seat]; renderIfPlay(); } }, (a.ms || 1600) + 20);
}
function moodOf(s) {
  const g = S.game;
  if (g.phase === 'over' && g.winner === s) return 'happy';
  if (!g.alive[s]) return 'out';
  const r = S.react[s];
  return r && r.until > Date.now() ? r.mood : 'calm';
}
// The big moment: a cartoon kitten over the table. Yours fills the screen;
// someone else's is smaller. Skipped with Animations off or reduced motion.
function moment(a) {
  if (!T.animOn() || S.tab !== 'play') return;
  try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch { /* old browser */ }
  document.querySelectorAll('.moment').forEach((m) => m.remove());
  const d = document.createElement('div');
  d.className = `moment ${a.kind} ${a.mine ? 'mine' : 'other'}`;
  d.setAttribute('aria-hidden', 'true');
  d.innerHTML = momentSVG(a.kind);
  document.body.appendChild(d);
  const ms = (a.kind === 'boom' ? (a.mine ? 1700 : 1000) : (a.mine ? 1500 : 1000)) * animSpeed();
  setTimeout(() => d.remove(), ms);
}
const FXDOM = { el: fxEl, boom, moment, react };
// mine(): the person holding this screen (every person in pass-the-phone)
function playCues(events, cur, mine = isHuman) {
  const seen = events.filter((e) => !e.vis || e.vis.some((s) => mine(s)));
  runCues(cuesFor(seen, { mine, cur }), FX, FXDOM, { pace: S.settings.speed === 'fast' ? 0.6 : 1 });
}
// A risky draw gets a short drumroll and a shaking pile first (under 400 ms).
function tenseDraw(seat, fromBot = false) {
  if (S.drawing) return;
  if (S.tab !== 'play' || !tensionOn(FX.settings, S.danger, odds())) { act({ type: 'draw', seat }, fromBot); return; }
  S.drawing = true;
  const g = S.game, gen = S.gen;
  FX.play('roll', isHuman(seat) ? undefined : { vol: 0.75 });
  const d = fxEl('deck'); if (d) FX.shake(d);
  setTimeout(() => {
    S.drawing = false;
    if (gen !== S.gen || S.game !== g) return;
    act({ type: 'draw', seat }, fromBot);
  }, 360);
}

// ------------------------------------------------------------------ odds helpers
function trackerRows(v, b) {
  const g = S.game;
  const box = boxFor(g.cfg.edition, g.cfg.players, g.cfg.streak);
  const setup = v.log.find((e) => e.t === 'setup');
  const P = g.cfg.players;
  const inGame = { ...box };
  inGame.EK = setup.ek;
  if (box.IK) inGame.IK = setup.ik;
  inGame.DEF = g.cfg.edition === 'party' ? box.DEF : P + Math.min(2, box.DEF - P);
  const disc = {}, mine = {};
  for (const c of v.discard) disc[c.t] = (disc[c.t] || 0) + 1;
  for (const c of v.hand || []) mine[c.t] = (mine[c.t] || 0) + 1;
  return Object.keys(inGame).filter((t) => inGame[t] > 0).map((t) => {
    let unseen = inGame[t] - (disc[t] || 0) - (mine[t] || 0);
    if (t === 'EK') unseen = b ? Math.round(b.nE * 10) / 10 : unseen; // Streaking pack: an estimate
    return { t, inGame: inGame[t], disc: disc[t] || 0, mine: mine[t] || 0, unseen: Math.max(0, unseen) };
  });
}

// Chance at least one other living player holds a Nope (cards treated as randomly spread).
function nopeRisk(v, rows) {
  const r = rows.find((x) => x.t === 'NOPE');
  if (!r) return 0;
  const n = r.unseen;
  const kittensInDeck = rows.filter((x) => x.t === 'EK' || x.t === 'IK').reduce((a, x) => a + x.unseen, 0);
  const H = v.handCounts.reduce((a, c, i) => a + (i !== v.me && v.alive[i] ? c : 0), 0);
  const U = v.deckCount - kittensInDeck + v.handCounts.reduce((a, c, i) => a + (i !== v.me ? c : 0), 0) + v.outCounts.reduce((a, c) => a + c, 0) + v.removedCount;
  if (n <= 0 || H <= 0) return 0;
  let none = 1;
  for (let i = 0; i < H; i++) none *= Math.max(0, (U - n - i)) / (U - i);
  return 1 - none;
}

// ------------------------------------------------------------------ in-game render
function renderPlay() {
  const root = $('#v-play');
  logSync();
  if (S.cards) { renderCards(); return; }
  if (S.net && (S.net.status !== 'playing' && S.net.status !== 'finished' || !S.game)) { renderLobby(); return; }
  if (!S.net && (!S.game || S.screen === 'setup')) { renderSetup(); return; }
  const g = S.game;
  const me = S.viewer;
  if (g.phase === 'over' && phaseSeen && phaseSeen !== 'over') {
    const ms = FINALE[S.settings.speed] || 4500;
    finaleUntil = Date.now() + ms; clearTimeout(finaleTimer);
    finaleTimer = setTimeout(() => { finaleUntil = 0; renderIfPlay(); }, ms + 20);
  } else if (g.phase !== 'over') finaleUntil = 0;
  phaseSeen = g.phase;
  const champ = (s) => g.phase === 'over' && g.winner === s;
  const study = S.settings.study && !S.net && !isChal(); // never online: it would show other hands
  const v = timed('r.view', () => view(g, study ? -1 : me));
  if (study) { v.me = me; v.hand = v.hands[me]; v.log = view(g, me).log; v.pending = view(g, me).pending; }
  const b = timed('r.belief', () => beliefFromLog(view(g, me).log, me, placeOpts()));
  const multiHuman = !S.net && humans().length > 1;

  // pass-the-phone cover
  if (multiHuman && S.shown !== me && g.phase !== 'over') {
    root.innerHTML = `<div class="cover"><div style="width:90px">${backSVG()}</div><h2>Pass to ${esc(name(me))}</h2>
      <p class="muted">Everyone else, look away.</p><button class="btn primary" data-reveal>I'm ${esc(name(me))} — show</button></div>`;
    return;
  }

  const pE = b ? b.prob(0, 'E') : 0;
  const pU = b ? b.prob(0, 'U') : 0;
  const pDanger = pE + pU;
  S.danger = pDanger; // for the drumroll before a risky draw
  const kittens0 = b ? b.nE + ((g.ikIn ?? g.deck.some((c) => c.t === 'IK')) ? 1 : 0) : 0;
  // Streaking pack: someone may be holding a kitten, so the count is an estimate
  const kittens = Number.isInteger(kittens0) ? kittens0 : '≈' + kittens0.toFixed(1);
  const dial = odds() ? `<div class="dial">${dialHTML(pDanger, 'next is a kitten')}
      <div class="cap">${kittens} kitten${kittens === 1 ? '' : 's'} · ${v.deckCount} cards ${help('Exact chance the top card is a kitten, from everything you have seen: cards drawn, See the Future, where you hid kittens. Computers hide kittens by habit (Hard: usually right where the next player draws, sometimes deeper), and the odds use that; when a person hides one, every spot counts as equally likely. Shuffles wipe what you knew. Small boxes: the next 3 cards.')}</div>
      ${futureHTML(b)}
    </div>` : '<div></div>';

  // Draw pile: a real stack whose edge gets thinner as cards are drawn.
  const ikPos = v.ikUp;
  const st = T.stackShadow(v.deckCount, { perCard: 0.3, max: 16 });
  const deck = `<div class="pile deck ${v.deckCount ? '' : 'empty'}"><div class="stack" style="--stk:${st.shadow};--rise:-${st.thickness}px">${v.deckCount ? backSVG() : ''}
      ${ikPos >= 0 ? `<div class="ikup" style="top:${Math.min(96, 4 + ikPos * 3)}%" title="Face-up Imploding Kitten, ${ikPos} cards down"></div>` : ''}</div>
      <div class="lbl">${v.deckCount} left${ikPos >= 0 ? ` · IK at ${ikPos + 1}` : ''}</div>
      ${study && v.deck ? `<div class="lbl" style="font-size:10.5px">${v.deck.slice(0, 5).map((t) => CARD[t.replace('+', '')].short).join(' · ')}</div>` : ''}</div>`;
  // Discard pile: the last few cards tossed face up, each at its own small angle.
  const top = v.discard[v.discard.length - 1];
  // A Nope chain in progress: each Nope lands a little lower than the one
  // before, so the card being Noped and every Nope on it can be counted.
  const chainK = g.phase === 'nope' && v.pending ? Math.min(3, v.pending.nopes || 0) : 0;
  const showN = Math.min(Math.max(5, chainK + 1), v.discard.length), from0 = v.discard.length - showN;
  const landTop = top && top.id !== S.lastTop && !(S.fromRects && S.fromRects[top.id]);
  S.lastTop = top && top.id;
  const pileCards = v.discard.slice(from0).map((c, k) => {
    const j = T.jitter('ek-discard', from0 + k, { rot: 11, off: 4 });
    const isTop = k === showN - 1;
    const cj = chainK ? chainK - (showN - 1 - k) : 0; // 1..chainK for the Nopes in the chain
    const pos = cj > 0 ? ` chain" style="--j:${cj};rotate:${cj % 2 ? 3 : -3}deg` : `" style="translate:${j.x}px ${j.y}px;rotate:${j.r}deg`;
    return `<div class="pc${isTop ? ' top' : ''}${isTop && landTop ? ' land' : ''}${pos}" data-id="${c.id}">${cardSVG(c.t)}</div>`;
  }).join('');
  const discard = `<div class="pile discard ${top ? '' : 'empty'}${chainK ? ' chain' : ''}" style="--k:${chainK}"><div class="stack" ${top ? `data-cardinfo="${top.t}"` : ''}>${pileCards}</div>
      <div class="lbl">${chainK ? `<b>${v.pending.nopes} Nope${v.pending.nopes > 1 ? 's' : ''}</b>` : `Discard · ${v.discard.length}`}</div></div>`;

  // Seats round the far side: name plate, the backs of their held hand, and
  // the face-up kitten in front of anyone who exploded.
  const oppSeats = g.hands.map((h, s) => s).filter((s) => s !== me);
  // more seats than fit at their normal size: shrink them so none is off screen
  const oppsEl = $('#p-opps');
  // phone sideways: the seats sit over the piles so the hand gets the whole
  // right column, unless the table is too big for half the width (then they
  // keep the full width and the hand sizes to what is left under them)
  const sideways = !LAPTOP.matches && innerHeight <= 500 && innerWidth > innerHeight;
  S.oppsWide = sideways && crowded(oppSeats.length, innerWidth / 2.1, false);
  const oppsW = LAPTOP.matches ? (oppsEl && oppsEl.clientWidth) || innerWidth - 520 : sideways && !S.oppsWide ? innerWidth / 2.1 : innerWidth;
  const crowd = crowded(oppSeats.length, oppsW, LAPTOP.matches);
  // fit pass 2026-11-27: one row would cut the names to a letter or two, so the
  // seats sit in two rows (upright phone, laptop) and each name has room
  const per = crowd && !sideways && oppsW / oppSeats.length < (LAPTOP.matches ? 120 : 76) ? Math.ceil(oppSeats.length / 2) : 0;
  const opps = oppSeats.map((s, i) => {
    const turnBadge = g.cur === s && g.turns > 1 ? `<span class="badge">${g.turns}×</span>` : '';
    const lvl = S.seats[s].type === 'bot' ? S.seats[s].level[0].toUpperCase() : '';
    const face = S.seats[s].type === 'bot' ? `<span class="av">${faceSVG(s, moodOf(s), crowd ? 18 : 22)}</span>` : '';
    const away = S.net && S.seats[s].type === 'remote' && !S.seats[s].online ? ' <span class="lvl">away</span>' : '';
    const marked = !study && v.marks && v.marks[s] && v.marks[s].length ? v.marks[s] : null; // Mark: face out for all
    const peek = study && v.hands ? `<div class="peek">${v.hands[s].map((c) => `<span style="background:${CARD[c.t].color}">${CARD[c.t].short}</span>`).join('')}</div>`
      : marked ? `<div class="peek" title="Marked cards">${marked.map((c) => `<span style="background:${CARD[c.t].color}">${CARD[c.t].short}</span>`).join('')}</div>` : '';
    const blindTag = v.blind && v.blind[s] ? ' <span class="blindtag">blind</span>' : '';
    const row = per && i >= per ? 1 : 0, j = i - row * per, n = per ? (row ? oppSeats.length - per : per) : oppSeats.length;
    const t = n > 1 ? Math.abs(((per ? j : i) / (n - 1)) * 2 - 1) : 0;
    const k = Math.min(crowd ? 4 : 7, v.handCounts[s]);
    const backs = Array.from({ length: k }, (_, b) => `<i style="--i:${b};--r:${k > 1 ? ((b / (k - 1)) * 2 - 1) * 14 : 0}deg"></i>`).join('');
    return `<div class="opp ${g.cur === s && g.phase !== 'over' ? 'turn' : ''}${champ(s) ? ' champ' : ''} ${g.alive[s] ? '' : 'out'}" data-seat="${s}" style="--arc:${Math.round(t * t * 30)}px">${turnBadge}
      <div class="nm">${face}${esc(name(s))}${lvl ? ` <span class="lvl">${lvl}</span>` : ''}${away}${blindTag}</div>
      <div class="meta">${g.alive[s] ? `<span class="mini" style="--n:${k}">${backs}</span><span class="cnt">${v.handCounts[s]}</span>${v.defusesUsed[s] ? `<span class="du" title="Defuses used">D−${v.defusesUsed[s]}</span>` : ''}` : `<span class="outcard">${cardSVG('EK')}</span><span class="cnt">out</span>`}</div>
      ${peek}<div class="think"><i></i><i></i><i></i></div></div>`;
  }).join('');

  // status line: whose turn + last thing that happened
  const lastLines = v.log.map((e) => describe(e, me)).filter(Boolean);
  const myTurn = g.phase === 'turn' && g.cur === me;
  const iAmBlind = !!(v.blind && v.blind[me]); // Curse of the Cat Butt: your hand is face down
  let status;
  if (g.phase === 'over') status = lastLines[lastLines.length - 1]; // already "🏆 X wins!"
  else if (myTurn && iAmBlind) status = `<b class="you">Your turn</b>${g.turns > 1 ? ` · ${g.turns} turns to take` : ''} — you're blind: play a random card, or draw. <span class="muted">${lastLines[lastLines.length - 1] || ''}</span>`;
  else if (myTurn) status = `<b class="you">Your turn</b>${g.turns > 1 ? ` · ${g.turns} turns to take` : ''} — play cards, then draw. <span class="muted">${lastLines[lastLines.length - 1] || ''}</span>`;
  else status = lastLines[lastLines.length - 1] || '';

  const hand = (v.hand || []).slice().sort((a, b) => order(a.t) - order(b.t));
  const hintIds = S.hint && S.hint.cards ? S.hint.cards : [];
  // Your hand, held as an arced fan at the bottom edge.
  const fan = handFan(hand.length);
  const tight = fan.L.length > 1 && fan.L[0].step < fan.cw - 8; // overlapped: draw each card's art inside its visible strip
  // too tight for names across the top: they run down each card's visible strip
  const nm = nameMode(fan.L, fan.cw, fan.ch, hand.map((c) => (CARD[c.t] || CARD.TACO).short));
  const edge = nm.mode === 'edge' ? nm : null;
  const handHtml = hand.length ? `<div class="fanbox" style="width:${fan.W}px">${hand.map((c, i) => { const p = fan.L[i]; const pos = `--x:${p.x}px;--y:${(p.y - fan.drop).toFixed(1)}px;--r:${p.r}deg;z-index:${i + 1}`;
      if (c.t === 'BACK') return `<button class="card" disabled aria-label="Face-down card" style="${pos}">${backSVG()}</button>`;
      return `<button class="card ${S.sel.includes(c.id) ? 'sel' : ''} ${hintIds.includes(c.id) ? 'hint' : ''} ${S.newIds.has(c.id) ? 'new' : ''} ${c.mk ? 'mk' : ''}" data-card="${c.id}" aria-label="${esc(cname(c.t))}${c.mk ? ' (marked)' : ''}" style="${pos}">${cardSVG(c.t, edge && i < hand.length - 1 ? { edge } : { tight })}</button>`; }).join('')}</div>`
    : !g.alive[me] ? `<div class="fanbox outme">${cardSVG('EK')}</div>` : '';

  // play button
  // a picked card can leave the hand (stolen, given away): forget it
  S.sel = keepSel(S.sel, hand);
  const selTypes = S.sel.map((id) => (hand.find((c) => c.id === id) || {}).t).filter(Boolean);
  const kind0 = selTypes.length ? comboKind(selTypes, g.cfg.five) : null;
  const noDiscard = kind0 === 'five' && !v.discard.length; // nothing to take yet
  const kind = noDiscard ? null : kind0;
  const playLabel = !selTypes.length ? 'Play' : noDiscard ? 'Discard is empty' : !kind ? 'Not a play' : kind === 'single' ? `Play ${CARD[selTypes[0]].short}` : kind === 'pair' ? 'Play pair' : kind === 'triple' ? 'Play 3 of a kind' : 'Play 5 different';
  const rows = b ? trackerRows(v, b) : [];
  const risk = kind && odds() ? nopeRisk(view(g, me), rows) : 0;

  const tracker = isChal() ? '' : `<div class="panel tracker"><h2>Cards ${help('Unseen = not in the discard pile and not in your hand: somewhere in the pile or in other hands. Kittens are always in the pile.')}</h2>
    <table><tr><th>Card</th><th>Game</th><th>Played</th><th>Yours</th><th>Unseen</th></tr>
    ${rows.map((r) => `<tr><td><span class="dot" style="background:${CARD[r.t].color}"></span>${CARD[r.t].short}</td><td>${r.inGame}</td><td>${r.disc}</td><td>${r.mine}</td><td><b>${r.unseen}</b></td></tr>`).join('')}</table></div>`;
  const logHtml = `<div class="panel"><h2>Log</h2><div class="log" id="loglist">${lastLines.slice(-60).map((l) => `<div>${l}</div>`).join('')}</div></div>`;

  // Build the frame once, then only touch the parts whose HTML changed:
  // re-parsing every SVG card on each computer move was slow on phones.
  if (!root.querySelector(':scope > .ingame')) {
    root.innerHTML = `<div class="ingame" style="height:100%">
      <div class="game tbl-surface tbl-wood-dark">
        <div class="opps" id="p-opps"></div>
        <div class="felt" id="p-felt"></div>
        <div class="status" id="p-status"></div>
        <div class="hint-text" id="p-hint"></div>
        <div>
          <div class="hand" id="hand"></div>
          <div class="acts" id="p-acts"></div>
        </div>
      </div>
      <aside class="side" id="p-side"></aside>
    </div>`;
  }
  const patch = (id, html) => timed('p.' + id, () => { const el = document.getElementById(id); if (el && el._html !== html) { el.innerHTML = html; el._html = html; return true; } return false; });
  $('#p-opps').classList.toggle('crowd', crowd);
  $('#p-opps').classList.toggle('rows2', !!per);
  if (per) $('#p-opps').style.setProperty('--per', per); else $('#p-opps').style.removeProperty('--per');
  patch('p-opps', opps);
  patch('p-felt', deck + dial + discard);
  const endView = g.phase === 'over' && S.endView && S.endView === endKey(g);
  patch('p-status', endView ? `<div class="grow endbar"><span>Game over · ${winTitle(g, me)}</span><button class="btn small primary" data-showresult>Show result</button></div>
        <button class="btn small ghost phone-only" data-sheet="info" aria-label="Cards and log">Cards</button>` : `${isChal() ? P().markHTML(slotNow()) : ''}<div class="grow">${status}</div>
        <button class="btn small ghost phone-only" data-sheet="info" aria-label="Cards and log">Cards</button>
        <button class="btn small ghost" data-newgame>${g.phase === 'over' ? 'New' : 'Menu'}</button>`);
  patch('p-hint', S.hint ? esc(S.hint.text) : '');
  const handEl = $('#hand');
  handEl.className = 'hand' + (myTurn ? '' : ' notmine') + (fan.scrolls ? ' scrolls' : '') + (champ(me) ? ' champ' : '');
  root.querySelector('.game').classList.toggle('myturn', myTurn);
  root.querySelector('.game').classList.toggle('opps-wide', !!S.oppsWide);
  handEl.style.setProperty('--hand-h', fan.H + 'px');
  handEl.style.setProperty('--cw', fan.cw + 'px'); // handCardW is the one source (phone sideways sizes to the height)
  const newIds = S.newIds;
  const handNew = patch('hand', handHtml || '<span class="muted" style="margin:auto">No cards</span>');
  const undoBtn = !S.net && !isChal() && S.mode !== 'daily' && humans().length === 1 ? `<button class="btn undo" data-undo aria-label="Undo your last move" title="Undo" ${canUndo() ? '' : 'disabled'}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg></button>` : '';
  $('#p-acts').classList.toggle('has-undo', !!undoBtn);
  $('#p-acts').classList.toggle('no-hint', isChal());
  patch('p-acts', `${undoBtn}${isChal() ? '' : `<button class="btn" data-hint ${myTurn ? '' : 'disabled'}>Hint</button>`}
          ${iAmBlind ? `<button class="btn warm" data-blindplay ${myTurn && hand.length ? '' : 'disabled'}>Play a random card</button>`
    : `<button class="btn warm" data-play ${myTurn && kind ? '' : 'disabled'}>${playLabel}${risk ? ` <small style="font-weight:600;opacity:.75">· Nope ${Math.round(risk * 100)}%</small>` : ''}</button>`}
          <button class="btn primary" data-draw ${myTurn ? '' : 'disabled'}>Draw</button>`);
  const sideNew = patch('p-side', tracker + logHtml);
  // the log only shows on laptop width; reading scrollHeight forces a full layout, so do it after paint
  if (sideNew && LAPTOP.matches) requestAnimationFrame(() => { const ll = $('#loglist'); if (ll) ll.scrollTop = ll.scrollHeight; });
  S.newIds = new Set();
  if (handNew && newIds.size) dealIn(newIds);
  // online: the played cards reach the pile with the next room snapshot
  if (S.fromRects && (playOnto(S.fromRects) || !S.net)) S.fromRects = null;
  timed('r.prompt', () => renderPrompt(v, b, rows, lastLines));
}

// Fan geometry for n cards (the shared table kit's fanLayout). Card width must
// match --cw in style.css. H is fixed per screen size, so the hand never
// changes height as cards come and go.
function handFan(n) {
  return handGeom(innerWidth, innerHeight, n, T.fanLayout, S.oppsWide ? 75 : 0);
}

const animSpeed = () => (FX.settings.animSpeed === 'fast' ? 0.55 : 1);
// New cards in your hand: a card back flies off the draw pile, lands in its
// place in the fan and turns face up.
function dealIn(ids) {
  if (!T.animOn()) return;
  const deckEl = fxEl('deck');
  let k = 0;
  for (const id of ids) {
    const card = document.querySelector(`#hand [data-card="${id}"]`);
    const face = card && card.querySelector('.cardsvg');
    if (!card || !face) continue;
    const wait = k++ * 110 * animSpeed();
    face.style.opacity = '0';
    const turnUp = () => {
      face.style.opacity = '';
      if (face.animate) face.animate([{ transform: 'perspective(500px) rotateY(-90deg)' }, { transform: 'perspective(500px) rotateY(0deg)' }], { duration: 220 * animSpeed(), easing: 'ease-out' });
    };
    setTimeout(() => {
      if (!deckEl || !deckEl.isConnected || !card.isConnected) { turnUp(); return; }
      T.deal(deckEl, card, { face: `<div class="flyback">${backSVG()}</div>`, duration: 380 }).then(turnUp, turnUp);
    }, wait);
  }
}
// Cards you just played glide from your hand onto the discard pile.
function playOnto(rects) {
  if (!T.animOn()) return 1;
  let n = 0;
  for (const [id, a] of Object.entries(rects)) {
    const pc = document.querySelector(`#p-felt .discard .pc[data-id="${id}"]`);
    if (!pc || !pc.animate) continue;
    const b = pc.getBoundingClientRect();
    const dx = a.left + a.width / 2 - (b.left + b.width / 2), dy = a.top + a.height / 2 - (b.top + b.height / 2);
    const s = b.width ? a.width / b.width : 1;
    pc.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${s.toFixed(3)})` }, { transform: 'none' }], { duration: 380 * animSpeed(), easing: 'cubic-bezier(.3,.7,.3,1)' });
    n++;
  }
  return n;
}

const ORDER = ['EK', 'STREAK', 'DEF', 'NOPE', 'ATK', 'TATK', 'SKIP', 'SSKIP', 'REV', 'CATOMIC', 'STF', 'STF5', 'ALTER', 'ALTER5', 'SHUF', 'SWAP', 'GARB', 'BOTTOM', 'FAV', 'MARK', 'CURSE', 'FERAL', 'TACO', 'MELON', 'POTATO', 'BEARD', 'RAINBOW'];
const order = (t) => ORDER.indexOf(t);

// When a different sheet pops up (its heading changed), note the time: taps
// on it in the next moment are the tail of a double-tap and are ignored.
const sheetSeen = { el: null, key: '', at: 0 };
function renderPrompt(v, b, rows, lines) {
  renderPromptInner(v, b, rows, lines);
  const w = document.getElementById('sheet');
  const h = w && w.querySelector('h3');
  const key = h ? h.dataset.key || h.textContent : ''; // the replay's heading counts moves: still one sheet
  if (w !== sheetSeen.el || key !== sheetSeen.key) Object.assign(sheetSeen, { el: w, key, at: w ? Date.now() : 0 });
}
function renderPromptInner(v, b, rows, lines) {
  const g = S.game;
  const me = S.viewer;
  const p = v.pending;
  // fresh private news for the viewer (See the Future result)
  const sawNew = g.log.slice(S.seenLog).filter((e) => e.t === 'saw' && e.vis && e.vis.includes(me) && g.phase !== 'alter');
  S.seenLog = g.log.length;

  if (S.sheet === 'room' && S.net) {
    sheet(`<h3>Online room ${esc(S.net.code || '')}</h3><p>${S.net.isHost ? 'You are the host: the computers run on this phone. If you leave, another player takes over.' : 'If you leave, a computer takes your seat.'}</p>
      <div class="btns"><button class="btn danger" data-leave>Leave room</button><button class="btn" data-close>Close</button></div>`);
    return;
  }
  if (S.sheet && S.sheet.type === 'replay') {
    sheet(replayHTML(S.sheet, (sx) => esc(name(sx)), (e) => describe(e, S.sheet.me), CARD, cardSVG));
    return;
  }
  if (g.phase === 'over') {
    if (inFinale()) { closeSheet(); return; } // the table first, then the results
    if (S.endView && S.endView === endKey(g)) { closeSheet(); return; } // "See the board": the table, no sheet
    const won = S.net ? g.winner === me : isHuman(g.winner);
    // the winner's hand, face up now that the game is over (online: from the public view)
    const wh = g.winner !== me && g.hands[g.winner] ? g.hands[g.winner].filter((c) => CARD[c.t]) : [];
    const whHtml = wh.length ? `<p>${esc(name(g.winner))} held: <span class="peek endpeek">${wh.map((c) => `<span style="background:${CARD[c.t].color}">${CARD[c.t].short}</span>`).join('')}</span></p>` : '';
    // pass-the-phone: each person gets their own score, not one pooled total
    const people = !S.net && humans().length > 1 ? humans() : null;
    const reviewOf = (rv, who) => {
      if (!rv.length) return '';
      const same = rv.filter((r) => r.same).length;
      const worst = rv.filter((r) => !r.same).sort((a, b) => b.pE - a.pE).slice(0, people ? 2 : 4);
      return `<p>${who ? '<b>' + esc(who) + '</b> matched' : 'Your choices matched'} the Hard computer <b>${same} of ${rv.length}</b> times. ${help('After each of your turn moves we asked the Hard computer what it would do with the same cards and the same knowledge.')}</p>
      ${worst.length ? `<ul class="review">${worst.map((r) => `<li>Kitten chance <b style="color:${pctColor(r.pE)}">${fmtPct(r.pE)}</b>: ${who ? 'chose' : 'you chose'} <b>${esc(r.mine)}</b>, Hard would <b>${esc(r.best)}</b>.</li>`).join('')}</ul>` : ''}`;
    };
    const reviewHtml = people ? people.map((p) => reviewOf(S.review.filter((r) => r.seat === p), name(p))).join('') : reviewOf(S.review, '');
    const lr = !S.net && S.lastResult && S.recorded ? S.lastResult : null;
    const rated = S.mode === 'tutorial' ? '<p>Guided game: not counted in My stats.</p>'
      : lr && lr.mode === 'help' ? '<p>Not rated: Hint, Undo or Study mode was used.</p>'
      : lr && lr.elo ? `<p>Rating ${lr.elo.after} (${lr.elo.change >= 0 ? '+' : ''}${lr.elo.change}) vs ${esc(lr.level)}.</p>` : '';
    const btns = S.net ? '<button class="btn primary" data-leave>Leave room</button>' : `<button class="btn" data-replay>Replay</button><button class="btn" data-setup>Change setup</button><button class="btn primary" data-again>${S.mode === 'daily' ? 'New game' : 'Play again'}</button>`;
    sheet(`<h3>${winTitle(g, me)}</h3>
      ${whHtml}${rated}${reviewHtml}
      <div class="btns">${btns}</div>
      <div class="btns"><button class="btn" data-seeboard>See the board</button></div>`);
    return;
  }
  if (S.sheet === 'info') {
    sheet(`<div style="display:flex;flex-direction:column;gap:10px">${$('.side').innerHTML}</div><div class="btns"><button class="btn" data-close>Close</button></div>`);
    return;
  }
  if (S.sheet && S.sheet.type === 'target') return promptTarget();
  if (S.sheet && S.sheet.type === 'name') return promptName();
  if (sawNew.length) {
    const cards = sawNew[sawNew.length - 1].cards;
    S.sheet = { type: 'saw', cards };
  }
  if (S.sheet && S.sheet.type === 'saw') {
    const nSaw = S.sheet.cards.length;
    sheet(`<h3>${nSaw === 1 ? 'The last card in the pile' : `The top ${nSaw} cards`}</h3><p>${nSaw === 1 ? 'It is the next card drawn.' : 'Left is the next card drawn.'}</p>
      <div class="cards-pick big">${S.sheet.cards.map((t) => `<button tabindex="-1">${cardSVG(t.replace('+', ''), { up: t.endsWith('+') })}</button>`).join('')}</div>
      <div class="btns"><button class="btn primary" data-close>Got it</button></div>`);
    return;
  }
  if (g.phase === 'nope' && p && p.canRespond && v.hand.some((c) => c.t === 'NOPE')) {
    const what = p.kind === 'single' ? cname(p.card) : p.kind === 'pair' ? 'a pair (steal)' : p.kind === 'triple' ? `three of a kind (asking for ${cname(p.name)})` : 'five different cards';
    const on = p.target != null ? ` on ${p.target === me ? 'you' : esc(name(p.target))}` : '';
    const msg = p.nopes % 2 === 0 ? `${p.by === me ? 'Your' : esc(name(p.by)) + '’s'} <b>${what}</b>${on} is about to happen.` : `${p.by === me ? 'Your' : esc(name(p.by)) + '’s'} <b>${what}</b> has been Noped.`;
    sheet(`<h3>${p.nopes % 2 === 0 ? 'Nope it?' : 'Nope back?'}</h3><p>${msg}</p>
      <div class="btns"><button class="btn" data-pass>Let it ${p.nopes % 2 === 0 ? 'happen' : 'stay noped'}</button><button class="btn danger" data-nope>Nope!</button></div>`);
    return;
  }
  if (g.phase === 'favor' && p && p.target === me) {
    if (v.blind && v.blind[me]) {
      sheet(`<h3>Favor for ${esc(name(p.by))}</h3><p>You're blind, so a random card goes.</p>
        <div class="btns"><button class="btn primary" data-give="rand">Give a random card</button></div>`);
      return;
    }
    sheet(`<h3>Favor for ${esc(name(p.by))}</h3><p>Pick a card to give away.</p>
      <div class="cards-pick">${v.hand.map((c) => `<button data-give="${c.id}">${cardSVG(c.t)}</button>`).join('')}</div>`);
    return;
  }
  // Streaking pack: Garbage Collection, and aiming a card turned over blind
  if (g.phase === 'garbage' && p && p.need.includes(me) && !p.done.includes(me)) {
    if (v.blind && v.blind[me]) {
      sheet(`<h3>Garbage Collection</h3><p>Everyone puts a card in the pile. You're blind, so a random card goes.</p>
        <div class="btns"><button class="btn primary" data-trash="rand">Put in a random card</button></div>`);
      return;
    }
    sheet(`<h3>Garbage Collection</h3><p>Everyone puts a card in the pile, then it is shuffled. Pick yours.</p>
      <div class="cards-pick">${v.hand.map((c) => `<button data-trash="${c.id}">${cardSVG(c.t)}</button>`).join('')}</div>`);
    return;
  }
  if (g.phase === 'btarget' && p && p.seat === me) {
    const tgs = g.alive.map((a, i) => (a && (i !== me || p.card === 'TATK') ? i : -1)).filter((i) => i >= 0);
    sheet(`<h3>You turned over ${esc(cname(p.card))}</h3><p>Pick a player.</p>
      <div class="choices">${tgs.map((s) => `<button class="btn" data-btarget="${s}"><b>${s === me ? 'You' : esc(name(s))}</b><small class="muted">${g.hands[s].length} cards</small></button>`).join('')}</div>`);
    return;
  }
  if ((g.phase === 'defuse' || g.phase === 'implode') && p && p.seat === me) {
    const N = v.deckCount;
    const pos = S.place != null ? Math.min(S.place, N) : 0;
    const imp = g.phase === 'implode';
    sheet(`<h3>${imp ? 'Imploding Kitten!' : 'Defused!'}</h3>
      <p>${imp ? 'Put it back <b>face up</b> — everyone will see it coming.' : p.keep ? 'A kitten went off in your hand. Hide it anywhere in the pile; then carry on.' : 'Hide the kitten anywhere in the pile. Only you will know where.'}</p>
      <div class="spot" id="spot">${spotLabel(pos, N)}</div>
      <input type="range" class="slider" min="0" max="${N}" value="${pos}" data-place aria-label="Spot in the pile">
      <div class="row muted" style="font-size:12px;justify-content:space-between"><span>Top</span><span>${N} cards</span><span>Bottom</span></div>
      <div class="btns"><button class="btn small" data-placeat="0">Top</button><button class="btn small" data-placeat="rand">Random</button><button class="btn small" data-placeat="${N}">Bottom</button></div>
      <div class="btns"><button class="btn primary" data-insert>Hide it here</button></div>`);
    return;
  }
  if (g.phase === 'alter' && p && p.seat === me) {
    if (!S.alter || S.alter.n !== g.log.length) S.alter = { n: g.log.length, order: p.top.map((c) => c.id), pick: null };
    const byId = Object.fromEntries(p.top.map((c) => [c.id, c]));
    sheet(`<h3>Alter the Future${p.top.length > 3 ? ' (5x)' : ''}</h3><p>${p.top.length > 1 ? 'Tap two cards to swap them. Left is drawn first.' : 'Only one card is left, so there is nothing to swap.'}</p>
      <div class="cards-pick big">${S.alter.order.map((id) => `<button data-swap="${id}" class="${S.alter.pick === id ? 'on' : ''}">${cardSVG(byId[id].t.replace('+', ''), { up: byId[id].t.endsWith('+') })}</button>`).join('')}</div>
      <div class="btns"><button class="btn primary" data-alterdone>Done</button></div>`);
    return;
  }
  if (g.phase === 'pick' && p && p.seat === me) {
    const ok = v.discard.filter((c) => !p.exclude.includes(c.id) && c.t !== 'STREAK');
    const uniq = []; const seen = new Set();
    for (const c of ok) if (!seen.has(c.t)) { seen.add(c.t); uniq.push(c); }
    sheet(`<h3>Take a card from the discard</h3><p>Five different cards: pick any one.</p>
      <div class="cards-pick">${uniq.map((c) => `<button data-pick="${c.id}">${cardSVG(c.t)}</button>`).join('')}</div>`);
    return;
  }
  closeSheet();
}

function promptTarget() {
  const g = S.game;
  const me = S.viewer;
  const sh = S.sheet;
  const self = sh.allowSelf;
  const seats = g.alive.map((a, i) => (a && (self || i !== me) ? i : -1)).filter((i) => i >= 0);
  // two players with the same name get their seat number, so the buttons differ
  const label = (s) => (s === me ? 'You' : esc(name(s)) + (seats.some((o) => o !== s && o !== me && name(o) === name(s)) ? ` <span class="muted">· seat ${s + 1}</span>` : ''));
  sheet(`<h3>${esc(sh.title)}</h3><p>Pick a player.</p>
    <div class="choices">${seats.map((s) => `<button class="btn" data-target="${s}"><b>${label(s)}</b><small class="muted">${g.hands[s].length} cards</small></button>`).join('')}</div>
    <div class="btns"><button class="btn ghost" data-close>Cancel</button></div>`);
}
function promptName() {
  const g = S.game;
  const types = Object.keys(boxFor(g.cfg.edition, g.cfg.players, g.cfg.streak)).filter((t) => t !== 'EK' && t !== 'IK');
  sheet(`<h3>Name a card</h3><p>If ${esc(name(S.sheet.target))} has one, it's yours.</p>
    <div class="choices">${types.map((t) => `<button class="btn small" data-name="${t}">${CARD[t].name}</button>`).join('')}</div>
    <div class="btns"><button class="btn ghost" data-close>Cancel</button></div>`);
}

// ------------------------------------------------------------------ replay, rules, My stats, guided game
function openReplay() {
  const g = S.game;
  if (!g || S.net) return;
  const r = replaySteps(g, S.moves);
  if (r.frames.length < 2) { toast('No replay for this game.'); return; }
  S.sheet = { type: 'replay', frames: r.frames, i: r.frames.length - 1, me: humans()[0] ?? 0 };
  render();
}
function replayGo(to) {
  const sh = S.sheet;
  if (!sh || sh.type !== 'replay') return;
  const n = sh.frames.length - 1;
  sh.i = Math.max(0, Math.min(n, to === 'first' ? 0 : to === 'last' ? n : to === 'prev' ? sh.i - 1 : to === 'next' ? sh.i + 1 : +to));
  const r = $('#sheet .sheet'); const keep = r ? r.scrollTop : 0;
  render();
  const r2 = $('#sheet .sheet'); if (r2) r2.scrollTop = keep;
}
function openRules(open) {
  if (!window.COACH) return;
  // onClose + backStep (profile kit): the phone's Back closes the rules
  window.COACH.rules({ ...EKC.RULES, open, onClose: P() && P().backStep(() => window.COACH.closeRules()) });
}
function dailyDone() { try { return !!(P() && P().daily.played()); } catch { return false; } }

// The guided first game (shared coach kit): a fixed deal vs two Easy computers.
let tour = null;
function COACH_UPDATE() { if (window.COACH && tour) { try { window.COACH.update(); } catch { /* coach is optional */ } } }
function setupCoach() {
  const C = window.COACH;
  if (!C) return;
  tour = C.tour({
    id: EKC.ID,
    steps: EKC.steps({ game: () => (S.mode === 'tutorial' && !S.net ? S.game : null), sheet: () => { const h = $('#sheet h3'); return h ? h.textContent : ''; } }),
    pauseIf: () => S.tab !== 'play' || S.mode !== 'tutorial' || !!S.net || S.cards || S.screen === 'setup' || !S.game || (P() && P().isOpen()) || C.rulesOpen(),
    onFinish: () => {},
  });
  new MutationObserver(() => C.update()).observe(document.body, { childList: true });
}
// Offered once, on the Play setup screen.
function offerTutorial() {
  const C = window.COACH;
  if (!C || !tour || S.game || S.net || S.tab !== 'play' || C.offered(EKC.ID)) return;
  C.offer({ id: EKC.ID, title: 'New to Exploding Kittens?', text: 'Play one guided game against two Easy computers.', yes: 'Teach me', no: 'No thanks', onYes: () => startGame('tutorial'), place: 'auto', avoid: ['.dealbar', '.st-tx'] });
}

// ------------------------------------------------------------------ settings
function renderSettings() {
  const s = S.settings;
  const sw = (k, label, sub, q) => `<div class="item"><div class="grow">${label} ${q ? help(q) : ''}<small>${sub}</small></div>
    <label class="switch"><input type="checkbox" data-set="${k}" ${s[k] ? 'checked' : ''} aria-label="${label}"><span></span></label></div>`;
  $('#v-settings').innerHTML = `<div class="scroll" style="flex:1"><div class="pad" style="max-width:560px">
    <div class="panel"><h2>Rules</h2><div class="list">
      ${sw('stack', 'Attacks stack', 'Attacked player who attacks passes on their turns + 2', 'Official rule on the current rule sheets. Off = the common house rule where the next player always takes just 2.')}
      ${sw('five', 'Five-card combo', 'Five different cards: take any card from the discard', 'In earlier printings and the Party Pack rules; the 2025 Original Edition sheet leaves it out.')}
      ${sw('fast', 'Faster game', 'Removes about a third of the deck unseen (best for 2–3 players)', 'Official variant: fewer cards means kittens come up sooner.')}
      ${sw('twoBoth', 'Two-player: both kittens', 'Imploding deck, 2 players: 1 Exploding + the Imploding Kitten', 'Official two-player variant from the Imploding Kittens rules. Whoever dies first loses.')}
      ${sw('streak', 'Streaking pack', 'Adds 15 cards from the Streaking Kittens expansion (not with the Party Pack)', 'Official expansion: the Streaking Kitten (hold one kitten safely), Super Skip, See and Alter the Future 5x, Swap Top and Bottom, Garbage Collection, Catomic Bomb, Mark, Curse of the Cat Butt, and one more Exploding Kitten. Rules are in Rules, under Options.')}
    </div><p class="muted" style="font-size:12.5px;margin:6px 0 0">Rule changes apply to the next game.</p></div>
    <div class="panel"><h2>Help</h2><div class="list">
      ${sw('odds', 'Show odds', 'Kitten chance, next cards, Nope risk')}
      ${sw('study', 'Study mode', 'See every hand and the top of the pile', 'For learning: watch what the computers hold and how the odds play out. Games played with it on are not rated in My stats.')}
    </div>${window.COACH ? '<div class="more-row" style="margin-top:10px"><button class="btn small" data-rules>Rules</button><button class="btn small" data-tutorial>Guided first game</button></div>' : ''}</div>
    <div class="panel"><h2>Computer speed</h2>
      <div class="seg">${['slow', 'normal', 'fast'].map((k) => `<button data-speed="${k}" aria-pressed="${s.speed === k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div></div>
    <div class="panel"><h2>Sound &amp; effects</h2><div id="fxbox"></div></div>
    <div class="panel"><h2>Online play</h2><p class="muted" style="margin:0;font-size:14px">On Play, set a seat to <b>Online friend</b> and tap <b>Create online room</b>. Friends type the room code under <b>Join a friend's game</b>. Free; unused rooms vanish after two days.</p></div>
    <p class="muted" style="font-size:12px;text-align:center">Fan-made study tool. Card names are facts about the game; all art here is original. ${VERSION}</p>
  </div></div>`;
  FX.renderSettings($('#fxbox'));
}

// ------------------------------------------------------------------ events
function onClick(e) {
  const t = e.target.closest('button, [data-cardinfo]');
  if (!t || Object.keys(t.dataset).some((k) => k.startsWith('st') && /^st[A-Z]/.test(k))) return; // the first screen has its own taps
  // the second tap of a double-tap must not land on a sheet that just popped up
  if (t.closest('#sheet') && Date.now() - sheetSeen.at < 320) return;
  const d = t.dataset;
  if (d.help) { toast(d.help); return; }
  // Play leads to the game on the table, else to the cards; tapped again there, always to the cards
  if (d.tab) { const pl = d.tab === 'play', cards = pl && (S.tab === 'play' || !S.game); if (!pl || S.tab !== 'play' || !S.cards) { setTab(d.tab, 'push', cards); if (pl && !cards) step(); } return; }
  if (t.classList.contains('st-back')) { setTab('play', 'push', true); return; }
  if (S.tab === 'table') {
    const n0 = tableEvents().length;
    if (tableClick(t)) { render(); const ev = tableEvents(); if (ev.length > n0) runCues(tableCues(ev.slice(n0)), FX, FXDOM); }
    return;
  }
  if (S.tab === 'learn') { if (learnClick(t)) render(); return; }
  if ('rules' in d) { openRules(); return; }
  if ('stats' in d) { if (P()) P().openPanel(); return; }
  if ('tutorial' in d) { setTab('play'); startGame('tutorial'); return; }
  if (S.tab === 'settings') {
    if (settingsTap(d, S.settings)) { save(); render(); }
    return;
  }
  // ---- play tab
  const g = S.game;
  if (d.edition) { S.setup.edition = d.edition; save(); render(); return; }
  if (d.players) { S.setup.players += +d.players; save(); render(); return; }
  if ('daily' in d) { openDaily(); return; }
  if ('undo' in d) { undo(); return; }
  if ('replay' in d) { openReplay(); return; }
  if (d.rp) { replayGo(d.rp); return; }
  if ('start' in d) { startGame(); return; }
  if ('create' in d) { createRoom(); return; }
  if ('join' in d) { joinRoom(); return; }
  if ('leave' in d) { if (!sureLeave && chalOpen('online')) { P().confirmQuit('online').then((y) => { if (y) { sureLeave = true; t.click(); sureLeave = false; } }); return; } if (P()) P().abandon('online'); const n = net; leaveNet(); render(); if (n) n.leave(); return; }
  if ('netstart' in d) { getNet().start().then((r) => { if (!r.ok) toast(r.message); }); return; }
  if (d.seatkind) {
    const i = +d.seatkind;
    getNet().setSeat(i, S.net.seats[i].kind === 'empty' ? 'computer' : 'empty').then((r) => { if (!r.ok) toast(r.message); });
    return;
  }
  if ('newgame' in d && S.net) { S.sheet = 'room'; render(); return; }
  if ('resume' in d) { if (histState().screen === 'setup' && !histState().via) history.back(); else { ontoTable(); resumeGame(); } return; }
  if ('reveal' in d) { S.shown = S.viewer; render(); return; }
  if ('newgame' in d || 'setup' in d) { openMenu(); return; }
  if ('again' in d) { closeSheet(); startGame(); return; }
  // Tim, 2026-12-09: "Once a game finishes, the user wants to be able to see how everything went ... or just have a
  // picture of the board". "See the board" puts the result aside; the Game over bar's "Show result" brings it back.
  if ('seeboard' in d) { S.endView = S.game ? endKey(S.game) : null; closeSheet(); render(); return; }
  if ('showresult' in d) { S.endView = null; render(); return; }
  if ('close' in d && S.sheet && S.sheet.type === 'replay') { S.sheet = null; closeSheet(); render(); return; }
  if ('close' in d) { if (S.sheet === 'info' && histState().sheet === 'info') { history.back(); return; } S.sheet = null; closeSheet(); render(); return; }
  if (d.sheet === 'info') { S.sheet = 'info'; pushHist({ tab: 'play', sheet: 'info' }); render(); return; }
  if (!g) return;
  const me = S.viewer;
  if (d.card) {
    const id = +d.card;
    S.sel = S.sel.includes(id) ? S.sel.filter((x) => x !== id) : [...S.sel, id];
    S.hint = null;
    render(); return;
  }
  if ('hint' in d) {
    if (S.mode !== 'tutorial') S.helped = true;
    const v = view(g, me);
    const best = decide(v, 'hard', () => 0.5, placeOpts());
    const A = assess(v, 'hard', placeOpts());
    S.hint = { cards: best.type === 'play' ? best.cards : [], text: hintText(v, best, A) };
    render(); return;
  }
  // a fast double-tap on Draw or Play counts once (with 2 attacked turns the
  // second tap would otherwise draw again)
  if (('draw' in d || 'play' in d) && Date.now() - (S.lastTap || 0) < 450) return;
  if ('draw' in d) { S.lastTap = Date.now(); tenseDraw(me); return; }
  if ('play' in d) {
    const hand = g.hands[me];
    const types = S.sel.map((id) => (hand.find((c) => c.id === id) || {}).t);
    const kind = types.every(Boolean) ? comboKind(types, g.cfg.five) : null;
    if (!kind) { S.sel = keepSel(S.sel, hand); render(); return; }
    if (kind === 'five' && !g.discard.length) return;
    S.lastTap = Date.now();
    if (kind === 'pair' || kind === 'triple' || (kind === 'single' && ['FAV', 'TATK', 'MARK', 'CURSE'].includes(types[0]))) {
      S.sheet = { type: 'target', kind, cards: S.sel.slice(), allowSelf: kind === 'single' && types[0] === 'TATK', title: kind === 'pair' ? 'Steal a random card from…' : kind === 'triple' ? 'Ask who?' : types[0] === 'FAV' ? 'Ask a Favor from…' : types[0] === 'MARK' ? 'Mark a card of…' : types[0] === 'CURSE' ? 'Curse…' : 'Targeted Attack on…' };
      render(); return;
    }
    act({ type: 'play', seat: me, cards: S.sel.slice() }); return;
  }
  if (d.target) {
    const sh = S.sheet; const tg = +d.target;
    if (!sh || !sh.cards) return;
    if (sh.kind === 'triple') { S.sheet = { ...sh, type: 'name', target: tg }; render(); return; }
    S.sheet = null; closeSheet();
    act({ type: 'play', seat: me, cards: sh.cards, target: tg }); return;
  }
  if (d.name) {
    const sh = S.sheet; if (!sh || !sh.cards) return;
    S.sheet = null; closeSheet();
    act({ type: 'play', seat: me, cards: sh.cards, target: sh.target, name: d.name }); return;
  }
  if ('pass' in d) { closeSheet(); act({ type: 'pass', seat: me }); return; }
  if ('nope' in d) { const c = g.hands[me].find((x) => x.t === 'NOPE'); closeSheet(); if (c) act({ type: 'nope', seat: me, card: c.id }); return; }
  if (d.give) { closeSheet(); act({ type: 'give', seat: me, card: d.give === 'rand' ? null : +d.give }); return; }
  if (d.trash) { closeSheet(); act({ type: 'trash', seat: me, card: d.trash === 'rand' ? null : +d.trash }); return; }
  if (d.btarget) { closeSheet(); act({ type: 'btarget', seat: me, target: +d.btarget }); return; }
  if ('blindplay' in d) { if (Date.now() - (S.lastTap || 0) < 450) return; S.lastTap = Date.now(); act({ type: 'blind', seat: me }); return; }
  if (d.placeat) {
    const N = g.deck.length;
    S.place = d.placeat === 'rand' ? Math.floor(Math.random() * (N + 1)) : +d.placeat;
    render(); return;
  }
  if ('insert' in d) { const pos = S.place || 0; S.place = null; closeSheet(); act({ type: 'insert', seat: me, pos: Math.min(pos, g.deck.length) }); return; }
  if (d.swap) {
    if (!S.alter) return;
    const id = +d.swap;
    if (S.alter.pick == null) S.alter.pick = id;
    else if (S.alter.pick === id) S.alter.pick = null;
    else {
      const o = S.alter.order; const i = o.indexOf(S.alter.pick), j = o.indexOf(id);
      [o[i], o[j]] = [o[j], o[i]]; S.alter.pick = null;
    }
    render(); return;
  }
  if ('alterdone' in d) { if (!S.alter) return; const order = S.alter.order; S.alter = null; closeSheet(); act({ type: 'alter', seat: me, order }); return; }
  if (d.pick) { closeSheet(); act({ type: 'pick', seat: me, card: +d.pick }); return; }
  if (d.cardinfo) { toast(`${CARD[d.cardinfo].name}: ${CARD[d.cardinfo].text}`); }
}

function hintText(v, best, A) {
  const pct = fmtPct(A.pDeath);
  const known = A.top[0];
  if (best.type === 'blind') return `Play a random card — ${pct} kitten chance, and it might get you out of the draw.`;
  if (best.type === 'draw') {
    if (known === 'S') return `Draw — you know the top card is safe.`;
    if (A.keeps && known !== 'U') return 'Draw — you hold the Streaking Kitten, so a kitten drawn now stays safely in your hand.';
    return `Draw — ${pct} kitten chance${A.hasDef ? ' and you hold a Defuse' : ''}. Save your cards for later.`;
  }
  const ts = best.cards.map((id) => v.hand.find((c) => c.id === id).t);
  const why = known === 'E' ? 'the top card is a kitten' : known === 'U' ? 'the Imploding Kitten is on top' : `${pct} kitten chance${A.hasDef ? '' : ' and no Defuse'}`;
  if (ts.length > 1) {
    if (best.name) return `Play three of a kind and ask for a Defuse — you don't have one.`;
    if (ts.length === 5) return `Play five different cards and take the Defuse from the discard.`;
    return A.hasDef ? 'Play your pair to steal — cat cards do nothing on their own.' : 'Play your pair to steal — you might get a Defuse.';
  }
  const t = ts[0];
  if (t === 'STF' || t === 'ALTER' || t === 'STF5' || t === 'ALTER5') return `${CARD[t].name}: ${pct} chance is high enough to look first.`;
  if (t === 'FAV') return `Favor: you have no Defuse — ask the player most likely to hold one.`;
  return `${CARD[t].name} — ${why}.`;
}

function onInput(e) {
  const t = e.target;
  if (S.tab === 'table') { if (tableInput(t)) render(); return; }
  if (S.tab === 'learn') { if (learnInput(t)) render(); return; }
  if (t.dataset.rpstep != null) { replayGo(+t.value); return; }
  if (t.dataset.place != null) {
    S.place = +t.value;
    const sp = $('#spot'); if (sp) sp.textContent = spotLabel(S.place, S.game.deck.length);
    return;
  }
  if (t.dataset.myname != null) { S.setup.myName = t.value.slice(0, 12); save(); return; }
  if (t.dataset.seatname != null) { S.setup.seats[+t.dataset.seatname].name = t.value.trim().slice(0, 12) || 'Player ' + (+t.dataset.seatname + 1); save(); return; }
}
function onChange(e) {
  const t = e.target;
  if (t.dataset.set) { S.settings[t.dataset.set] = t.checked; if (t.dataset.set === 'study' && t.checked && S.game && S.game.phase !== 'over' && !S.net) S.helped = true; save(); render(); return; }
  if (t.dataset.seattype != null) {
    const i = +t.dataset.seattype; const [type, level] = t.value.split(':');
    const seat = S.setup.seats[i];
    S.setup.seats[i] = type === 'bot' ? { type, level, name: seat.type === 'bot' ? seat.name : BOT_NAMES[i % 9] }
      : type === 'online' ? { type, name: 'Friend' }
      : { type: 'me', name: seat.type !== 'me' ? (i === 0 ? 'You' : 'Player ' + (i + 1)) : seat.name };
    save(); render();
  }
  if (S.tab === 'table' && tableInput(t, true)) render();
  if (S.tab === 'learn' && learnInput(t, true)) render();
}

// ------------------------------------------------------------------ boot
const inHash = location.hash === '#play';
const roomCode = () => { try { return localStorage.getItem('online.exploding-kittens'); } catch { return null; } };
load();
$('#ver').textContent = VERSION;
document.addEventListener('click', onClick);
document.addEventListener('input', onInput);
document.addEventListener('change', onChange);
// the hand fan is laid out for the screen width: redo it after a rotate / resize
let resizeT = null;
addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (S.game) renderIfPlay(); }, 150); });
addEventListener('popstate', onPop);
// Same game open in a second tab: take whatever the other tab saved last,
// so the two never play different games under one save.
function adoptSaved() {
  if (S.net) return;
  let d;
  try { d = JSON.parse(localStorage.getItem(LS) || 'null'); } catch { return; }
  const sg = d && d.game;
  if (!sg || !sg.log || !Array.isArray(d.seats)) return;
  const g = S.game;
  if (g && sg.seed === g.seed && sg.log.length <= g.log.length) return; // nothing newer
  S.game = sg; S.seats = d.seats; S.review = d.review || []; S.seenLog = sg.log.length;
  restoreMeta(d.meta || { recorded: true }, (Array.isArray(d.undo) ? d.undo : []).filter((u) => u && u.game && u.game.log)); // that tab's notes, not ours
  S.sel = []; S.hint = null; S.sheet = null; S.newIds = new Set(); S.gen++; clearTimeout(timer);
  closeSheet();
  if (S.tab === 'play' && S.screen !== 'setup') { render(); step(); }
}
addEventListener('storage', (e) => { if (e.key === LS) adoptSaved(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  adoptSaved();
  if (S.waitVisible) { S.waitVisible = false; step(); }
});
// My stats (shared profile kit) and the guided game (shared coach kit)
EKP.init(P(), () => { if (P()) P().closePanel(); if (S.tab !== 'play') setTab('play'); startGame('daily'); });
if (P()) P().onChange((what) => { if (what === 'result' || what === 'me') { if (S.tab === 'play' && (S.cards || !S.game || S.screen === 'setup') && !S.net) render(); } });
setupCoach();
try {
  // opening the site shows the decks, with Continue for the game you left; #play (a reload in the middle of a game) and
  // an online room go straight in. Table, Learn and Settings are one tap away.
  setTab('play', 'replace', location.hash !== '#play' && !roomCode());
  if (S.game && S.game.phase !== 'over') step();
  if (S.mode === 'tutorial' && S.game && S.game.phase !== 'over' && tour) tour.resume();
  else offerTutorial();
} catch (e) {
  // a saved game we can't draw (old version, damaged storage): start clean, keep settings
  console.warn('dropped saved game', e);
  S.game = null; S.seats = null; S.review = []; S.screen = null;
  save(); setTab('play', 'replace', true);
}
// back into an online room after a reload (loads nothing unless a room was saved)
if (roomCode()) {
  const gone = () => { if (!S.net && S.tab === 'play' && !inHash) setTab('play', 'replace', true); }; // the room is gone: the cards, as without one
  Promise.resolve(getNet().resume()).then((ok) => { if (!ok) gone(); }, gone);
}

// Home-screen app (shared pwa kit): reload to a new build only when nothing would be lost.
if (window.PWA) window.PWA.safeToReload = () => {
  if (S.net || $('#sheet') || S.drawing) return false;
  if ((window.COACH && window.COACH.rulesOpen()) || (P() && P().isOpen())) return false;
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'SELECT' || a.tagName === 'TEXTAREA')) return false;
  return S.cards || !S.game || S.game.phase === 'over' || S.tab !== 'play' || S.screen === 'setup';
};

// for tests / debugging in the console
window.EK = { S, act, step, undo, startGame, recordGame, openReplay, FXDOM, view: () => S.game && view(S.game, S.viewer), net: () => net, perf, tour: () => tour };
