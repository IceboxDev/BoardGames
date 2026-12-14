# Kami plan — execution log (2026-09-13)

> Paths in launch scripts under `runs/` written before 2026-12-12 use the old locations: `scratch/value/` is now `data/value/`, `scratch/policy/` is `data/policy/`, `scratch/bench/` is `runs/bench/`, `scratch/bench/kami/` and `scratch/bench/p0/` are `runs/kami/` and `runs/p0/`.

## Phase 0.1 leverage (mirrored pairs, 200 ms, vs Shōgun; paired Δ in win-share points)
- 5p: random tricks + Shōgun rewards −34.0 ± 6.2; Daimyō tricks + Shōgun rewards −37.3 ± 6.0; Shōgun tricks + greedy rewards −23.5 ± 6.1;
  Tenka tricks + greedy rewards −25.0 ± 6.6 (Tenka tricks ≈ Shōgun tricks at 5p); **Tenka with rewardsSearch:true 56.8 % [53.3, 60.1]
  (unpaired 800 — the arm started during a git stash of bench.ts) → the first 5p gain ever measured: the rewards phase had headroom.**
- 3p: random tricks −53.0 ± 5.8; Daimyō tricks −37.3 ± 6.0; greedy rewards −15.5 ± 6.4.
- Both phases carry large leverage; trick play more. Track A and Track B both live.

## Phase 0.2 leaf fidelity (500 5p games, mixed population, 8 counterfactual rewards phases per round; held out by game)
- Tier table vs realized post-rewards Δstanding: R² −0.12 (corr 0.68); rounds 1–3 0.35 (corr 0.83), 4–5 0.03, 6–8 −1.17 (corr 0.62)
  → right direction, badly mis-scaled, worst late. Linear residual ridge: held-out R² 0.51 → combined ≈ 0.45.
- Cell net (206→64→32→1, residual on the greedy cell, 30 epochs, 162k instances): held-out R² 0.66–0.68 (rmse 2.81 → 1.51);
  r1-3 0.75, r4-5 0.71, r6-8 0.49. Cost 1.6 ms per decision (warm).

## Phase 0.3 objective (5p)
- Sign agreement Δstanding vs Δlogit P(win) = 85.2 % (< 95 %). Logistic weights: gap 0.041, cubeGap 0.24 (!), roundsLeft −0.15,
  Emperor +1.57 → cubes on the map predict winning ~6× more per unit than the objective's 0.02/cube credits. Future head to train on placement.
- Fidelity by table size (same diagnostic): 2p R² 0.97 (corr 0.99), 3p 0.61 (corr 0.87; rounds 6-8 0.45), 5p −0.12. Sign agreement with
  P(win): 2p 99.9 %, 3p 97.3 %, 5p 85.2 %. The additive greedy leaf is near-exact at two seats and broken at five.
- 3p rewardsSearch:true vs Shōgun 50.5/39.8 (paired +10.7) = plain Tenka's 3p number → the rewards-search gain is 5p-specific.
- 3p leverage: Tenka tricks + greedy rewards −7.3 ± 6.4.

## Track B1 replication / Track A 2a (mirrored, 800 games, load ≈ 60)
- 5p rewardsSearch:true vs Shōgun (mirrored): 54.3 % [50.8, 57.7], paired +8.5 ± 6.7 → replicates (pooled ≈ 55.5 %).
- 5p leaf:vround (learned cells, R² −0.12 → 0.66) vs tenka-prev: 51.1/48.9, paired +2.3 ± 6.1 → fidelity does not convert:
  trick decisions hinge on which tier thresholds move, which the table gets right in direction; its scale errors cancel within a decision.
- 5p rewardsSearch vs tenka-prev (mirrored): 53.9/46.1, paired +7.8 ± 6.6 → third positive run; the plan's paired gate (+4, CI > 0) passes.
- 5p leaf:vround + rewardsSearch vs tenka-prev: 53.9/46.1, paired +7.8 ± 6.6 → the learned leaf adds nothing on top of the rewards search.
- Ship wiring done: `kami` id (Tenka + rewardsSearch), DEFAULT_STRATEGY, SetupScreen "Master" tier, room fallback, bench `kami`/`kami-prev`/`--kami`. Commits 06f68c3, a06f2a3 (local).

