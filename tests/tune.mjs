// One-knob-at-a-time sweep of Hard's TUNE / HARD_HIDE against the frozen baseline.
// Usage: node tests/tune.mjs [games] [players]
import { TUNE, HARD_HIDE } from '../js/ai.js';
import { duel } from './arena.mjs';

const G = +process.argv[2] || 400, P = +process.argv[3] || 2;
const tries = [
  ['base', {}],
  ['tDef .25', { tDef: 0.25 }], ['tDef .5', { tDef: 0.5 }], ['tDef .65', { tDef: 0.65 }],
  ['tNoDef .15', { tNoDef: 0.15 }], ['tNoDef .35', { tNoDef: 0.35 }],
  ['look .4', { look: 0.4 }], ['look .9', { look: 0.9 }],
  ['drain 3', { drainHand: 3 }], ['drain 99', { drainHand: 99 }],
  ['hide top1', { hide: { top: 1, second: 0, third: 0, spread: 0 } }],
  ['hide top.8', { hide: { top: 0.8, second: 0.1, third: 0.05, spread: 0.05 } }],
];
const base = { ...TUNE }, baseHide = { ...HARD_HIDE };
for (const [name, t] of tries) {
  Object.assign(TUNE, base, t); Object.assign(HARD_HIDE, baseHide, t.hide || {});
  const r = duel(G, P, 'new', 'old', 7000);
  console.log(`${name.padEnd(12)} ${(r.rate * 100).toFixed(1)}%  [${(r.lo * 100).toFixed(1)}-${(r.hi * 100).toFixed(1)}]`);
}
