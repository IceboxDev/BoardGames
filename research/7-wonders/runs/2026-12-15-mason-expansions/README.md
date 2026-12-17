# Mason in Leaders / Cities / Armada (2026-12-15)

Mason (strategy `tuned`, Architect's move scoring with the CMA-ES weights per table size)
now evaluates the expansions itself (`packages/core/src/games/7-wonders/ai/heuristic/`
`expansion-eval.ts`, `expansion-choose.ts`, `expansion-weights.ts`). The stand-in it
replaced — the same tuned weights without an `expansion` block: base features only, the
Leaders draft by `draftValue` — stays reachable as `standInWeights(n)` for this bench.
Base games are untouched (`expansion-eval.test.ts`: tuned and stand-in weights choose the
same moves in seeded base / Edifice games; `base-identity.test.ts` green).

## Bench

`expansion-bench.ts`: each deal (seeds 10001+, random sides) played twice, the two bots on
alternating seats, swapped the second time, so each holds half the seats over the pair
(par = 50 %). Per pair of games: win share of Mason (a shared top place is split) and the
mean margin (Mason's mean seat score minus the stand-in's), 95 % normal intervals.

    ./run.sh "leaders 3" "cities 5" "all 7 50" "armada 3 50 scholar mason" …

Rows: `research/7-wonders/data/mason-expansions/*.jsonl` (git-ignored). Summary lines:
`results.txt`. `paired.py base.jsonl variant.jsonl …` compares variants run on the same
seeds against the same opponent (paired Δ margin).

## Results (seeds 10001+, frozen code)

Mason vs the stand-in, 100 deal pairs = 200 games per cell (7p: 50 pairs):

| setup | 3p win | 3p margin | 5p win | 5p margin |
|---|---|---|---|---|
| leaders | 58.7 % ± 5.3 | +3.03 ± 0.92 | 61.3 % ± 6.3 | +2.38 ± 0.86 |
| cities | 59.8 % ± 5.3 | +1.60 ± 0.82 | 58.3 % ± 5.3 | +0.79 ± 0.69 |
| armada | 89.3 % ± 4.0 | +17.03 ± 1.36 | 92.3 % ± 3.5 | +14.10 ± 1.20 |
| all three | 95.8 % ± 2.7 | +23.96 ± 1.69 | 97.0 % ± 2.3 | +22.80 ± 1.33 |
| all + edifice | 93.5 % ± 3.6 | +23.89 ± 1.75 | 96.0 % ± 2.7 | +20.63 ± 1.46 |

Armada 7p: 94.7 % ± 4.0, +13.50 ± 1.25 (100 games).

Scholar (net where `scholarReads`, else the new Mason) vs Mason, 3p, 100 games:
armada 42.8 % ± 5.8, −0.22 ± 1.53; leaders 53.5 % ± 4.9, +0.62 ± 0.95 — par.

## Tuning notes (40 deals, paired on seeds 2001+/3001+)

- Cities 5p, `harmShare` 0 / 1 vs 0.5: Δ margin −0.71 ± 0.81 / −0.65 ± 0.85 → kept 0.5.
- Leaders 3p, `growthShare` 1 vs 0.6: −0.04 ± 1.06; `holdShare` 0.3 vs 0.7: −0.15 ± 0.80 → kept.