## 2026-09-14
- Rewards search width 8 @ 300 ms vs Tenka (5p, mirrored 800): 56.4/43.6, paired +12.8 ± 6.5 (width 4 +4.3, width 6 @150 +7.8) → Kami = width 8 / 300 ms.
- leaf:vround vs Shōgun 5p: 52.0/48.0, paired +4.0 ± 6.6 (consistent with +2.3 vs Tenka; small).
- Phase 2b V_board (194→64→32→2 and 128→64, 135k boards from 3000 games, held out by game): final-gap head R² 0.09 (rounds 1–5 ≈ 0,
  6–8 0.12), win head log-loss 0.48–0.53 vs marginal 0.50; the same net fits the CURRENT gap at R² 0.94 → the board does not carry
  the outcome (deal luck dominates). Dead end, as the 2026-09-07 linear evaluator (R² 0.18) already said. Not used.
- Phase 3 expected-tier net (455→64→25, 262k plies, 20 epochs): held-out nll 0.478, top-1 79.7 % vs "current tier" 52.3 % and
  marginal 59.0 %.
- Ship gates (Kami = Tenka + rewardsSearch width 8 @ 300 ms; mirrored): 5p vs Shōgun 55.0 % (+10.0 ± 6.4, latency p95 200.6);
  5p vs Tenka 53.9/46.1 (+7.8 ± 6.3); 3p vs Tenka 48.5/42.5 (+6.0 ± 5.5, draws 54); 3p vs Shōgun 55.3/37.5 (+17.8 ± 5.5);
  2p vs Tenka 50.0/48.5 (+1.5 ± 5.0); 2p vs Shōgun 61.0 % (+24.3); 2p vs Daimyō 91.0 %. ALL PASS.
- Phase 3 expected-tier net as the leaf (truncatePlies 0, 4× deals) vs Kami config: 46.5/53.5, paired −7.0 ± 6.5 → WORSE than playouts.
- Expected-tier net after 5 playout plies: 47.9/52.1, paired −4.3 ± 6.0 → Phase 3 closed (a learned round predictor does not beat
  playing the deal out); Phase 4 (PUCT over it) not attempted. 3p net trained (top-1 71.7 %) but not benched.
- rewardsCubeWeight (both arms Kami config): 0.3 → 52.1/47.9, paired +4.3 ± 6.3 (borderline; replicate); 1.0 → 43.1/56.9, −13.8 ± 6.2 (worse).
- playoutTemperature 1 (ε 0) on Kami config, 5p: 52.9/47.1, paired +5.8 ± 6.4 → borderline; replicate.
- 3p leaf:vround (cells R² 0.59→0.84) vs Tenka: 48.3/42.7, paired +5.7 ± 5.8 → small positive, like 5p (+2.3, +4.0).
- 3p playoutTemperature 1 (ε 0) vs Tenka: 46.2/45.2, paired +1.0 ± 5.9 → null at 3p.
- rewardsCubeWeight 0.3 replication (offset 1000): 48.6/51.4, paired −2.8 ± 6.2 → pooled ≈ +0.8: null. Dropped.
- playoutTemperature 1 replication (offset 3000): 50.9/49.1, paired +1.8 ± 6.4 → pooled with +5.8 ≈ +3.8 (weak). Decided by the stacked arm.
- Stacked (leaf:vround + playoutTemperature 1) on Kami, 5p (offset 5000): 50.2/49.8, paired +0.5 ± 6.0 → null. Kami ships as the
  rewards-phase search alone (width 8 / 300 ms).
- Stacked at 3p (offset 5000): 47.0/45.3, paired +1.7 ± 5.6 → null. 2p: see below. FINAL: Kami = Tenka + rewards max^n width 8 / 300 ms.
2p 400 games: tenka 47.5% [42.7%, 52.4%] · tenka-prev 50.2% [45.4%, 55.1%] · draws 9 · Δscore A−B -0.28 · paired A−B -2.8 ± 5.6 pts (200 pairs)

