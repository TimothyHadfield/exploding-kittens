# Computer strength (ai-strength pass, 2026-12-01)

## 1) What "perfect" means here
Exploding Kittens is a multi-player game with hidden hands, a shuffled deck and chance, so there is no single "solved" strategy: perfect play means the best response given exactly what a seat has seen (an equilibrium for 2 players, best response to the others' known habits at 3+). The draw risk itself is already computed exactly: `js/odds.js` keeps a belief over deck positions from everything the seat has legitimately seen (See the Future, Alter, hidden-kitten habits, card counts). What is not optimal is the *policy* on top of it (when to dodge, what to keep, where to hide a kitten). Reaching near-perfect in a phone browser is realistic with determinized search (sample worlds from the existing belief, roll out the rest of the game) inside a Web Worker.

## 2) Method this pass
Time-boxed pass (the session had ~15 minutes). Kept Hard's rule-based policy and exact odds, made its knobs explicit (`TUNE` and `HARD_HIDE` in `js/ai.js`) and tuned them by arena self-play against a frozen copy of the old Hard (`tests/baseline-ai.js`). Fixed-work, seeded games; one seat new Hard, the others old Hard, rotated through every seat.

## 3) Sources
No web research was done this pass (out of time). Next pass should look at published work on information-set MCTS for card games (Cowling, Powley, Whitehouse 2012, "Information Set Monte Carlo Tree Search", IEEE TCIAIG) and any Exploding Kittens bot write-ups.

## 4) Measured results
- Arena fairness, old vs old: 2 players 47.7% [42.0-53.3] (fair 50), 4 players 22.7% [17.9-27.4] (fair 25), 300 games each. Fair.
- Knob sweep (one at a time, 400 games 2p / 300 games 4p, seed 7000): every change moved the win rate by at most ~2-3 points, inside the noise (2p: base 54.8, tDef .25 52.5, tDef .5 55.3, tDef .65 55.0, tNoDef .15 57.0, tNoDef .35 54.8; 4p: base 27.0, tDef .25 23.7). **No clear gain, so nothing shipped.** The rule policy is near its own ceiling; a real jump needs search (section 5).
- Run: `node tests/arena.mjs <games> <players> new old` and `node tests/tune.mjs <games> <players>`. ~40 ms per 2-player game on the busy laptop.

## 5) Next step toward perfect
Determinized rollouts for the turn decision: for each legal choice (draw, each dodge card, steal), sample ~200 deck orders from `beliefFromLog`, play the game out with the tuned rule policy for every seat, pick the choice with the best survival. Run in a Web Worker with a fixed sample budget; measure with `node tests/arena.mjs <games> <players>`.
