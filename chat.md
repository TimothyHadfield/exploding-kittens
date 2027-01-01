# Exploding Kittens Lab — chat log

## 2026-10-19 — first build (builder agent, games phase 2 brief)
- **Asked:** Tim: "Also add ... Exploading kittens to the list". Manager brief: exact deck, Party Pack + Imploding variants, rules-check with sources, computers with measured strength, online, exact odds, tracker, hint, study mode, real-table companion, ideas, original art, QA, live.
- **Built:** pure engine + exact-odds belief + 3 computer levels + simulator; Play / Table / Learn / Settings tabs; original SVG card art; online rooms via the shared `_online` module (`js/netgame.js` adapter); `docs/rules-check.md`, `docs/ideas.md`.
- **Verified:** `npm test` 31/31; each test file seen failing against a deliberately broken copy (5 mutations: Defuse count, attack stacking, odds insert, rng leak, private log dropped); full UI games via headless clicks (game-over sheet seen in 3/3); two headless browsers finished an online game on the real Firebase project with no console errors and no leaked secrets; phone-view 393 px + desktop on every tab, no overflow; live check at d50e1ec.
- **Open:** QA agent findings (below if any); real-iPhone check.

## 2026-10-20 — QA fix round (builder agent)
- **Asked (coordinator, from QA):** Party 8–10 freeze; dial too low against Medium/Hard; Table "One fewer" crash, silently dropped events, defuse Cancel, Undo after "Someone defused it", face-up IK in "I saw the top"; Learn resetting on computer moves; duplicate toasts; pass-the-phone review pooled; browser Back leaving the site; possible online stall after a host reload.
- **Built:** cached incremental odds with world caps and light mode for Easy/Medium; odds model each computer's hiding habit (engine `insert` event now carries `left`); Play tab patched in place, log scroll only on laptop after paint; `renderIfPlay`; Table refuses impossible changes, groups two-event taps for Undo, logs a defuse only on Save, records a face-up IK; same toast shown once per 2 s; review per person; tab history. Dial help text reworded (flagged to Tim).
- **Verified:** `npm test` 37/37; the 6 new Table tests all failed on the old code first; calibration 300 games (4 Hard 14.2% → 14.7%, was 14.5% → 38.2%); Party 10 Medium in node: decide avg 2.3 ms, max 223 ms, belief max 85 ms (was 1–35 s); WebKit 393 px: render avg 92 → 42 ms; Learn kept its open section and slider through 11 computer moves; Back went Table → Learn → Play; Table count stopped at the kitten count with no errors.
- **Open:** online stall after host reload (not reproduced); real iPhone speed for Party 10; strength numbers measured before the light belief.

## 2026-10-20 — visual design pass (builder agent)
- **Asked (manager):** Tim: "once you're finished with all the games, review them again for design improvements especially visually ... just start working."
- **Built:** card faces get a top shine, inner keyline and band edge; card back gets a dot pattern, glow and medallion; overlapped hand cards draw icon/name inside the visible strip; your-turn status edge + slow Draw glow; opponent-turn pulse; disabled Play/Draw read as "off" (neutral, not muddy); laptop hand 92 → 112 px, seats centred and larger; phone Play dial 118 → 132 px; Table stats no longer wrap on laptop; `?` buttons get a 40 px tap area; selected card lifts with a small overshoot. No rule or wording changes.
- **Verified:** `npm test` 37/37; phone-view 393 px + desktop before/after on setup, game, selected card, Cards sheet, Table, Learn, Settings: no overflow, no console errors (shots in the manager scratchpad `design/exploding-kittens/`).
- **Open:** real iPhone look; reviewer ideas not done (smaller phone header, setup fitting without scroll, Defuse/Favor redraws) left for Tim.

## 2026-10-20 — sounds, celebrations, animations (builder agent)
- **Asked (manager):** Tim: "add opptional sounds ... win celebrations, and other fun annimations ... customizable in the settings". Ideas: draw tension, explosion + shake, Defuse snip + relief, Nope stamp, See the Future whoosh, Shuffle, Attack, Skip, Favor/steal, eliminated, win.
- **Built:** `js/fx.js` (verbatim shared library), `js/sfx.js` (event → sound/animation map, 5 custom sounds, Table-tab sounds, drumroll rule), wiring in app.js (local, pass-the-phone, online snapshot diff), "Sound & effects" panel in Settings, CSS so Animations off / Fast also cover the existing deal, land, sheet and boom animations. Full map in progress.md.
- **Verified:** `tests/fx.test.js` 7 tests (failed first: module missing), `npm test` all green; headless WebKit 393 px + 1440 px: spy on FX.play saw shuffle/deal/turn/draw/snip/phew/explosion/win/lose in real games; Animations off → 0 animations through 14 game events; drumroll delays the draw 150–550 ms; storage blocked plays fine; Settings' fx Speed no longer changes Computer speed; no console errors, no overflow. Confetti screenshots in Chrome headless.
- **Open:** real iPhone audio; online room with two browsers.