---

# Sensō posterior-sampling plan — execution log (2026-09-13)

## Phase 0
- ESS (weighted, live τ=3 floor 0.1, 200 ms, 10 self-play games): 2p med 981/1543 deals (p10 273);
  3p med 522/1186 (p10 158, round 8 med 255); 5p med 365/990 (p10 144, round 8 med 282, plies≥40 med 471).
  → NO collapse at the live likelihood; the plan's diagnosis (single digits at 5p) was wrong.
- Sharp likelihood (τ=1 floor 0.02): 3p med 235 (round 8 med 42, p10 7.6); 5p med 74 (p10 14, round 5 med 29).
  → collapse only when the likelihood is sharp; the live τ=3 keeps ESS high by flattening it.
- mcmc sampler (live likelihood): 3p 788 deals/decision (weighted 1186), accept 0.71; 5p 830 (weighted 990), accept 0.69,
  distinct 751, seed 6 ms med / 13 ms p90 → ≤20 % fewer deals as predicted, ESS = deals.
- Cheat ceilings (true hands, 200 ms, vs Shōgun): 3p learned+ε0.3 56.0 vs 36.0 (draws 16) [honest 50.5/40.0 → +6 headroom];
  5p learned+ε0.3 46.7 % [40.5, 53.0]; 5p daimyo+ε0.3 47.1 %; (exact leaf: pending) → below parity: at 5p a single known
  world judged by these playouts is WORSE than averaging deals — the 2p "cheat=28 %" pathology; cheat cannot bound inference at 5p.
- 5p clone parity on the corrected solver: rootSolvePlies 8 → 47.5 % [41.3, 53.8] (Δscore +0.03); rootSolvePlies 0 → 47.9 %.
  Residual ≈ −2..−4 persists (pooled with 2026-09-07 runs ≈ 46 %). fastPickPlay == engine Daimyō on 44 497 decisions (0 mismatches; now a test).
  Candidate cause: strength tie-break 1e-4 on the MEAN (Shōgun: 1e-4 on a SUM of 24 → 4e-6 on the mean) overrides the 0.001/trick leaf tie-break. A/B queued (phase1b).

## Phase 1 (mcmc vs weighted, tenka vs tenka-prev, 200 ms, 12 workers, under shared load)
- 3p mcmc τ3: 46.0 vs 45.0 (draws 18) → null.
- 3p mcmc τ1 floor 0.02: 44.0 vs 49.5 → sharper hurts.
- 3p weighted τ1 floor 0.02: 39.5 vs 52.5 (−13) → the sampler rescues ~7 of the 13 points a sharp likelihood costs the weighted
  estimator (mcmc sharp −5.5), but the sharp likelihood is net harmful at 3p with the current opponent model.
- mcmc sharp mixing (3p diag, under load): 543 deals med, distinct 456, accept 0.54 → not a mixing failure.
- 5p cheat + exact leaf: 44.2 % (worse than tier 46.7 %).

## Phase 2 (per-table nets, hidden 32)
- Data: Shōgun 3p 82.7k rows (5 files), 5p 71.7k; Daimyō 5p 60.6k, Warlord 3p 33.7k / 5p 48.0k (+ existing daimyo-3p 25.3k).
- Fresh-game held-out (30 Shōgun 3p games, 20 5p games; 40/30 Daimyō, 40/30 Warlord):
  playout shared→per-table: 3p top-1 63.0→64.8 (nll 0.948→0.918), 5p 67.7→69.3 (0.834→0.799).
  opponent on population rows: 3p 80.6→82.0 (0.570→0.521), 5p 73.8→84.4 (0.676→0.441).
  opponent on Shōgun rows only: 3p 54.1→57.1 (1.185→1.126), 5p 66.1→64.0 (0.885→0.955) ← the 5p population refit
  leans towards the heuristic styles (61k Daimyō + 48k Warlord rows vs 72k Shōgun).
