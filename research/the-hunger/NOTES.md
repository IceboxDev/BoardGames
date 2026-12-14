# The Hunger — AI bench notes

> Paths in launch scripts under `runs/` written before 2026-12-12 use the old locations: `scratch/hunger-lilith/` is now `data/lilith/`, `scratch/hunger-value/` is `data/value/`, `scratch/bench/hunger/` is this folder (its caches moved to `scratch/cache/the-hunger/`).

Harness: `pnpm --filter @boardgames/core bench:hunger -- <candidate> <baseline> --tables 2,4,6 --deals N [--offset K] [--strigoi '{json}']`.
Each deal: candidate in seat `deal % n` vs baselines, AND the same deal with baselines in every seat;
"paired Δ" = candidate's result in that chair minus the baseline's in the same chair and cards.
Deals 0..119 were used while tuning; `--offset 1000` is the untouched holdout.

## 2026-09-26 — S0–S2

- Sanity: heuristic-v1 vs itself → paired Δ exactly 0.
- Engine: `applyUnchecked` + `search/clone.ts` 6–12 µs/apply vs 95–160 µs `applyActionPure` (15–20×).
  Rollout cost was dominated by the heuristic, and within it by `cardDef` (36 % self time: string slice
  per call) → memoised by physical id: 12.4 → 6.5 ms per 4p rollout. Mission-context memo: identical
  results (hash over 40 games), small gain.

| run | table | win | baseline seat | paired Δwin | Δscore | survival (base) | ms mean / p95 |
|---|---|---|---|---|---|---|---|
| s2-r32 (win-only utility, 1 sample/arm cuts) | 2p | 23.9 % | 56.5 % | −32.6 ± 10.3 | −18.3 | 63 % (98 %) | 221 / 786 |
| s2-r32 | 4p | 52.2 % | 19.6 % | +32.6 ± 8.8 | +7.1 | 89 % (89 %) | 566 / 1836 |
| s2-r64-u2 (blended utility, ≥4/arm) | 2p | 69.6 % | 56.5 % | +13.0 ± 10.6 | +7.5 | 87 % (98 %) | 555 / 1811 |
| s2-r64-u2 | 4p | 87.0 % | 19.6 % | +67.4 ± 7.0 | +30.1 | 93.5 % (89 %) | 1243 / 4023 |
| s2-2p-r128 (120 deals) | 2p | 72.5 % [63.9, 79.7] | 53.3 % | +19.2 ± 6.2 | +8.9 ± 1.9 | 93.3 % (90 %) | 886 / 2595 |
| **s2-default-246 HOLDOUT** (96 rollouts, deals 1000+, 100 each) | 2p | 76.0 % [66.8, 83.3] | 54.0 % | +22.0 ± 6.8 | +10.4 ± 2.0 | 88 % (95 %) | 194 / 570 |
| holdout | 4p | 81.0 % [72.2, 87.5] | 28.0 % | +53.0 ± 5.9 | +20.5 ± 1.9 | 95 % (93 %) | 469 / 1360 |
| holdout | 6p | 85.0 % [76.7, 90.7] | 13.0 % | +72.0 ± 4.7 | +30.1 ± 1.9 | 97 % (94 %) | 828 / 2338 |

S2 gates (1v1 ≥ 65 %, 1-vs-3 ≥ 45 %): passed on the holdout. Survival ≥ 97 % not met at 2p (see the note below — both-burnt games).

Lessons:
- Pure win utility at 2p: a burnt loss and a living loss tie, so noisy "behind" estimates bred
  reckless lines. Blend: 0.5 win + 0.2 placement + 0.2 sigmoid(margin/8) + 0.1 survived.
- Sequential halving must give every arm several samples before the first cut (`minPerArm` 4).
- "Survival" at 2p over-counts losses: both Vampires burnt → the higher score still wins (deal 0: burnt, won 79–53,
  Spicy cards forced the moves toward a Well).

## Next (plan S3–S5)
- S3 Vrykolakas: turn-plan macro actions + Gumbel root + opponent top-k, truncated rollouts with an eval.
- S4 C++ engine + parity; S5 nets by expert iteration (gate against S3 at equal time).

## 2026-09-27 — Dracula (D0–D2)

