# 7 Wonders — Architect (heuristic) bench notes

Bench: `pnpm --filter @boardgames/core exec tsx src/games/7-wonders/ai/heuristic/bench.ts
--a heuristic --b <random|greedy|heuristic> --players N --games D [--seed S] [--w 'k=v;k=v']`.
Each deal is played twice with seats swapped; Δ = paired mean seat-score difference (a − b)
with its 95% half-width. "greedy" = build the first affordable card, else a stage, else sell
(the 2026-12-02 review's script, which beat the old Random-only ladder 47–27–19).

## Tuning (2026-12-02), variant vs the then-default, 30 deals = 60 games

| Variant | Players | Δ (a − default) | Kept |
|---|---|---|---|
| buildRate 0.6 → 1 | 3 | +5.46 ± 2.52 | — |
| impossibleVP 2.5 → 4 | 3 | +3.43 ± 2.57 | — |
| buildRate 1.5 | 3 | +9.11 ± 1.91 | — |
| buildRate 1 + impossibleVP 4 | 3 | +10.13 ± 2.33 | — |
| buildRate 1.5 + impossibleVP 4 | 3 | +7.13 ± 1.93 | — |
| buildRate 2 + impossibleVP 4 | 3 | +5.74 ± 2.39 | — |
| buildRate 2.5 + impossibleVP 5 | 3 | +4.63 ± 2.62 | — |
| → default buildRate 1.25, impossibleVP 4; old values vs it | 5 | −5.44 ± 1.93 | ✓ |
| pSci 0.5 → 0.8 | 3 | −0.62 ± 2.58 | no |
| pSci 0.25 | 3 | −0.10 ± 2.43 | no |
| denial halved | 3 | +0.86 ± 2.54 | no |
| liquidity off | 3 | +0.68 ± 2.39 | no |
| pChain 0.45 → 0.8 | 3 | −3.33 ± 2.25 | no |
| pChain 0.2 | 3 / 5 | +2.55 ± 1.80 / +2.83 ± 1.66 | — |
| pChain 0.1 | 3 | +3.91 ± 1.67 | ✓ |
| tauNow 0.75→0.5, tauPerPick 0.35→0.2 | 3 / 5 | +1.93 ± 2.42 / +2.02 ± 1.40 | ✓ |
| tauPerAge 2 → 3.5 | 3 | −1.55 ± 2.42 | no |
| old (pChain .45, tau .75/.35) vs new | 3 | −5.80 ± 1.83 | ✓ confirms |
| pChain 0 (chains off) | 3 / 4 / 5 (seeds 1000) | +2.27 ± 2.06, +0.15 ± 2.00, +0.79 ± 1.70, −1.24 ± 2.05 | no (null) |
| stageWeight 0.5 | 5 | +0.50 ± 1.72 | no |
| buildRate 1 / 1.6 | 4 | −0.55 ± 2.18 / +0.39 ± 1.96 | no (optimum) |
| feeding off | 4 | −1.63 ± 2.15 | no |

## Absolute strength (tuned defaults, seed 2000, 50 deals = 100 games)

| Opponent | Players | Δ score | Architect seat wins |
|---|---|---|---|
| greedy | 3 | +19.43 ± 1.91 | 97 % |
| greedy | 4 | +17.36 ± 1.53 | 98 % |
| greedy | 5 | +19.80 ± 1.41 | 100 % |
| greedy | 7 (20 deals) | +21.15 ± 2.10 | 97.5 % |
| random | 3 | +37.88 ± 1.68 | 100 % |
| random | 5 | +34.63 ± 1.37 | 100 % |

Decision time (laptop, three benches in parallel): p50 ≈ 1 ms, p95 ≈ 15–20 ms, max ≈ 60 ms
(first decisions, JIT). Alone at 5–7p: p95 ≈ 11 ms.

## Known limits / next levers

- The economy term prices an "average" future card, so a city with no production and empty
  neighbours over-values double-production cards (it took Sawmill over a free Aqueduct in a
  hand-built Age II city with no goods). Real positions don't look like that; a better model
  would price the cards a city would actually choose (e.g. the cheapest k of the basket).
- No look-ahead at what neighbours will take; denial is one ply (the next city only).
- Science potential and denial weights were flat in every test — candidates for a structural
  change rather than tuning.

---

# Strategist research, 2026-12-02 (the "100% vs N-1 Architects" goal)

All runs: Strategist at one seat, every other seat default Architect (exact model),
on the Allude VM. Raw logs and the env-var key: `runs/2026-12-02-vm/` (README
there — the legacy headers omit the settings). Paired statistics: same seeds,
discordant games, exact two-sided sign test.

## Results that hold up statistically

| Finding | Evidence | Strength |
|---|---|---|
| Tree search (SO-ISMCTS over own moves) ≫ flat one-move search | 7p: flat 23–35% (64 games) vs tree 69–73% (48); 3p: flat 121–124/128 vs tree 128/128 | large, consistent |
| Value net v1 as a pure leaf < exact rollouts | 5p seeds 41: 43/64 vs 58/64; only-A 17, only-B 2, p<0.001 | significant |
| True current hands (peek=2) lift 7p | hybrid 10k: 35/48 → 44/48; 1 vs 10 discordant, p=0.01 | significant (benchmark-only ceiling) |
| Hybrid leaf (finish the Age exactly, then net v2) ≈ exact rollouts at ~1/5 the cost at 7p | 7p 10k: 35/48 in 654 s vs 34/48 in 3,425 s; p=1.00 | equal strength, real speed-up |

## Results that are NOT established (underpowered — read as "no detectable effect at n≈48–64")

Every other comparison: inference on/off/repaired at 7p (35/36/35 of 48, p=1.00);
3k→10k→50k passes at 7p (33/34/36); 10k→30k at 5p (62→57… on different binaries);
fast level 2 (58 vs 52, p=0.11); observation branching (58 vs 53, p=0.18);
explore/mw/cands (single deals or p≈1); tuned own weights (31 vs 33 of 48, p=0.80).
The session's claims of a "plateau" and an "information ceiling" rest on these —
they are hypotheses, not findings. At n=48 a ±10-point effect is invisible.

## Patterns in the losses (pooled over fair runs, seeds 41)

- A few deals dominate: 7p deals 6 and 13 lost in 9/9 fair configurations,
  8/26/42 in 8/9; peek=2 wins 8, 13, 42, 43 but still loses 6, 26. 5p deal 34 lost 9/11.
- Losses are mostly narrow: 5p 40 of 70 pooled losses within 3 points (median −3);
  7p 37 of 123 within 3 (median −5) — near misses an exact endgame could flip.
- Base games (no Edifice) are weaker: 7p 139/216 (64%) vs 166/216 (77%) with Edifice;
  5p 300/352 vs 323/352. Confounded with deal (Edifice was index-parity) — unexplained.

## Value net

| | v1 | v2 |
|---|---|---|
| Features / labels | 485, single outcome | 943 (per-seat hands, score parts), mean of game + 4 rollouts |
| Data | 2.99M records / 95k games | 2.52M / 80k |
| Net | 256-128 | 512-256 |
| Holdout loss (best / final) | 0.3931 / 0.3931 | 0.3977 (ep 5) / 0.4012 (saved: last epoch) |
| 5p pure leaf / hybrid | 43/64 / 55/64 | 51/64 / 58/64 |

Holdout losses are not comparable (soft vs hard targets), the split was by record
(the same game on both sides) and the last epoch was kept — fixed in the trainer.

## Process failures to not repeat

- Settings in env vars, not logged → several logs were unidentifiable. Now `sw7 arena` (JSONL).
- One seed set reused for most decisions; n=1 deal tests used to pick settings.
- Strategist was only ever measured against the opponent it models exactly; a person
  (75 vs 64, science 64, six Strategists) beat it at once. `arena opp=` now covers styles.

## Hard deals, traced (2026-12-02, `sw7 arena set=legacy41`, hybrid net v2, 10k passes)

7p deals 6, 13, 8, 26, 42 (seat = index mod 7): fair Strategist lost all 5 again;
with the true hands (peek=2) it won 8, 13, 42 and lost 6 and 26 (26 by 2 points).
Traces: `runs/2026-12-02-vm/../` (VM `~/bg-sw7/arena/hard7*.trace.jsonl`).

- The fair search scores low on these deals (40–56, mean ~49; peek 51–55). The winners
  are mostly not its neighbours (6: seat 2, 13: seat 1, 42: seat 2), so it loses by
  scoring too little rather than by failing to block someone beside it.
- Root values are small and close: deal 6, Age I turn 2: chosen 0.084 vs 0.068 vs 0.068
  (≈1,000–1,900 visits each, standard error ≈ 0.007). The reward is "win with an
  Architect continuation", which at 7 seats is rarely 1, so moves are separated by a
  weak signal — and the first divergence from the peek run is always in Age I
  (turns 1–2), exactly where that signal is weakest. Hypothesis to test with power:
  a reward with more spread (margin, rank) separates early moves better.
- Bug found and fixed: two copies of one card (deal 26: card 32 twice) were separate
  candidates; candidates now dedupe by card type (`useKey`).

## Fix results (arena set A, 5p, 128 deals, hybrid net v2, 3k passes)

- **Exact endgame (last 3 turns of Age III, all hands known, all others Architect)**:
  115/128 off vs 115/128 on — identical on every deal (0 flips); margin +0.12
  (95% CI +0.03..+0.21). Proven exact by `tests/endgame_test.cpp` (12/12 endings
  as predicted). Kept (free, correct) but it is not a strength lever: the 5p
  losses are decided before the last three turns. The review's prediction that
  near-miss losses are endgame-fixable was wrong.
- **Edifice "effect" was a confound**: with Edifice drawn independently of the
  deal (set A) base games win 52/57 and Edifice games 63/71 — no difference. The
  64% vs 77% in the legacy logs came from index parity choosing the deals.
- **Value net v3** (v2 recipe, split by game, best epoch kept = epoch 3): fixed
  test set (`val/test64.bin`, 18,691 positions, labels = mean of 64 play-outs)
  loss 0.4012 vs v2 0.4048 — the first like-for-like network comparison. The C++
  forward pass (`sw7 valtest`) gives the same 0.4012 as torch.

## Opponent models (arena set A, 5p, 128 deals, net v3, 3k passes, endgame on)

| Opponents | none (Architect) | colour mix (oppModel 1, first try) | posterior family (oppModel 1) |
|---|---|---|---|
| Architect | 89.8% | inert (tested) | inert (tested) |
| style mix | 77.3–79.7% | 87.5% (11 vs 21 discordant, p=0.11; margin +3.2 CI +1.4..+5.0) | 85.9% (11 vs 22, p=0.08; margin +3.6 CI +1.7..+5.4) |
| science bots | 95% | 100% (0 vs 6, p=0.03) | — |
| science-heavy Architect | 93.8% | 89.8% (n.s.) | 90.6% (n.s.) |
| **tuned Architect** (held out of the family) | **60.2%** | 53.9% (margin −2.1, CI −3.7..−0.5) | 62.5% (n.s., margin +0.1) |

- Strategist's 90% is mostly exploitation of an opponent it predicts exactly; against
  a competent opponent it can't predict (tuned Architect) it wins ~60%.
- The posterior family (Architect, science-heavy Architect, 6 weight variants, 4 bots;
  likelihood of each observed pick from a hand the seat knew, miss factor 0.25)
  identifies family members (12/15 seats in `tests/endgame_test.cpp`) and fixes the
  colour model's harm, but doesn't raise play against strong unknown opponents.
- Next (owner's direction): model unknown seats as playing strongly — the value net's
  best move for them (oppModel 2) — and improve that net by self-play rounds.
- Net forward pass rewritten (transposed weights, zero inputs skipped): 894 → 31 µs per
  evaluation, bit-identical output.

## Self-play rounds (2026-12-03 .. 05, VM `~/bg-sw7/sp/`, 5p gates)

Baseline = live Strategist: 3000 passes, 1000 worlds, net4 hybrid leaves, endgame 3.
Paired arena runs; "only A / only B" = deals only that arm won.

| Round | Self-play | Policy alone vs 4 Architects (set A, 512) | PUCT+policy vs tuned (set B, 256) | PUCT+policy vs Architect (set B) | Value net test64 |
|---|---|---|---|---|---|
| (reference) | — | Architect 113, net4 one-ply 172, tuned 178 | baseline 169 | baseline 233 | net4 0.4085 |
| R1 | 15k games, 200 passes / 50 worlds | 103 | 171 (n.s.) | 220 (p 0.08, worse) | 0.4134 |
| F1 | 10k games, 3000 passes / 300 worlds (21.8 h) | 158 (vs R1: 56/111, p<0.001) | 178 (p 0.39) | 229 (p 0.63) | 0.4216 |

F1 value net as leaves: 161 vs 169 (tuned), 225 vs 233 (Architect), both n.s.

Review findings (`/train-review`, 2026-12-05):
- **Policy target was nearly uniform**: UCB1 (c 0.7) on win-rate values whose candidate
  spread is a few hundredths keeps visits flat — F1 top visit share 0.316 over 8.85
  candidates, entropy 1.83 nats (uniform 2.18), top share > 0.9 in 3.7% of decisions.
  A prior learned from that barely steers PUCT, hence the null PUCT gates.
- **Value nets from one round's data are data-starved**: 10–15k games vs net4's 80k;
  both rounds overfit after epoch 2 (F1 0.4148 → 0.4845 by epoch 19).
- **Root value is biased by table size**: predicted vs won 3p 0.355/0.328, 5p 0.176/0.197,
  7p 0.109/0.143 — half of every `value_mix 0.5` label carried it.
- 80% of F1's data was 3/4/6/7p while every gate was 5p; set B's baseline had judged
  6 arms; R1's raw data was deleted.

Tooling added the same day: `selfplay` writes DSP2 (raw visits + Q per candidate, source
tree/endgame/flat, played slot, `out.json` manifest, root-value calibration by seat count
every 1000 games); `policy_train.py --target visits|onehot|power:K|softq:T`, `--init-*`
warm start, separate epochs/lr per net, `--test`, `--only-n`, per-epoch top-1 / grad norm /
loss by seat count; `bench/gate.py` (3/5/7 seats x arch/tuned, one fresh deal set per
round, cached baselines, REJECT / PROMOTE / NULL, entry at the top of `sp/CHANGELOG.md`).

### Round F1b (2026-12-05): F1's data, retrained — gate set G-F1b, 128 deals per cell

Baseline per cell, Architect / tuned: 3p 128 / 109, 5p 117 / 94, 7p 80 / 63 (pooled 591 of 768).

| Arm | 3p arch / tuned | 5p arch / tuned | 7p arch / tuned | Pooled (only base / only arm) | Verdict |
|---|---|---|---|---|---|
| PUCT + one-hot policy (top-1 0.499) | 128 / 114 | 115 / 92 | 90 / 74 | 613 (72 / 94, p 0.10) | NULL |
| net4 fine-tuned on F1 outcomes (test64 0.4085 → 0.4068) | 127 / 101 | 117 / 97 | 85 / 68 | 595 (73 / 77, p 0.81) | NULL |
| **PUCT + visits^4 policy** (target top share 0.58, top-1 0.491) | 128 / 116 | 113 / 99 | **101** (p 0.0015) / 77 (p 0.06) | **634 (60 / 103, p 0.0009; margin +0.64, CI +0.05..+1.22)** | **PROMOTE** |

- Three arms on one set: Bonferroni ×3 still p ≈ 0.003. Confirmation at 6–7p on fresh deals
  (set G-F1c, 256 per cell) queued before any change to the live config.
- The gain is at 7 seats, where the Strategist was weakest (62.5% vs Architects → 79%).
- PUCT arms cost ~1.4× the baseline's time per game.
- A better value net on test64 did not play better: the leaf value is not the bottleneck now.

### Round F1c — confirmation at 6–7p (set G-F1c, 256 deals per cell) — 2026-12-06
Baseline: 6p arch 208 / tuned 155, 7p arch 175 / tuned 119 (657 of 1024).
- polP4-big (PUCT + f1p4 policy): 206 / 152 / 183 / 138 = 679; only base 139, only arm 161, p 0.23; margin −0.29 [−0.83, +0.26] → NULL.
- polOH-big (PUCT + f1oh policy): 198 / 160 / 178 / 150 = 686; only base 138, only arm 167, p 0.11; margin −0.01 [−0.57, +0.56] → NULL (7p tuned alone p 0.0017, uncorrected).
The F1b 7p PROMOTE did not replicate: not promoted, live config unchanged. Both policies lean towards more wins against Tuned at 7p, but the margin is flat. Treat this as a small effect at most.

### Round R2: 6–7p self-play at 2× search (6000 passes, 1000 worlds), 2026-12-06/07
Data: 24 h of self-play, cut at the 24 h mark: 219,888 records at 6p and 192,528 at 7p (DSP2). Trained r2ft (value fine-tuned from net4, best epoch 1, test64 0.4095) and r2p4 (visits^4 policy, best epoch 17, top-1 0.496).
Gate set G-R2, 256 per cell; base 6p 192/138, 7p 172/125 (arch/tuned) = 627 of 1024.
- valR2 (r2ft): 193/155/174/125 = 647, p 0.27; margin +0.68 [+0.16, +1.20]; verdict PROMOTE (margin rule only).
- polR2 (PUCT + r2p4): 201/149/187/138 = 675; only base 132, only arm 180, p 0.0077; margin +0.58 [+0.05, +1.11]; verdict PROMOTE.
Confirmation on G-R2c running (polR2c, bothR2c, valR2c).
Confirmation on G-R2c (256 per cell, 6-7p; base 201/149/169/114 = 633 of 1024):
- polR2c (PUCT + r2p4): 199/164/173/130 = 666; only base 132, only arm 165, p 0.063; margin +0.09 → NULL.
- bothR2c (PUCT + r2p4 + r2ft): 202/173/174/132 = 681; only base 146, only arm 194, p 0.0107; margin +0.03 [-0.55, +0.61] → PROMOTE (wins).
- valR2c (r2ft alone): 204/148/161/129 = 642, p 0.64; margin +0.02 → NULL. The value net adds nothing by itself.
3-5p safety check, bothR2d (G-R2d, 128 per cell; base 3p 128/98, 4p 122/93, 5p 115/89 = 645 of 768):
128/101, 124/102, 107/98 = 660, p 0.25, margin -0.26 [-0.90, +0.38] → NULL, no cell significantly worse (5p arch 115 → 107, p 0.17).
Reading: in all three 6-7p gates with the R2 policy, wins rose by 4-5 per 100 games and the margin stayed flat, so it turns close losses into wins. Candidate for the 6-7p default, with search about 1.4× slower.

## Review 2026-12-07: fixes implemented (b29/b30)

The review (/train-review over every gate so far) found:
- **Search noise.** About half of the 6–7p deals flip with search luck. On G-R2c the NULL value-only arm disagreed with the baseline on 26–32% of deals; at 7p vs arch 99 deals were won by all 4 configs, 33 lost by all, and 124 mixed.
- **Gate rule.** The old rule (sign p<0.05 OR margin CI>0, no correction) gave 3 PROMOTE verdicts that did not replicate.
- **Value net selection.** The value net was selected on the self-play holdout, while it got worse on test64.

Implemented:
- `sw7 arena` / `sw7 selfplay`: `roots=K` sums K independent trees. `roots=1` gives exactly the old moves: b28 vs b29 had identical scores on 12 deals.
- `sw7 arena`:
  - `sseed=` salts the search seed, for A/A runs;
  - every game row now carries `tree_decisions`, `close_decisions` (top-2 gap within 2 standard errors), `top_share` and `top_gap`.
- `sw7 selfplay`:
  - `opp=arch|tuned|mix` gives one Strategist seat against bots, recording only its own decisions;
  - `max_hours=` and SIGTERM end the run cleanly;
  - `out.json` is rewritten every 50 games, with `stopped` and `games_done`;
  - `game0=` offsets game numbers.
  - The tuned weights moved to `include/sw/tuned.hpp`.
- `train/policy_train.py`:
  - takes several data files, with per-file game offsets and a per-file manifest;
  - drops a partial last record;
  - `--select-value test` (the default when `--test` is given) keeps the value epoch with the lowest test loss, and warns when the kept net is worse than its starting weights.
- `train/uniform_policy.py`: a policy file with uniform priors, for the PUCT ablation (`netcands=0`).
- `bench/gate.py`:
  - decides on wins only;
  - `--add NAME SETTINGS` gates several arms with Holm correction;
  - REJECT when the pooled result is significantly worse, or any cell is worse at p<0.01;
  - writes `gate/evidence.jsonl`, keyed by arm, base and sizes: the discovery set comes first and later sets confirm. A PROMOTE stays "provisional" until confirmed.
  - `bench/gate_backfill.py` rebuilt the evidence from the 11 earlier gates.
- `sw7 move`:
  - plays the benchmarked config by default (`profile=live`, `nets/value-net4.bin`);
  - `profile=live-r2` adds the R2 policy at 6–7 seats, opt-in until confirmed;
  - `profile=flat` is the old default;
  - a missing net or an unknown key makes the seat decline, so it plays Architect.
  - Before this, production ran the flat 32-world search, not the benchmarked one.
- The VM history (gates, logs, scripts, nets) is copied to `data/archive/2026-12-07-vm-selfplay/` (and fully mirrored in `data/vm/`).

Running (VM, 2026-12-07 15:04 UTC):
- H1 (`sp/runH1.sh`, set G-H1, 6–7p × 256): aa, it9k, peek2, mw05, punif, pr2, roots3 and mw02 against the live baseline.
- R3 data (`sp/genR3.sh`): opp=mix, 6 and 7 seats, 2 threads each, 16.5 h.
- Then R3 (`sp/runR3.sh`):
  - the value net is fine-tuned on the bot games and kept by test64;
  - the policy comes from R2 plus R3, warm-started from r2p4;
  - a family gate on G-R3: polR2 (its third set), valR3, polR3, bothR3.

## H1 headroom batch + R3 round (finished 2026-12-08)

H1 (G-H1, 256 deals x {6,7}p x {arch,tuned}, base = live: iters 3000, worlds 1000, hybrid, endgame 3, net4). Base 645/1024 wins.
| arm | only base / only arm | Holm p | verdict |
|---|---|---|---|
| aa (sseed=1, A/A) | 144 / 115 | 0.49 | NULL; 25 % of deals flip on search luck alone |
| it9k | 108 / 130 | 0.69 | NULL; 7p-arch 18/40 |
| peek2 (true hands, bench only) | 124 / 218 | 0 | ceiling: vs arch 6p 80->94 %, 7p 63->89 %; vs tuned no gain |
| mw05 | 63 / 88 | 0.35 | NULL (raw p 0.05), margin +0.86 |
| mw02 | 60 / 79 | 0.63 | NULL |
| punif (PUCT, uniform prior) | 158 / 143 | 1 | NULL |
| pr2 (PUCT, R2 prior, Architect cands) | 153 / 158 | 1 | NULL |
| roots3 | 105 / 110 | 1 | NULL, 2.9x time |

R3: 3,000+ 6p / 2,500+ 7p Strategist-vs-bots games (103k records). Both trainings kept their INITIAL weights
(value: epoch -1 = net4, test64 0.4085; policy: epoch -1 = r2p4). So valR3 == base (0 discordant) and
polR3 == bothR3 == the R2 policy on G-R3: 155 / 165, p 0.61. R2 policy: not confirmed on two later sets -> dropped.
Gate report bug: the R3 family's polR2 row says "pooled over 0 deals".

Conclusions: vs Architect the gap is hidden information (inference); vs Tuned it is the opponent model
(seats predicted as Architect). Search budget, reward shaping, PUCT and the learned policy are spent levers.

## Review fixes + H2 launch (2026-12-09)

Implemented the five fixes from the R3/H1 /train-review (uncommitted, VM build b31, `make test` 55/55):

1. **gate.py rewrite** — cells keyed by CONTENT (net=/policy= replaced by file sha1), set, size, opponents and
   block; reuse only when the file's config line matches (set, n, opp, deal indices, settings), otherwise moved to
   `.stale` and replayed; a pairing short of the expected deals is an error. Arms byte-identical to the base or an
   earlier arm are SKIPPED. Evidence rows carry `arm_ckey`/`base_ckey` (legacy rows match by text, flagged).
   Smoke: identical net skipped, 8/8 reuse on rerun, truncated file → .stale.
2. **Held-out opponent** — arena `opp=tunedx` (Architect with the weights tuned for another size: 3↔5, 4↔6, 7→5);
   `opp=a,b` mixed tables in the gate as `a+b`; `style` alias.
3. **Prediction diagnostic** — arena `diag=16` (default): per opponent kind, [turns, model = Architect-in-the-true-
   state predicts the move, world = sampled worlds predict it, recall = hand overlap]; own RNG, inference counters
   restored (verified: results identical with diag=0/16). Per-decision `ms` list in every game row.
4. **Trainer/self-play** — selfplay `endgame=`/`endnodes=`/`mw=` keys in its manifest, explored-move count, win by
   number of tuned seats. policy_train: game fingerprints in every net's .json, warm starts keep their own training
   games out of the holdout (legacy init needs `--holdout-files` or `--allow-unknown-overlap`), holdout loss per
   file, `changed`/sha1 + NO CHANGE + `--fail-if-unchanged` (exit 3), DSP2 `--test` with AUC and
   `--select-value test-auc` (AUC verified against brute force, hard and soft labels), warnings on data from
   explore>0 / endgame-off players.
5. **Sequential gate** — `--block` looks, interim stop at p<0.001, futility (z≤−1 at look 1, z≤0 later), Holm at the
   end; `--aa K` controls on block 1, their max |z| is the floor a PROMOTE must beat; `--latency-budget`.
   Replayed on H1 (4 looks of 64/cell): peek2 stops at look 1 (p 0.0005), punif futile at look 3, old A/A futile at
   look 1; every other verdict unchanged.

Timing at 7p (2 games, threads 2): base-like ~3.1 s/decision for oppmodel 1/2/3 alike (p95 ~5.8 s), peek3 2.8 s.

**H2 launched 2026-12-09 11:55 CET** (`~/bg-sw7/h2.sh`, log `logs/h2.log`): gate H2 = om1/om2/om3 (oppmodel 1, 2,
3 with r2p4 policy) + 3 A/A, sizes 6,7 × arch/tuned/tunedx, 384 deals per cell in blocks of 128, set G-H2; then
H2P (peek=3 alone, same deals); then base on mixed arch,tuned tables (256 at 6p/7p); then 200 deployment-matched
selfplay games (6p, endgame=3, explore_turns=0, opp=mix) → `sp/d6.bin` (the DSP2 test set for test-auc).

### H2 result (2026-12-10)

Opponent model, G-H2, sizes 6/7, opp arch/tuned/tunedx, sequential 3×128 per cell. Raw: `data/archive/2026-12-07-vm-selfplay/h2/`.
- A/A floor clean: |z| ≤ 0.20 over 3 controls.
- om1 NULL: +12 wins over 2304 deals, z +0.52. p95 latency 3.9 s → 48–57 s.
- om2 futile at look 1: z −1.90, p95 59–79 s.
- om3 (policy) REJECT: −43 wins, Holm p 0.005.
- Against arch, every om arm is identical to base (0 discordant). Base already predicts Architect exactly (model 1.000).
- peek=3 (true future decks) NULL to slightly worse: z −0.91, futile at look 2. Future-deck information is not the bottleneck.
- tunedx (held out) ≈ tuned at both sizes, so there is no overfit to the tuned weights.
- Base win rates (384 games per cell):

  | Opponents | 6p | 7p |
  |---|---|---|
  | arch | 76% | 62% |
  | tuned | 58% | 49% |
  | mixed arch+tuned | 64.8% | 49.6% |

- Deployment-matched selfplay d6 (endgame=3, explore=0) won 64.5%, matching the arena. The old 38% gap came from the selfplay settings.
- Root value on d6: 0.330 against an actual win rate of 0.645. **Corrected 2026-12-10: this is NOT value-net miscalibration.** The root value estimates "win (+0.002 × margin) if I play like Architect from here": rollouts play the searching seat's own future as Architect (strategist.hpp). The gap is the search beating its own rollout policy. Selfplay now prints root vs won split by source and Age, without the old "bias" label.
- **Corrected 2026-12-10: inference already conditions on Architect picks.** `AgeInference` uses every Architect pick this Age as a hard constraint. Relaxed fallback rate is 0.57% (6p) / 0.39% (7p) on mix-n6/n7. The "next lead: sample hands consistent with Architect's picks" claim was wrong.

### Train-review fixes (2026-12-10)

- `bench/gate.py` changes:
  - `--primary arch` makes the goal endpoint decide; the other opponents are guards.
  - Provably identical cells (every seat's score equal for ≥128 deals) are not replayed. An arm whose every primary cell is identical stops.
  - The A/A floor is inherited from earlier controls with the same set, baseline and scope. With no controls, the gate prints "n/a" instead of 0.00.
  - `--latency-budget` defaults to 6000 ms (the server times out at 8000).
  - A goal line (win rate with Wilson CI per size) and provenance (sw7 sha1, src_hash, git) go in the log and the changelog.
  - Replaying H2 under these rules stops all three om arms after look 1, which would have saved about 20 of the 21.4 h.
- `Makefile`: a snapshot without `.git` reads `.gitstamp`. Without either, the stamp says unknown, never "clean".
- `sw7 inferbench`: the sampler measured on frozen all-Architect positions (world / recall / exact, by Age and turn). `imcmc=` / `itries=` / `irepairs=` are available in the arena and `sw7 move`.

### Inference headroom: none (inferbench, 2026-12-10)

`sw7 inferbench n=6 games=16 worlds=24 set=IB1`: all seats Architect, every seat observes, 8,640 opponent hands per variant, same positions and same random stream for every variant.

| Sampler (tries:repairs:mcmc) | world | recall | exact | µs per world (loaded VM) | relaxed |
|---|---|---|---|---|---|
| 32:200:0 (live) | 0.6509 | 0.7048 | 0.5281 | 1361 | 1.21% |
| 8:50:0 | 0.6470 | 0.7008 | 0.5261 | 887 | 3.50% |
| 2:20:0 | 0.6383 | 0.6942 | 0.5236 | 706 | 8.64% |
| 32:200:2000 (≈ exact posterior) | 0.6521 | 0.7052 | 0.5274 | 54937 | 1.23% |

- The Metropolis chain mixes: 63% of 48M proposed swaps are kept (81% at turn 2, 15% at turn 5).
- It matches the live sampler within +0.0012 world and +0.0004 recall. **The live sampler already samples the exact posterior.** The gap to peek=2 is the width of the posterior itself, i.e. information a fair seat does not have. No inference change can close it.
- Arena diag agrees: 6p arch world 0.652 against the bench's 0.651.
- By turn on hidden hands, world rate is 0.18 (turn 1), 0.24, 0.33, 0.47, 0.58 (turn 5). The early-Age hands are the problem, and they are unknowable.
- Sampling costs about 1.4 ms per world, so 1000 worlds take roughly 1 s of each decision on a loaded box. 8:50 is about 35% cheaper for −0.4 pp world. That is only worth it if the saved time is spent elsewhere.
- Same at 7p (12,096 hands): live 0.5845 world vs 2000-step chain 0.5849 (+0.0004). Confirmed at both sizes.

### H3 results (2026-12-10, G-H2, vs Architect only, 384 deals per cell)

| Arm | 6p | 7p | Verdict |
|---|---|---|---|
| base (live) | 76.3% | 61.7% | — |
| peek1 (true state) | 94.8% | 91.7% | ceiling |
| peek2 (true hands + pile) | 95.0% | 90.9% | ceiling; = peek1, so later decks are worth nothing |
| it6k | 78.1% | 65.9% | NULL (Holm 0.08), +0.6 margin |
| it9k | 77.6% | 68.2% | NULL (Holm 0.08, raw p 0.04, z 2.12 > A/A floor 1.24), +1.0 margin; p95 latency not checked (no PROMOTE) |
| obs1 | 72.7% | 54.7% | futile at look 1 (z −1.91, margin −1.65): worse |

- H3W: deals lost under peek1, replayed at 30k and 100k passes. At 6p, 19 of 20 became wins (only deal 131 never won, −6). At 7p, 26 of 32 became wins. Six were never won: 24 (−10), 147, 214, 258 (−13), 273 and 293.
- So with perfect information and deep search, about 383/384 (6p) and 378/384 (7p) are winnable. ~~A few deals look lost whatever you do. 100% is not attainable even with peeking.~~ **Withdrawn 2026-12-11:** the search plays its own future as Architect, so H3W shows only that *this search* never won those deals. A player who commits to a plan (e.g. science) was never tried; see "Plans" below.
- Fair-play gap: about 19 pp (6p) and 30 pp (7p) separate live play from the peek ceiling. That gap is hidden-hand information, and inference already samples it exactly.
- The only lever that moved anything is compute: it9k is +6.5 pp at 7p. It is still short of significance after Holm.

## Plans (2026-12-11, train-review after the owner's science question)

Owner's point: in their human games, a player always reaches 48+ science. Strategist never commits to a plan because its look-ahead plays its own future as Architect.

### Evidence (G-H2, the H2/H3 base cells replayed with per-seat score parts)

The replay is exact: 384/384 deals at both sizes reproduce the benchmark's per-seat scores. Run: b34 `arena/sci/`, plus the new `parts` field in game rows.

| | 6p | 7p |
|---|---|---|
| Architect seats with 48+ science | 3 of 1,920 | 4 of 2,304 |
| Strategist with 48+ science | 5 of 384 | 4 of 384 |
| Strategist's mean science, wins / losses | 6.4 / 6.1 | 7.2 / 5.7 |
| Strategist losses | 91 | 147 |
| Losses some one-move-deep bot wins on the same deal | 11 | 17 |
| Rescues by me=arch / sciarch / sci | 6 / 3 / 3 | 12 / 6 / 3 |
| Win rate of me=sciarch / sci / arch | 5.5 / 2.1 / 16.7% | 6.0 / 2.9 / 12.0% |

- Fixed green is bad. Value can only come from choosing when to commit.
- Strategist plays something other than Architect's own move in 56% of its decisions (`off_arch`, 6p lost deals). It is not confined to Architect's choices; its look-ahead is.

### Code (b35/b36)

- **Self-plan bug, fixed.** `strategist.cpp weightsOf`: with `fast=1` (live and every benchmark), past the current Age the fast branch came first. Every seat, including mine, played fast plain Architect, so `cfg.self` held for only one Age.
  - Now my seat plays `fastSelf(self)` instead: my plan minus hate-draft, cached by content.
  - `self=null` is bit-identical: `self=arch` reproduces 74/74 lost deals exactly.
- **Plan weights.** `ArchitectWeights.militaryScale` (1) and `civilianBoost` (0) are new plan terms with neutral defaults; parity holds at 4601/4601.
  - `namedPlan`: arch, sci (×2 science), sci3 (×3 = sciarch), mil (war ×2.5), civ (blue ×1.75), deny (hate-draft ×3), wonder (stages ×3), tuned3..7 (the CMA-ES-tuned Architects of `tuned.hpp`).
- **Portfolio.** `StrategistConfig.plans` / `planIters` / `planMargin` / `planRollout` / `planNets` / `planReport`.
  - Each plan gets its own tree on the same worlds and seeds. Plan p is judged by its most visited root move's mean reward.
  - Plan 0 is kept unless another plan beats it by `planMargin`.
  - Arena and `sw7 move` keys: `self=`, `plans=`, `piters=`, `pmargin=`, `prollout=`, `pnets=` (arena).
  - Game rows gain `off_arch` and `plan_picks`; trace rows gain `plan` and `plan_values`.
- **Plan leaf data.** `sw7 valdata ... plan=<name> sizes=67`: one random seat per game follows the plan in the game and in the label play-outs, and only its view is recorded.
  - Without `plan` the output is byte-identical (1 thread).
  - `value_train.py --init <net> --lr`: fine-tune, with epoch −1 (the init) as the bar to beat.
- **Bench changes.** `gate.py` cells carry a `profile` (mean points by category, science ≥ 30 / ≥ 48, off-Architect share, plan picks).
  - `bench/regret.py`: missed wins (base losses some reference wins). Compare unions of k plan arms only with unions of k re-rolls (`sseed=1..k`).
- Tests: `tests/plans_test.cpp` (5 cases: neutral terms, civ/mil terms, plan held in later Ages, a portfolio of arch alone = the plain search move for move, two-plan report).

### Fix 2 result: plan oracle on the lost deals (b35, 2026-12-11)

Each of Strategist's lost G-H2 deals was replayed once per plan (`self=X`). For fairness, the plain search also replayed them six times with other search luck (`sseed=1..6`). A lost deal replayed with new search luck alone is won about half the time, so only wins beyond the re-rolls count.

| | 6p (91 lost) | 7p (147 lost) |
|---|---|---|
| `self=arch` (identity check) | 0 | 0 |
| Re-rolls, wins per arm | 43–50 (mean 46.8) | 49–64 (mean 58.3) |
| sci / sci3 | 41 / 46 | 53 / 53 |
| mil | 53 | **76** |
| deny | **54** | 55 |
| wonder / civ | 48 / 44 | 67 / 58 |
| Union of the 6 plans, against the union of the 6 re-rolls | **83** vs 76 | **123** vs 112 |

- Plans rescue deals that re-rolling does not: +7 at 6p and +11 at 7p over the union.
- mil at 7p (76) and deny at 6p (54) sit above every re-roll. Each is about 2 standard errors over the re-roll mean before correcting for 6 plans, so this is suggestive only.
- **The science plans barely move play.** Mean science: arch 5–6, sci 7.6–8.5, sci3 9.3–10.2. Seats reaching 48+: 0–2 per arm.
  - The plan only shapes rollouts. net4 leaves (hybrid), which assume an Architect continuation, still set most of each value.
  - Making a plan bite needs `prollout=1` (no net under a plan) or plan nets (Fix 4).
- **Full information (`peek=1`, 30k iterations) plus plans wins 6 of the 7 deals no search had ever won.**
  - 6p deal 131: every plan wins.
  - 7p: deals 24, 147, 214, 273 and 293 are won by sci3, mil or civ (4 of 6 each).
  - Only deal 258 is still lost.
  - The H3 "some deals are lost even with full information" was a fact about unplanned search, not about the deals.
  - tuned6/tuned7 did not run: the queued script started on b35, which has no tuned plans. b36 has them.
- H4 (the portfolio gate, Fix 3) launched 2026-12-11 22:50 CET:
  - arms `plans=arch,mil,deny` at piters 3000 (3× compute), at 1000 (equal compute), and at 3000 with `prollout=1`;
  - 5/6/7p, arch primary, tuned guard, 2 A/A arms.

## Wonder side choice (2026-12-12)

Until now no AI chose its side. Every AI seat kept the side the seed dealt it, live (`machine.ts initGame`) and in every benchmark (`SideMode::Random`). A seat picks its side before seeing any card: it knows only the wonders, the player count and the Edifice projects. Picks are simultaneous and hidden.

- **Architect** picks by a side table (`cpp/seven-wonders/src/sides.gen.cpp` = `ai/heuristic/sides.gen.ts`, written by `train/sidegen.py`).
  - The table is built by `sw7 sidetable`: paired all-Architect self-play, 3,000 deals per (size, Edifice, wonder), each deal played once with side A and once with side B.
  - Two passes: in pass 2 the other seats pick by the pass-1 table. The passes agree.
  - A win Δ inside 2 SE is stored as 0, so the margin Δ decides; no signal at all keeps the dealt side.
- **Strategist** picks with `chooseSide`. It deals K fresh decks (it never reads the real ones) and predicts the other seats with the table. Each deal is played out with every seat as Architect, once per side of its own, and the side with the higher paired mean reward wins.
  - Live: `sw7 side`, 4 threads, a 4 s budget, about 400 deals at 7p.
  - Arena: `sideworlds` (256) deals on one thread, which is reproducible.
- **Arena** key `sides=dealt|me|choose`: the default is dealt (every older file reproduces); `me` = only the measured seat chooses; `choose` = every seat does. Rows record `dealt_sides`, `sides` and `side_delta`.
- **Live:** the machine's `choosingSides` state is parallel. The AI picks are computed in the background and applied as soon as they arrive, still hidden. Random keeps its dealt side.

### Side table (pass 2): win-rate Δ of side B over side A, base game

| Wonder | 3p | 4p | 5p | 6p | 7p |
|---|---|---|---|---|---|
| Giza | +2.3 | 0 (m+) | 0 | +1.7 | 0 |
| Babylon | **+9.2** | **+11.5** | **+9.6** | **+7.6** | **+6.7** |
| Olympia | −5.1 | −2.8 | −3.0 | −1.7 | 0 |
| Rhodes | **+12.7** | **+9.2** | **+8.1** | **+7.7** | **+7.2** |
| Ephesos | 0 | 0 (m+) | 0 (m+) | +3.4 | +3.0 |
| Alexandria | 0 | 0 (m−) | −2.0 | −2.4 | 0 (m−) |
| Halikarnassos | −4.7 | 0 (m−) | 0 (m−) | 0 (m−) | 0 |

The values are percentage points; (m±) = decided by the margin. As an Architect, the wrong side on Babylon or Rhodes costs 7–13 points of win rate.

## The Olympia deal: a person wins where Strategist never does (2026-12-12)

The deal is 7p 326: seed 1128930911, base game, Olympia B, opponents with their dealt sides. Live Strategist finished 5th with 44 (13 military, 1 coins, 10 wonder, 12 civilian, 4 commercial, 4 guilds).

The owner beat it on a first try, 61 vs 60 (Ephesos), in the local game (replay 96 on staging): Marketplace in Age I so Caravansery chains in Age II, Olympia's free build saved for Builders Guild in Age III, then Shipowners and Traders Guilds. 25 points from guilds, 13 from military.

Strategist on the same deal, 6 search seeds per arm:

| Arm | Wins | Guild points |
|---|---|---|
| live (net4 hybrid) | 0/6 (43–52) | 0–8 |
| live + `self=guild` (new plan: guild VP ×2) | 0/6 (45–52) | 8–13 |
| **no net** (exact rollouts, `hybrid=0`) | **5/6** (53–62) | 9–24 |
| **no net + `self=guild`** | **5/6** (53–57) | 8–13 |
| (fix2 oracle, live) self=deny / sseed=6 | won (56, 59) | 22, 23 |

- **net4 loses this deal on its own.** With the net, every arm loses. With exact rollouts, the same search wins 5 of 6.
- **Correction (2026-12-12):** the Age III root values (Lighthouse 0.184 over 741 visits, free Builders Guild 0.158 over 404) are exact play-outs, not net4. In Age III the hybrid leaf finishes the Age, which is the end of the game. The gap is about 1 SE, a coin flip. The net's fault shows in Age II: its leaf values of 0.35–0.42 fall to 0.18 once Age III is played out exactly, so it was over-optimistic by about 2×, and the Age I–II choices were made on those numbers.
- **Why net4 is live.** It went in for speed: notes line 76, "≈ exact rollouts at 1/5 the cost" on 48 deals at 7p. It never had a paired gate against exact rollouts.
- **H6** (launched 2026-12-12 04:20 CET): `hybrid=0`, no net, against live at 3–7p, 256 deals, arch, 1 A/A arm. Latency is not judged here (no-net p95 is about 18 s on the loaded VM).
- **H4 stopped after look 1.** With net leaves the plans did nothing (p3 z −0.45, p3e z −0.43). Only p3r, where the plans run without a net, leaned positive (z +0.91).

### H6 / H5 results (2026-12-12)

- **H6, exact rollouts vs net4 leaves, 1280 deals (3–7p):** NULL, z +0.94 (A/A |z| 0.30).
  - Wins: 3p 256→256, 4p 248→248, 5p 232→227, 6p 189→199, 7p 164→173.
  - Margin +0.49 [+0.04, +0.94].
  - p95 latency: 7.2→12.7 s at 7p, which is over the 8 s budget.
  - The Olympia deal's 0/6 → 5/6 swing does not generalise to a big gain; 6–7p lean positive.
- **H5, side choice:** "mine" (Strategist chooses, opponents dealt) NULL, z −0.58 over 1280 deals; "all" stopped for futility (z −1.04). Side choice gives Strategist nothing measurable; its search already adapts to the side.
- **H7 launched:** a 6–7p confirmation on fresh deals (512 per size): nonet, plus nonet18 (iters 1800, to fit the budget).

### Leaf calibration LC1 (2026-12-12, `arena leafcal=16`, b40, 64 deals × 4/5/6/7p, live config)

At each Age I–II selection, every root candidate is played on the true table and the Age finished with all seats as Architect, which is the hybrid leaf. Logged per leaf:
- net4's value;
- the real outcome under a deterministic all-Architect continuation ("exact");
- the mean of 16 noisy-Architect play-outs (15% top-3 noise, every seat Architect).

**Correction (2026-12-12, train-review):** this noisy target is NOT net4's training target, as first written here. net4 trained on v4 (`valdata 80000 val/v4.bin 4 4 4 val/net3.bin`): 60% of seats played net3's strong-play policy, 40% Architect, 15% top-3 noise, labels = the game's end plus 4 play-outs by the same seat policies. LC1's noisy target is the label policy of v3/net3 and test64, used here as a proxy. The conclusion below still holds (both are noisy, non-Architect continuations), but "bias against its own target" means "against the v3-style proxy". Every dataset now carries `<file>.json` saying how its labels were made, and value_train.py copies it into the net's report.

About 3,500 leaves per (n, Age).

**Findings**
- **net4 does not degrade at 6–7p.** Its mean bias against the noisy proxy is within ±0.04 at every n and Age. Corr(net, noisy) is 0.47–0.63 everywhere. The Olympia deal's 2–5× optimism is an outlier.
- **The training target is not the real game.** Calibration at n≥6, true outcome given net bucket:
  - Age I: net 0.3–0.5 → 0.17–0.19 (target 0.33–0.43).
  - Age II: net 0.6–0.8 → 0.77–0.86 (target 0.58–0.66).
  - The net is too hopeful in Age I and too timid in Age II, because noisy play-outs blur the outcome of play against deterministic Architects.
- **Ranking within a decision is weak:** corr 0.28–0.45 against the noisy target, so part of that is label noise.
  - With the true outcome as the judge, the net's own argmax (which sees the true leaf, so it peeks) beats the move the search chose. At 7p Age II: net argmax 0.41, search 0.32, Architect 0.30, random 0.28, best 0.48.
  - That gap is partly an information advantage, not a fair comparison.
- **Next:** relabel training data with the real continuation (deterministic Architect opponents) on search-leaf positions, averaged over the player's own sampled worlds. That is the rollout floor. Then iterate on Strategist's own play.

### b41 — leaf data and leafbench (2026-12-12, train-review fixes 1–5)

**What b41 adds**
- `rolloutReward` (strategist): the no-net search's own play-out value of a position. Every seat plays Architect, with fast weights past the search Age. It is the number a hybrid leaf's net stands in for.
- `sw7 leafdata`: positions a hybrid search asks its net about. For each decision of a "searcher" seat, every one of Architect's top 8 distinct card uses is played, the Age is finished by Architect, and the leaf is labelled with `rolloutReward` from the true state.
- `sw7 leafbench`: scores nets on those positions, per table size and Age. It reports Brier against a constant, the correlation within a decision, and regret (the best candidate minus the one the net ranks first), next to Architect's pick and a random pick.
- Tests: `tests/leaf_test.cpp`, where the label equals a hand-rolled rollout.

**Process changes**
- Every `valdata` and `leafdata` file now writes `<file>.json` saying how its labels were made, and `value_train.py` copies it into the net's report.
- `value_train.py` takes `--leafbench` and `--select leafbench`, and warns loudly when it keeps the initial weights.
- `gate.py`:
  - a cell with 0 deals is an error;
  - 0 discordant deals is an explicit NULL;
  - every report and changelog line shows seconds per game and the time ratio;
  - `GOAL*` deal sets are reserved for goal reports (`--goal-report`, no early stop).

**Leafbench** (`leaf/bench.bin`: 4,000 games, seed 9001, 113,002 leaves in 16,044 decisions, 3–7p)

6–7p pooled. Each cell shows Brier / correlation / regret; lower Brier and regret are better.

| Net | Age I | Age II |
|---|---|---|
| net3 | 0.0945 / 0.230 / 0.199 | 0.0665 / 0.361 / 0.084 |
| net4 (live) | 0.0954 / 0.226 / 0.203 | 0.0687 / 0.367 / 0.090 |
| net5 | 0.0959 / 0.223 / 0.194 | 0.0689 / 0.362 / 0.085 |

- The constant's Brier is 0.1039 in Age I and 0.0868 in Age II. Architect's pick has regret 0.238 in Age I and 0.125 in Age II; a random pick has 0.268 and 0.157.
- **Every net explains only 8–9% of Age I leaf variance** (skill +0.08–0.09) and 17–23% in Age II.
- net3, which no gate ever preferred, is the best of the three on Brier at every size. Selection by lone-policy arena (round.sh) chose net4, which is the worst of the three on leaf Brier.
- The nets still rank better than Architect: regret 0.20 against 0.24 in Age I.

**Queued:** `hd.sh`.
1. Train **netD** from scratch and **netDf** (net4 fine-tuned at lr 3e-4) on `leaf/train.bin` (100k games, seed 1), with the epoch chosen by 6–7p leaf Brier.
2. Score both on leafbench.
3. **Gate HD**, sizes 5/6/7 against arch, 512 deals in blocks of 256, one A/A control. Arms:
   - netD and netDf at 3k iterations;
   - netD48 at 4.8k iterations, which costs about what nonet@3k costs (the equal-time question from H6).

### Next build (b42): Olympia's dominated payments are no longer searched
- When Olympia's free build covers a card, the engine also lists every paid way to build it. Paying spends the free build anyway (the first card of the colour, or the first or last card of the Age), so the paid moves are dominated.
- Owner's deal, start of Age III: "Workers Guild, paying 2 coins" took 453 of about 2,440 root tries.
- `paidWhileFree` (strategist.cpp) now drops those moves from every search candidate list: Architect-ranked, net-ranked, policy-ranked and the exact endgame. Legality is unchanged, so old replays still validate.
- Test: `rules: the search never pays for a card Olympia builds free`.
- It changes live Strategist play only on Olympia seats. It enters the next gate after HD as part of the base build.

## HD and H7 results (2026-12-13)

**HD** (b41, G-HD, 512 deals per size, 5/6/7p against Architects; base = live net4 at 3000 iterations; A/A floor |z| 0.16):

| Arm | Wins: base / arm (only base / only arm) | p | Margin | Time |
|---|---|---|---|---|
| netD | 1190 / 1170 (193/173) | 0.32 | −0.62 [−1.02, −0.22] | ×1.00 |
| netDf | 1190 / 1184 (177/171) | 0.79 | −0.16 | ×0.98 |
| netD48 (4800 iterations) | 1190 / 1195 (184/189) | 0.84 | −0.32 | ×1.28 |

- Every arm is NULL.
- netD at 6p, 400 → 373 (p 0.023 unadjusted), is the only per-size difference worth watching. Its margin CI excludes 0, so netD is if anything worse.
- **H7** (b39, 6/7p, 512 deals): nonet@3000 733 → 745, p 0.52, NULL. Its p95 is 12.4–12.9 s, against 4.9–7.2 s for base. nonet@1800 stopped for futility (z −1.25).
- Base goal numbers this round: 5p 88.5%, 6p 77–78%, 7p 66%.

**Reading:**
1. Leaf relabelling bought 0.0825 → 0.081 leaf Brier, which is too small to move wins.
2. Spending the leaf's speed on 60% more iterations changes nothing.
3. Dropping the net entirely changes nothing.
4. So at the live budget, leaf quality is not what limits Strategist. Fixes 1–3 closed without a promotion, and net4 stays live.

The remaining levers sit upstream of the leaf:
- which candidates get searched (Age I);
- the opponent model;
- side choice (the AI side-choice plan).

### b42 and GOAL1 (2026-12-13)

- **b42** = b41 + Olympia's dominated payments pruned from the search (see "Next build (b42)" above). Shipped and built on the VM.
- **GOAL1** is the first frozen goal set, in reporting mode (`--goal-report`):
  - 1024 deals per size at 3–7p, against Architects;
  - base = live Strategist with `sides=choose`, where every seat chooses its side: the goal as defined since the side-choice plan;
  - the `dealt` arm is live with dealt sides, the old reference;
  - log: `logs/goal1.log`.
- H5 only ever measured the "everyone chooses" table on 128 deals per size, where 7p came out at 58.6% against 64.1% with dealt sides. GOAL1 sets the real number.

**GOAL1 result** (b42; finished 2026-12-13 18:30 CET; 1024 deals per size against Architects):

| | 3p | 4p | 5p | 6p | 7p |
|---|---|---|---|---|---|
| Every seat chooses its side (the goal) | 99.4% | 96.5% | 87.7% | **75.2%** | **67.7%** |
| Dealt sides (old reference) | 99.4% | 96.0% | 88.9% | 80.5% | 65.9% |

- Pooled over 5,120 deals the difference is not significant (only base 425 / only arm 468, p 0.16).
- The 6p cell is a real loss: 770 vs 824 wins (only base 131 / only arm 185, p 0.003, still under 0.05 after a 5-cell Holm correction). 7p moves the other way, 693 vs 675 (p 0.36). H5 "mine" at 6p also leaned down (212 → 206 of 256), so Strategist's own `chooseSide` is a suspect at 6p, not only the Architects getting stronger.
- These are the official goal numbers: 6p and 7p are where the gap to 100% is.

## Train-review 2026-12-13 ("why nothing moves"): fixes 1–5 (b43, b44)

The review's finding: every source of knowledge in Strategist is Architect: candidates, rollouts, opponent model, value-net labels and plans. The benchmark opponent is Architect too, so every lever converged on one fixed point: the best response to an Architect continuation.

### What was built
- **Fix 1, the yardstick.**
  - `bench/league.py`: each agent plays the same deals against several opponent pools.
    - Pools: `arch`, `tuned`, `tunedx`, `mix`, `a+b`, and `copies` (every other seat a Strategist with agent REF's settings: arena `opp=strat opp.<key>=…`).
    - Reports per cell: win rate, margin and mean rank.
    - Compares each agent against `--ref` on paired deals: margin z and a sign test on wins.
    - Fits one Plackett–Luce rating over every seat of every game, with Architect at 0, plus bootstrap intervals.
    - Appends to `league/league.jsonl`.
  - `gate.py --decide margin`: the decision statistic becomes the paired margin z.
    - Wins become a guard.
    - The A/A floor, Holm, interim stop and futility all use the margin z.
    - Mean rank is reported in every cell.
    - Replayed HD from cache: netD and netDf stop at look 1 for futility (margin z −1.78 / −1.07).
- **Fix 2, tuned Architect.**
  - `sw7 tunedts` writes `ai/heuristic/tuned.gen.ts` from `tuned.hpp`, exact to the bit. `tunedWeights(n)` is exported from the TS heuristic, and the bench has bot `tuned`.
  - Parity: `architect_tuned.txt` (dump-7wonders-parity.ts) is replayed by `architect_parity_test.cpp`: 4593 decisions, 0 differ.
  - **TS bench, tuned vs default Architect** (100 deals × 2 seatings, tuned in every other seat):

    | Size | Score Δ | Tuned's win share |
    |---|---|---|
    | 3p | +2.80 ± 1.19 | 65.5% |
    | 4p | +4.04 ± 1.08 | 68.0% |
    | 5p | +4.10 ± 0.84 | 72.0% |
    | 6p | +3.77 ± 0.86 | 73.0% |
    | 7p | +2.95 ± 0.80 | 69.5% |

    That is ×1.31–1.46 par at every size: a significant Architect improvement. **Not live:** it needs the owner's go, and the bridge must then model those seats as tuned (see below).
  - Search options:
    - `oppw=tuned` (arena, `sw7 move`, `StrategistConfig.oppWeights`): seats not known to be Architect are modelled as tuned. Inert against known Architects (test).
    - `self=tuned`: my own play uses this size's tuned weights.
- **Bug found and fixed (b43):** Architect's `economyMemo` keyed its cache on the weights' ADDRESS. Weights rewritten in place, such as Strategist's `fastSelf` copy that the plan portfolio rewrites per plan, read economy values computed with the previous contents. It now keys on a content hash (`weightsKey`, 4-entry per-thread cache).
  - The live config is bit-identical: GOAL1 deals 0–3 at 5p reproduce b42's scores exactly.
  - Every `plans=` / `self=` result before b43 (H4, Fix 2 oracle) carried this bug.
- **Fix 3, compute scaling.** Gate CS (b42, G-CS, 6–7p vs Architects, 256 deals):
  - live 3k vs 9k / 27k iterations, plus 1 A/A control;
  - then CS81: 81k iterations at 7p, 96 deals.
- **Fix 4, self-play RL** (`include/sw/rl.hpp`, `src/rl.cpp`, `cli/rl.cpp`, `train/rl_train.py`, `train/rl_loop.py`).
  - Actions: one per card type × play/wonder/sell. Each is played by its best payment (free build, then chain, then the cheapest trade). Pending decisions are Architect's.
  - `sw7 rlgen`: league self-play.
    - Learners sample the policy at temperature τ.
    - Other seats come from past generations (sampled at τ 0.3), Architect, tuned and noisy Architect.
    - `teacher=tuned` gives behaviour cloning.
    - RLD1 sparse records (~172 nonzero features each) plus a manifest of how every kind of seat did.
  - `rl_train.py`: BC or PPO (clipped surrogate, advantage = reward − V before the update, entropy bonus) plus a value baseline.
    - Reward = 0.5·win + 0.5·(n − rank)/(n − 1).
    - Holdout by game. Per-epoch top-1, entropy, approx KL, clip fraction, value loss and explained variance.
  - `rl_loop.py`: gen000 = clone of the tuned Architect (40k games, 8 epochs); then PPO generations of 20k games.
    - Each generation is judged greedily (arena `me=rlpol`) on the fixed set RL-EVAL, against N−1 tuned and N−1 Architects at 6–7p, 512 deals each.
    - It is paired with the previous generation, against the bar of the tuned Architect in the same seat (6p: 17.0% vs tuned, 29.7% vs arch; 7p: 12.7% / 24.2%).
    - Log: `rl/run1/progress.jsonl`.
  - Search hooks for a good policy:
    - `rollpol=FILE rollwho=all|me|opp`: the rollouts' selections by the policy (test: inert for known Architects with `rollwho=opp`).
    - The policy is also directly the existing PUCT prior and candidate ranker (`policy= puct=1 netcands=1`): same 240-logit layout.
  - Arena player `rlpol` (greedy policy; `opp.policy=` gives opponents their own).
- **Fix 5, the 6p side-choice loss.** Arena `sides=opp` (every seat but mine chooses). Gate SO6 at 6p (decide margin): dealt vs me / opp / all.
- Tests: 74 of 74 (new: `oppw:` ×2, `rollpol:`, `rl:` ×2, the tuned parity).

### Running (VM)
- **CS** (b42): about 8–9 h from 20:00 CET 2026-12-13.
- **q1.sh** (b44), after CS:
  - SO6;
  - then league **L1** at 6–7p, 256 deals per cell.
  - Agents: live, live+oppw=tuned, live+self=tuned, the tuned bot and the Architect bot.
  - Pools: arch, tuned, tunedx, mix. **Read oppw on tunedx and mix:** on `tuned` its model is exact, an in-sample advantage.
- **rl1.sh** (b43): 60 generations, 3 threads while CS runs (`echo N > rl/run1/threads` raises it).

### If the tuned Architect goes live
Strategist (`sw7 move`) models a seat whose strategy is `heuristic` as an exact DEFAULT Architect: its hard-constraint inference and its rollouts both assume it. If the TS Architect plays tuned weights, the bridge must stop marking those seats as known Architect and pass `oppw=tuned`, or the model is wrong.

## Ladder TR1 (2026-12-14, b45): Architect < Tuned < Learned (gen052) < Strategist at every size — CONFIRMED

`bench/ladder.py` (new): "X stronger than Y at n" = substitution in a field of Y — same deals (set TR), same
measured seat, X vs Y in it, other n-1 seats Y; exact sign test on discordant wins, Holm over all 35 tests.
Bot pairs 8192 deals and also the reverse substitution (one Y in a field of X); Strategist (live settings)
512 deals, forward only (a field of Strategists is too costly). sides=choose; b45 = policy seats (rlpol)
choose by Architect's side table (arena.cpp), as a production port would. Script runs/vm/tr.sh, report
runs/vm/ladder/TR1.ladder.md.

| n | Tuned in Arch field (arch→tuned) | Learned in Tuned field (tuned→rl) | Strategist in Learned field (rl→strat) |
|---|---|---|---|
| 3 | 33.9 → 54.7% | 33.4 → 52.1% | 32.4 → 47.1% (146/71) |
| 4 | 25.7 → 40.0% | 25.5 → 41.8% | 23.6 → 36.5% (131/65) |
| 5 | 19.6 → 33.9% | 19.5 → 39.1% | 21.9 → 33.2% (113/55) |
| 6 | 16.3 → 28.4% | 16.9 → 34.5% | 18.0 → 29.1% (102/45) |
| 7 | 14.8 → 24.1% | 14.2 → 32.0% | 14.5 → 26.4% (99/38) |

Every cell CONFIRMED (Holm p ≤ 1e-5 for Strategist, ≤ 5e-11 for the bots); every reverse test too, and
Learned > Architect directly (no cycle). Reading: Strategist's edge over a learned field (~1.6–1.8× fair share)
is far smaller than over Architects (GOAL1 7p 67.7%) — its Architect opponent model is wrong against them.

## CS / CS81 / SO6 results + L1, L2 interim (2026-12-14 ~09:00 CET)

- **CS (b42, G-CS, 6–7p vs arch, 256 deals/size, fair play):** it9k NULL (wins 52/57, margin +0.34 [-0.24,+0.92]);
  it27k wins NULL (72/52, Holm p 0.18) but margin **+1.12 [+0.50,+1.74]**; aa1 control clean. **CS81** (7p, 96 deals):
  NULL (16/13, margin +0.88 [-0.61,+2.36]) at 12× the time. Reading: compute scaling is nearly flat — 9× the thinking buys
  ~1 VP of margin and no significant win rate. The search is capped by its Architect rollouts/model, not by its budget.
  (q1's `grep " done"` matched the first block's "done in", so SO6/L1 ran beside CS: timings of that overlap are inflated.)
- **SO6 (b44, 6p, decide margin):** me / opp / all side-choice arms all NULL (me 46/28, p 0.047 unadjusted; margin z +1.57).
  The GOAL1 6p side-choice loss does not reproduce on fresh deals → treated as deal-set noise.
- **L1 interim (n6 done, n7 running):** oppw = +14 pp on the tuned pool (57.0→71.1%, wins 68/32) where its model is exact;
  held out it is NULL (tunedx 62.9→65.2%, mix 71.9→75.8%, both p > 0.3). selft rows pending in the full report.
- **L2 interim (n6 done):** prior (gen052 as PUCT prior + candidates) = live (wins 65/63, margin −0.83 [-1.78,+0.12]);
  roll6 (policy rollouts at 600 iters) worse (52/85, p 0.006); polbot alone loses to live 41/143. The learned policy does not
  lift the search as a prior; as rollouts it costs too much time per iteration.

## The learned policy peeked at every hand; the live ladder (2026-12-14, b46)

`valueFeatures` lists EVERY seat's hand (built for the value net on sampled worlds), and `rlPolicyMove` is called on
the TRUE state in `sw7 rlgen` and the arena: the RL policy (gen000–gen060) trained and benchmarked seeing all hands.
b46 adds `rlhide=1` (rl.hpp `g_rlHideHands`: the other seats' hand blocks zeroed at inference). Same TR deals, 8192 per
cell, win % of the measured seat:

| n | tuned field: tuned / rl peek / rl hidden | arch field: arch / rl peek / rl hidden |
|---|---|---|
| 3 | 33.4 / 52.1 / 51.3 (2513/1050) | 33.9 / 63.0 / 60.9 |
| 4 | 25.5 / 41.8 / 39.4 | 25.7 / 50.1 / 42.1 |
| 5 | 19.5 / 39.1 / 35.9 | 19.6 / 50.2 / 44.4 |
| 6 | 16.9 / 34.5 / 30.8 | 16.3 / 42.7 / 37.2 |
| 7 | 14.2 / 32.0 / 27.2 (1717/647) | 14.8 / 34.8 / 28.8 |

The peek is worth 1–8 points; the honest policy still beats tuned and Architect at every size (z ≥ 20). TR1's
Strategist > Learned holds a fortiori (it beat the peeking one). Retraining on hidden-hand features is the clean fix.

**Live ladder (TS):** Easy = Mason (`tuned`), Medium = Scholar (`learned`, gen052 with hidden hands, TS port in
`ai/learned/`, C++ parity 4575 decisions / 0 differ), Hard = Oracle (`search`, falls back to Scholar). Random and
Architect retired.

### League L1 / L2 final (2026-12-14, set L-L1 256 deals per cell / L-L2 128, 6–7p, sides=choose)
L1 PL ratings (Architect = 0): oppw +346 [329, 360] · live +316 [297, 334] · selft +309 [292, 326] · tunedbot +73 · archbot +22.
- oppw (model the others as tuned Architect) vs live, pooled: margin +0.80 [+0.44, +1.16], wins 301/225 p 0.001. The whole gain is the tuned pool
  (6p 68/32, 7p 59/23, margin +2.7/+2.8); held out it is null (tunedx 52/46, 48/44; mix 44/34, 30/46 at 7p p 0.08) and in the arch pool it plays
  identical games (0 discordant). It fits the field it was told about, nothing more: not promoted.
- selft (own rollouts as tuned) vs live: margin +0.11 [-0.25, +0.47], wins 289/275 p 0.58 — null (only 6p mix +1.34 margin, 39/16).
L2 PL ratings: live +335 [308, 366] · prior +322 [291, 357] · roll6 +270 · polbot +189 · tunedbot +66.
- prior (RL policy as PUCT prior + candidates): margin -0.85 [-1.54, -0.15], wins 131/136 — null on wins, worse on margin, ~2× slower.
- roll6 (policy rollouts): margin -1.56, wins 101/171 p 3e-05 — worse. polbot (the policy alone) 81/278 against live.
Verdict: no arm beats live; live profile unchanged. Note L2's policy is the peeking gen052 net (the hidden-hand retrain is still to do).

## Human games audit (2026-12-14): nobody has ever played the live Strategist
Every 7 Wonders replay in prod (6) and staging (13), read-only (`session_replays` + `replay_seats`):
- Until 2026-12-11 a `search` seat with no agent, or whose agent declined (timeout, error), played a RANDOM legal move
  (`git show 74ea87bea:packages/core/src/games/7-wonders/ai/agent.ts`). Railway never built `sw7`, so on prod every "search" seat was random.
- AI discard share per game (random sells ~1/3+ of cards; Architect ~3%): prod 49–53 and 100: 40–60% discards (e.g. 50: 28 of 54);
  staging/local 82–90: 47–78%. Game 100 (prod 3p, owner 59 vs 38/15): the AI moves match Architect's 2/36. All random-move bots.
- Game 95 (local, 2026-12-02, 7p vs six search seats): real search (2 discards of 108, Architect agreement 53/108), but the
  pre-12-07 `sw7 move` default = the flat 32-world search (7p vs Architects: flat 23–35% vs tree 69–73%). Owner 75, best AI 64.
- Games 93 and 96 were against Architect (`heuristic`): owner lost 93 (3p, 36 vs 56/47), won 96 (the Olympia deal) 61–60.
- No recorded game exists against the benchmarked tree search (profile=live, since 2026-12-07). The "a human beats it" evidence is
  about a random bot, the flat search and Architect.

## Fixes 2–5 of the 2026-12-14 review (b47, started 2026-12-14 ~17:15 CET)
Why L1/L2 could not answer the question: every pool was the Architect family, where an Architect-modelling search is
already exact; roll6 ran iters=600 against live's 3000; the prior was gen052, which peeked. b47 removes those failure modes:
- **Hidden hands belong to the net** (`value.hpp` PolicyNet): SWP1 = trained on every hand, SWP2 = trained with the
  other seats' hand blocks zeroed; `PolicyNet::features/logits` zero them for a hidden net, everywhere a policy is fed
  (rlPolicyMove, the search's PUCT priors, rollouts). The global `g_rlHideHands` is gone; `rlhide=1` hides an SWP1 net.
- **Peek guard**: arena, selfplay, rlgen and `sw7 move` refuse an SWP1 policy unless `rlhide=1` or `allowpeek=1`
  (live-r2 is exempt as gated). Configs record `policy_view` (hidden / hide / PEEKS). Test `tests/policy_view_test.cpp`.
- **Trainers**: `rl_train.py --hide-hands` (data zeroed, SWP2; PPO refuses data whose learner saw hands differently,
  `--allow-mixed-views`), `policy_train.py --hide-hands` (first-layer columns of the other hands held at 0, SWP2;
  the value net still reads the sampled world), `rl_loop.py --hide-hands --init-from --rlgen-extra --eval-cells`.
- **rlgen pool kind `strat`** (`strat.iters= strat.worlds= strat.net= strat.hybrid= …`, default the live search
  without a net; known Architects feed its inference) and `maxlearners=K`: the exploiter probe trains against Oracles.
- **Bench guards** (league.py, gate.py): an arm that differs from the ref in compute (iters/worlds/roots/piters) AND
  anything else is refused (`--allow-confound`); an opponent-model arm on Architect-only pools warns and is recorded
  (`architect_only_pools`); league `--games` default 512 (below = warning); league `--learned NET` adds a pool of
  self-play policies (opp=rlpol, SWP1 → rlhide=1); `--copies` refuses settings the copies can't carry; leagues write
  `league/CHANGELOG.md` newest first. TS `decodePolicyNet` and `gen-7wonders-learned.ts` accept SWP2.
VM jobs launched: `rl2.sh` (run1's recipe, every net hidden; 60 gens) and `fix3p.sh` (r3p4's data and visits^4 target,
hidden → `sp/h3p4`).

## Fixes 2–5 results (b47, finished 2026-12-15 07:43 CET)
All cells 6p, paired deals, live = `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`.
- **Hidden-hand RL net (rl2)**: gen060 (SWP2) vs the tuned field 39.3 % (6p) / 30.3 % (7p), vs Architects 44.5 / 32.6 —
  as strong as run1's peeking gen052 (39.1 / 28.9 / 45.5 / 35.7). Peeking gave it nothing. Hidden r3p4 (`sp/h3p4`):
  holdout top-1 0.459 v 0.565 peeking.
- **L3, Architect pool (512 deals)**: live 76.2 %, +4.49. rollopp identical deal for deal (known Architects stay exact).
  priorh (h3p4 prior) 80.3 %, margin +0.09 (wins 76 v 55, p 0.08) — nothing.
- **L3, learned pool (5 × gen060, 512 deals)**: live drops to **25.0 %**, −6.92 (bar 16.7 %). A field of learned
  policies is far harder than Architects though the policy alone only wins 41.6 % v Architects (polbot).
  **rollopp** (rollouts model the opponents with the held-out gen045): **40.0 %, −2.75, +4.16 margin (z 9.2),
  wins 116 v 39** — the non-Architect hypothesis holds: Oracle's Architect opponent model is what loses to non-Architects.
  Cost 119 v 29 s/game (~4×). priorh 26.0 %, −0.72 (n.s.).
- **L3c, 5 live Oracles (256 deals)**: live 15.2 %; rollopp 13.3 % (−0.59, n.s. — gen045 doesn't model Oracles);
  priorh 14.8 %, margin −1.69 (p 0.004). The hidden prior does not help anywhere → Fix 3 step 2 (another self-play
  round on it) skipped.
- **Exploiter (Fix 4)**: rl/expl1 (6 gens trained against 5 Oracles) v 5 Oracles: 12.9 % v base gen060's 14.8 %
  (256 deals, same deals). No exploit of Oracle found by a policy net at this budget.
Next: a live-profile candidate = live + `rollpol=gen045 rollwho=opp` for seats not known to be Architect (people,
other bots) — needs a timing check against the 30 s agent timeout before any change.