- 3p mcmc τ1.5 floor 0.05: 40.0 vs 49.5 (draws 21) → sharper hurts.
- 5p mcmc τ3 (live): 52.5 vs 47.5 (Δscore +0.10) → +5, replication queued (phase1d).
- 5p mcmc τ1 f0.02: 46.7 vs 53.3; 5p weighted τ1 f0.02: 42.5 vs 57.5 → sampler rescues ~8 of 15 points, sharpness itself hurts.
- 5p leaf exact vs tier: 40.8 vs 59.2 (−18) → the plan's "exact leaf at 5p" note is refuted; additive tier table is far better.
- strengthTiebreak 4e-6 (Shōgun's effective magnitude): 5p clone vs Shōgun 47.1 (unchanged); 5p full 46.3 vs 53.8; 2p 47.0 vs 52.3 → keep 1e-4 (a STRONGER cheap-card preference may even help; 3e-4 queued).
- 5p mcmc τ3 replication: 45.4 vs 54.6 (Δscore −0.15) → the +5 did not replicate; pooled ≈ 49 % → null (as the ESS diagnosis predicted).
- 5p mcmc τ1.5 f0.05: 44.2 vs 55.8 → sharper hurts.
- 2p mcmc (min 2) τ3: 49.0 vs 48.3 (draws 11) → no regression, no gain.
- 3p strengthTiebreak 4e-6: 45.5 vs 43.5 → null.
- 5p clone, iteration-capped (~24–48 deals like Shōgun): 50.0 % vs Shōgun (time-budgeted clone with ~1000 deals: 47.1–47.9 %)
  → at 5p more deals under a deterministic Daimyō opponent model do not help (bias > variance).
- 5p playoutModel per-table: 51.7 vs 48.3 (Δscore −0.12) → noise-level.
- 5p opponentModel per-table (population refit): 44.2 vs 55.8 → hurts (worse Shōgun likelihood, see fresh-row eval).
- 5p mcmc vs Shōgun: 50.8 % [44.5, 57.1] (Δscore +0.15) → parity, same as weighted.
- 2p mcmc (min 2) τ1 f0.02: 50.5 vs 48.0 (draws 6) → sharp is neutral at 2p (one opponent: the likelihood is well specified).
- 5p per-table both nets: 49.6 vs 50.4 → null. 5p opponent=playout(per-table): 47.5 vs 52.5 → null. + mcmc: 47.1 vs 52.9 → null.
- 3p playout per-table: 44.0 vs 43.5 (draws 25) → null. 3p opponent per-table (population): 45.5 vs 46.5 → null.
- 3p opponent=playout(per-table) + playout per-table: 49.0 vs 41.5 (draws 19) → +7.5, replication/isolation queued (phase1h).
- 3p opponent=playout(per-table) replication: 46.0 vs 47.5 → the +7.5 did NOT replicate (null). Shared playout as opponent: 41.5 vs 47.0.
- strengthTiebreak 3e-4: 2p 49.3 vs 47.5, 5p 45.4 vs 54.6 → keep 1e-4.

## Final regression gate (defaults unchanged, new code path: revealed-void replay, exact deal fallback) — 2026-09-13 04:05
- 2p vs Shōgun 61.8 % [56.9, 66.4] (Δscore +2.26) — PASS (≥ 58; history 60.5–61.3).
- 2p vs Daimyō 91.0 % [86.2, 94.2] — PASS (≥ 87; history 88.0).
- 5p vs Shōgun 45.8 % [39.6, 52.2] (Δscore +0.05) — parity as before (history 49.2 [42.9, 55.5]; mcmc arm 50.8).
- 3p vs Shōgun 50.5 vs 40.0 (draws 19) — identical to the 2026-09-07 number.
- ε 0.5 (vs ε 0.3 defaults): 5p 46.7 vs 53.3, 3p 47.0 vs 46.0 → null; keep 0.3.
- inferenceVoids "root" (pre-change replay under the root's final mask) vs "revealed" (new default): 5p 44.2/55.8, 2p 47.8/50.0,
  3p 44.5/45.0 → the faithful replay is never worse; default stays "revealed".