Harness: C++ `hg duel` (exact TS parity: reproduces the TS holdout bench digit for digit, 2–5 s instead of
minutes), all-baseline games cached in `scratch/cache/the-hunger/cpp/`. Baseline = Strigoi at its LIVE-equivalent
rollout count (what 1.2 s buys in TS on this machine, mid-game average): 2p 980 · 3p 931 · 4p 690 · 5p 607 · 6p 418.

Findings, in order:
1. Strigoi@96 is NOISE-limited: Strigoi@384 vs @96 → +18.8 (2p) / +39.1 (4p). At live-equivalent counts the gain
   from sheer volume shrinks: @8000 vs live → +10.4 ± 6.9 (2p), +6.2 ± 7.1 (4p). Bias now dominates.
2. TS own-turn ISMCTS at 96 sims: −35 / −13 (tree spreads thin, expansion follows bad continuations).
3. Value net (3M Nosferatu self-play positions, 347 view-only features, 256-128 MLP, R² util 0.22) used greedily
   over afterstates: −39 (2p) vs Strigoi, WORSE than Nosferatu, 4p survival 58 %. Argmax over a weak net exploits
   its errors. Removed; data/feature/training infra kept (search/features.ts, gen-value.ts, scripts/hunger-train).
4. C++ port (exact parity, 0.22 ms/4p playout native, 0.28 wasm, ~20× TS) + whole-turn plan arms:

| 4p, 300 deals (offset 2000), Dracula 4000 rollouts vs Strigoi@690 | win | same chair | paired Δwin | Δscore | survival |
|---|---|---|---|---|---|
| plain (more rollouts only) | 38.7 % | 26.0 % | +12.7 ± 3.7 | +3.86 | 94.0 % |
| + turnPlans | 46.5 % | 26.0 % | +20.5 ± 3.9 | +6.17 | 91.0 % |
| **+ turnPlans + tierMargin (default)** | **48.3 %** | 26.0 % | **+22.3 ± 3.8** | +5.96 | 95.3 % |

Gates (default Dracula @4000 — conservative: wasm affords ~8–18k in 1.2 s — vs live-equivalent Strigoi, 300 deals):
| table | win | same chair | paired Δwin | Δscore | survival (base) |
|---|---|---|---|---|---|
| 2p | 72.3 % | 51.2 % | +21.2 ± 3.7 | +5.41 | 93.7 % (92.7 %) |
| 3p | 51.7 % | 36.7 % | +15.0 ± 3.8 | +4.52 | 94.3 % (89.0 %) |
| 4p | 48.3 % | 26.0 % | +22.3 ± 3.8 | +5.96 | 95.3 % (88.3 %) |
| 5p | 37.3 % | 19.7 % | +17.7 ± 3.4 | +5.89 | 93.7 % (90.7 %) |
| 6p | 39.0 % | 14.3 % | +24.7 ± 3.2 | +8.51 | 93.7 % (90.7 %) |

All five pass (paired Δ lower 95 % bound > 0, win > 1/N + 3 pp, survival ≥ baseline). Not yet run: the N−1-Draculas-vs-1-Strigoi
layout and robustness vs Strigoi at 2× budget. Next levers: tune Nosferatu (the rollout policy) for search strength (CMA-ES),
a distilled Strigoi opponent model, value net as a playout-truncation aid (not greedy).

## 2026-09-29 — Dracula burnt in a live game (both bots, 3p Elder, seed 1037098079)