## 2026-10-20 — real-table look (builder agent)
- **Asked (manager):** Tim: "make sure that each of the games also have a look to them so that the game ... looks almost identical to how the board or card layout looks like in real life ... like you're looking through a camera that is connected to a user's glasses". Plus: re-copy fx 1.0.3 and prove Effects speed no longer changes Computer speed.
- **Built:** shared `_table` kit copied in (`css/table.css`, `js/tablekit.js`); Play screen on dark wood: draw pile as a real stack thinning with the count, messy discard pile, hand as an arced fan, seats with name plates, fanned backs, face-up kitten when out, far-side arc on laptop; new cards fly off the pile and flip face up; your played cards glide onto the pile; Play button fixed height (Nope risk no longer grows the row); phone-sideways two-column layout (the old one squashed the piles to 4 px). fx.js 1.0.3; removed the `.fx-set` guard; `settingsTap` in ui.js.
- **Verified:** `npm test` 46/46 incl. new `tests/settings.test.js` (failed on fx 1.0.0 without the guard, passes on 1.0.3); WebKit headless at 320×568, 393×659, 659×393, 1280×800: no horizontal overflow, no page scroll, no console errors, no layout jump on picking a card; deal-in seen (up to 7 ghost cards in flight, then 8 flips) and nothing with Animations off; a played See the Future animated onto the pile. Before/after shots in the manager scratchpad `table/exploding-kittens/`.
- **Open:** the reviewer sub-agent couldn't start (agent limit); real card-face layout not checked against photos; real iPhone.

## 2026-10-20 — edge pass (builder agent)
- **Asked (manager):** Tim: "Could you focus on making each game perfect especially in scenarios that the game doesn't expect or are a little weird." Plus the missed outside look review.
- **Built:** look review fixes (black Exploding Kitten card with a burst, card names on top, worn-patch empty pile, phone seat arc). Edge fixes: double-tap guards on Draw/Play and on fresh sheets, huge hands slide sideways, crowded seats on phone and laptop, duplicate/blank names, Back on Menu and Cards sheet, Menu pauses computers, hidden tab pauses computers, second tab adopts a newer game, 1-card Future/Alter wording, "Discard is empty", re-show See the Future after reload, stale picks dropped. New `js/guards.js` + `tests/edge.test.js`.
- **Verified:** `npm test` 50/50; the 4 edge tests failed on the old rules first (the laptop-seats one too); engine probes 23/23 + 300 bot games; WebKit harness 32/52 on main → 52/52 on the branch (U31 needed a slower computer in the harness); screenshots 320/393/sideways/1280 in the scratchpad `edge/exploding-kittens/shots-*`.
- **Open:** look items left for Tim (see NOT verified); real iPhone.

## 2026-10-21 → 10-27 — visibility pass (builder agents; paused 10-21, finished 10-27)
- **Asked (manager):** Tim: "for a lot of the games the cards or board layout is too small to easily see what's going on ... Consider parts of the board that are dense in what's happening and if the user can reasonably see it."
- **Built:** bigger hand cards (names 9.2→12.2 px iPhone, 8.1→10.9 px at 320); names run down the strip of tightly overlapped cards; piles/dial size to the felt height (no more overflow into the status bar at 1280×720); laptop fan uses the full column; crowded-seat counts 12–13 px; bigger See the Future/Alter sheet cards; Nope chains cascade on the discard with an "N Nopes" label; sideways next-3 numbers 12 px.
- **Verified:** `npm test` 53/53 (new `tests/visibility.test.js`, fails on main at import); WebKit harness at 393, 320, 659×393, 1280×800, 1280×720, 1440×900 before vs after (scratchpad `vis/exploding-kittens/before3`, `after`): no overflow, no page scroll; tap test 246 taps WebKit + Chrome, misses only in the first round after a deal (same on main); one outside reviewer agent.
- **Open:** real iPhone; see NOT verified.

