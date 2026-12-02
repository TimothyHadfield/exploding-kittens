// Arena: one seat runs brain A, the other P-1 seats run brain B (rotated through
// every seat, random first player from the seed). Real engine, seeded, repeatable.
// Usage: node tests/arena.mjs [games] [players] [A] [B] [seed0]
//   A, B: new | old   (new = js/ai.js 'hard', old = tests/baseline-ai.js 'hard')
// Prints A's win rate vs the fair share 1/P with a 95% interval.
import { newGame, apply, view, waitingOn } from '../js/engine.js';
import * as NEW from '../js/ai.js';
import * as OLD from './baseline-ai.js';

const BRAIN = { new: NEW, old: OLD };

export function playArena(P, brains, seed, edition = 'original') {
  let st = newGame({ edition, players: P }, seed);
  const r = NEW.makeRng(seed ^ 0x5bd1e995);
  const key = brains.map((b) => (b === NEW ? 'n' : 'o')).join('');
  const opts = { key, place: (s, N, left) => brains[s].placeWeights('hard', N, left) };
  let steps = 0;
  while (st.phase !== 'over') {
    const seat = waitingOn(st)[0];
    const v = view(st, seat);
    const B = brains[seat];
    const a = B.decide(v, 'hard', r, B.habitOpts(v, opts));
    st = apply(st, a, { inPlace: true });
    if (++steps > 6000) throw new Error('runaway game seed ' + seed);
  }
  return st.winner;
}

export function duel(games, P, A = 'new', Bn = 'old', seed0 = 1, edition = 'original') {
  let wins = 0;
  for (let g = 0; g < games; g++) {
    const aSeat = g % P;
    const brains = Array.from({ length: P }, (_, i) => (i === aSeat ? BRAIN[A] : BRAIN[Bn]));
    if (playArena(P, brains, seed0 + g, edition) === aSeat) wins++;
  }
  const p = wins / games;
  const half = 1.96 * Math.sqrt((p * (1 - p)) / games);
  return { games, P, wins, rate: p, lo: p - half, hi: p + half, fair: 1 / P };
}

if (process.argv[1] && process.argv[1].endsWith('arena.mjs')) {
  const [G = 1000, P = 2, A = 'new', B = 'old', s0 = 1] = process.argv.slice(2);
  const t0 = Date.now();
  const r = duel(+G, +P, A, B, +s0);
  const f = (x) => (x * 100).toFixed(1);
  console.log(`${A} vs ${P - 1}x ${B}, ${P} players, ${r.games} games: ${A} wins ${f(r.rate)}% [${f(r.lo)}-${f(r.hi)}], fair share ${f(r.fair)}%  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