Rebuilt the prod replay action-by-action (engine from the seed, DFS over legal actions matching the stored
log; Mission keeps steered by the final breakdown + later Instants) and probed each AI decision with
`hg probe <canonical-state-file> <spec>` (prints every plan's utility and survival rate).
Turn 14, seat 2 on mountains-3 with 6 Speed (Cemetery 3 away) chose "step onto mountains-4, push seat 1, hunt":
its playouts rated that 100 % survival / u 0.96, because playout rivals are Nosferatu, who never walks onto
a rival to push. Turn 15, seat 1 (doomed, Cemetery 5 away) did exactly that — survivors outrank the burnt,
so dragging a rival down is its best move — and seat 2 burnt too. The cached cpp-cache baselines predated
the rules merge (37b809a) and were moved to cpp-cache-pre-merge/.

Fixes (C++ only — Dracula has no TS twin, parity untouched):
- `rivals`: playout rival model = Nosferatu + (last turn, no safe space reachable → move onto a rival) +
  (late pushes maximise the victim's distance to the nearest safe space, Cemetery included).
- `survival`: utility = (1 − w)·tier utility + w·survived.
- New CLI probes: `hg burns` (trace the last turns of every burnt candidate), `hg explain` (arm tables along
  one bench deal), `hg probe` (arm table on a canonical-state file).

Burn traces (w = 0.5, 3p): most remaining burns are forced — a Spicy Human drags the Vampire to the Mountains
Well (mountains-5, 5 from safety), Confuse throws it out of the Cemetery, or a rival's push.

200 deals, offset 3000, 1vN vs live-equivalent Strigoi (post-merge rules; ± = 1 s.e.):
| table | w=0 (old default) | w=30 | w=50 | rivals | **rivals + w=30 (new default)** |
|---|---|---|---|---|---|
| 2p | +27.5 / 93.5 % | +26.5 / 95.0 % | +16.5 / 99.5 % | +27.0 / 94.0 % | +24.5 ± 4.9 / 94.0 % |
| 3p | +12.0 / 90.0 % | +10.0 / 93.5 % | +7.5 / 95.5 % | +10.5 / 89.0 % | +9.8 ± 5.0 / 94.5 % |
| 4p | +21.5 / 92.0 % | +22.2 / 95.5 % | +18.5 / 96.0 % | +22.0 / 92.5 % | +21.0 ± 4.6 / 93.5 % |
| 5p | +20.5 / 92.5 % | | | +19.5 / 96.5 % | +24.5 ± 4.5 / 93.5 % |
| 6p | +30.0 / 87.5 % | | | +31.0 / 91.5 % | +32.0 ± 4.1 / 95.5 % |

New default (C++ `DraculaConfig`, so the wasm/live bot too): `rivals` on, `survival` 0.3 — strength vs Strigoi unchanged
within noise at every table, survival up at 3–6p. On the live game's turn-14 position it now walks home (`move castle 6`).

All-Dracula 3p (120 deals, offset 5000): 10 burnt seats before and after the change — the remaining burns are
priced gambles (search estimated 90–97 % survival a few turns out; Spicy → Mountains Well, Confuse, pushes),
not model errors. Raising `survival` further (0.5) trades ~10 points of 2p strength for ~99 % 2p survival.

## 2026-09-29 — Gen-3 "Lilith", M0 (plan: ~/.claude/plans/splendid-yawning-goblet.md)

Rules transcription now lives in packages/core/src/games/the-hunger/RULES.md.

Tools: `hg behave` (behaviour report; src/behave.cpp), `scripts … hunger-replay.ts` (prod replay → actions via
core replay.ts, behaviour.json, decision positions for `hg probe`), Carmilla (src/carmilla.cpp, scripted expert).

Behaviour, 3p Elder (1 candidate vs 2 baseline), per game:
| | Nosferatu | Dracula (vs Nos) | Carmilla (vs Nos) | Carmilla (vs 2 Dracula@1500) | user, game 34 |
|---|---|---|---|---|---|
| win share | 36.7 % | 100 % | 45.7 % | 4.4 % | won (all burnt) |
| survived | 95 % | 100 % | 76 % | 46 % | burnt |
| Rose / Labyrinth | 0 / 0 | 0 / 0 | 1.7 % | 0 | Rose turn 8 |
| Tavern reached | 33 % | 7 % | 79 % | 83 % | turn 3, 3 cards |
| Forest turns | 0 % | 0 % | 0.2 % | 0 % | yes |
| furthest from Castle | 15 | 15 | 21 | 21 | 35 |

Findings:
- Dracula = tactically strong, strategically blind (never Forest/Labyrinth/Rose/Tavern), exactly the user's list.
- A hand-written strategist (Carmilla) beats Nosferatu but is crushed by Dracula (4 %): scripts can't replace search.
- Dracula with Carmilla playing its own future turns: −5.3 ± 5.5 vs plain Dracula (no help): the playout policy
  can't be fixed by hand; the evaluation must be learned.
- Game 34: the user burnt too (plains-30); one surviving Dracula would have won with 62 — the deep Rose line is
  high-variance, not free.

## 2026-09-30 — what finally beats Dracula: a competent imagined plan (the Rose run)

Dead ends (3p, 200 deals, offset 5_000_000, vs default Dracula; paired Δwin):
- Lilith (NN value + one-turn plan search, 8 expert-iteration generations): best net 1.5 % wins, −29.0 ± 3.4.
  Value net winner accuracy ~44 %; one-turn lookahead on it cannot beat thousands of full playouts.
- Linear learned playout policy (72 features, imitation of Dracula@600, 145k decisions; 48.4 % vs Nosferatu's
  47.3 % agreement): −7.0 ± 4.5 (and 2× slower).
- Goal portfolio with crude executors (Nosferatu pulled to Forest / Rose / Tavern): equal cost −9.0 ± 4.0, 4× cost −1.0 ± 4.3.

The user's winning games vs 2 Draculas (staging 29, 32; prod 34) share one plan: race out turns 1–7 (big
turn-1 move, Chests — Parasol, +2 Speed, +Hunt — Powers, Tavern, little Human hunting), Rose at the
Labyrinth ~turn 7, hunt the Forest (+2/Human), run home on the fast deck with Speed tokens and the Parasol's
turn 16. Night points 62–100 vs the Draculas' 39–62.

`runner` (src/runner.cpp) scripts that plan: vs 2 Nosferatu 57 % wins, Rose 99.7 %; vs 2 Dracula 15 % wins,
score 79 vs 81 but 31 % burnt (execution, not strategy).

**Dracula + the Rose run as its imagined self's alternative** (`dracula:goals=16`: each plan played out by
Nosferatu AND by the Rose run in the same worlds, scored by the better):
| 3p vs Dracula | win | same chair | paired Δwin | Δscore | survival |
|---|---|---|---|---|---|
| goals=16, rollouts=2000 (equal cost) | 47.0 % | 30.5 % | +16.5 ± 4.6 | +9.16 | 90.5 % (89.5) |
| goals=16, rollouts=4000 (2× cost) | 54.5 % | 30.5 % | +24.0 ± 4.7 | +10.76 | 96.0 % (89.5) |