## 2026-10-27 — improvement pass (builder agent, per-game improve brief)
- **Asked (manager):** Tim: "start building every single improvement you can think of after your competitor analysis." Brief: listed problems, computer strength ladder (no learnable habits), every $0 "They do better" item except online, shared kits (`_coach`, `_profile`, `_pwa`, fx re-copy), art/feel, empty bands. Online flows off limits.
- **Built:** Hard hides a defused kitten with a mixed habit (was always on top, a habit a repeat player learns); My stats / achievements / Daily (you + 3 Medium, seeded computers); guided first game (10 steps) + rules sheet; Undo vs computers; end-of-game Replay; computer cat faces with moods; boom / defuse moment; home-screen app with offline play; replay arrows drawn (not emoji); replay stepping no longer eats quick taps.
- **Verified:** `npm test` 63/63 (new `ai.test.js` saw "top share 1" on old code; `profile.test.js` failed 3/7 on mutated result/replay code); ladder 2,000 games per pairing (Hard–Medium 74.1%, Medium–Easy 91.6%, Hard vs 3 Medium 39.3% ≈ 66% head-to-head); `tests/improve-ui.mjs` ALL PASS at 393×659, 320×568, 659×393 (WebKit) and 1280×800 (Chromium); `node tools/pwa-check.mjs` 18/18.
- **Open:** Tim's calls (achievement names, Daily lineup, faces, moment look, Undo placement); online turn timer parked; real iPhone.

## 2026-10-28 — wave 3 (builder agent)
- **Asked (manager):** Tim: "Go ahead and go through each project adding features or changing things that you think should be changed ... links to youtube videos ... adding variations like common house rules ... more cards ... making the layout better on iphone ... Just make the games better."
- **Built:** Rules sheet Videos tab (5 checked links); phone-sideways empty strip removed; optional Streaking pack (15 cards, 9 new kinds) across engine, odds, all three computer levels, online masking, Undo/replay/save, card art, sounds and coach line. A blind-hand "Play a random card" button wrapped so Draw stays on screen at 320 and sideways. House rules: none added (no reliable common one beyond attack stacking). Remember-last-setup, speed and sound already existed.
- **Verified:** `npm test` 91/91; new tests failed first on main (streak 15/16, odds 3, AI 3, online 1); ladders in node (streak 1000 games, base 2000 unchanged); WebKit/Chromium screenshots of base, blind, Alter 5x and Garbage sheets at 393, 320, 659×393, 568×320, 1280, 1440: no sideways scroll, no console errors (scratch `sk/shots-streak/`). Live at 923d3f2.
- **Open:** Tim's calls on the streak rulings and looks (see Decisions); Table tab without streak; real iPhone.

## 2026-10-28 — kit sweep (builder b1): `_coach` 1.2.0 offer `place:'auto'` avoiding Deal, overrides dropped, `_pwa` 1.4.0 build 14; offer 0 px overlap at 3 sizes, settings 320 ok, npm 91/91, pwa-check 18/18; live 971dca8.

## 2026-11-27 — fit pass (builder)
- **Asked:** Tim: "make sure that the user can actually see the full screen and everything" across every game (spacing/sizing only).
- **Found (new `tests/fit-ui.mjs`, Party 10 with 12-letter names, 14-card hand, See the Future + Favor sheets, 5 sizes):** crowded seats showed 0 letters of each name on phones and 4 on 1280/sideways; 1440 Party 10 ran seats off screen; Cards/Menu 34 px; sideways counts 11.5 px. Held-card names and sheets were already fine (≥ 10.5 px).
- **Built:** two-row seats when crowded (phone face beside backs; ≤360 px face + count only), laptop crowd threshold 120 px, 36 px small buttons, 12 px sideways counts; build 16.
- **Verified:** fit-ui failed 18 checks on the old code, 155/155 after; npm test 91/91 (edge test line failed on the old guards); improve-ui ALL PASS; pwa-check 18/18. Live d4d73dc.
- **Open:** real iPhone; the two-row/face-move looks are Tim's to change.

## 2027-01-01 — shared kits e980ca45 / 2.5.2 / 1.0.4 (kit rollout builder, pwa 29)
- Kits copied, imports tagged, Back stops a join in progress, no message for a join that was left. Verified on the emulators in WebKit (join and leave with the host away, Back while joining, reload without internet, host reload after a friend's move) + `node --test`. The `start-screen` branch wasn't touched.