Lesson: a search can only value a strategy as well as its imagined self executes it. Gates at 2/4/5/6p running
(research/the-hunger/data/lilith/gates/, logs in runs/lilith/gates/).

## 2026-10-02 — Lilith beats Dracula at every table size (rules from aec6088: spaces need a move)

Big tables: the Rose run stopped paying at 5–6p. A 14-number plan executor (src/exec.cpp) was optimised per table
size by CMA-ES (train/exec_opt.py; fitness = win share as 1 seat among Dracula@100/maxPlans 24, 100 fixed deals):
5p 38.0 % / 6p 46.3 % on 300 held-out deals vs 19.3 % / 17.7 % for the Rose run. Inside Lilith it still did nothing
(−1.0, −3.0 with a commitment bias) until the root cause turned up: Dracula's plan list is Nosferatu-first and capped
at 256, so at big tables the imagined plan's own moves were never candidates. `goalArms`: each goal adds its own
line for this turn as a plan.

Final gates — Lilith (goalArms, follow, 8000; 2–4p goals=16 Rose run, 5–6p goals=64 + the optimised plan) vs
Dracula, 200 held-out deals each (offset 5_000_000, fresh baselines):
| table | win | same chair | paired Δwin | Δscore | survival (base) |
|---|---|---|---|---|---|
| 2p | 71.5 % | 52.0 % | +19.5 ± 4.5 | +16.9 | 92.5 % (88.5) |
| 3p | 76.0 % | 36.5 % | +39.5 ± 4.6 | +17.7 | 97.5 % (90.0) |
| 4p | 76.0 % | 24.5 % | +51.5 ± 4.4 | +22.1 | 96.0 % (92.0) |
| 5p | 62.5 % | 18.5 % | +44.0 ± 4.2 | +16.6 | 97.0 % (87.5) |
| 6p | 60.5 % | 18.0 % | +42.5 ± 4.6 | +15.5 | 96.5 % (90.5) |
Live path checked: TS→wasm Lilith picks equal native `hg` picks at 12/12 5p decisions (2/12 differ without the plan).
