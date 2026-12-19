# Oracle robustness push (2026-12-17/18)

Goal: a significant (p < 0.05) improvement of Oracle in expansion games, with no degradation.
Primary benchmark: a **held-out** Scholar-X field (gen030), while Oracle models gen060, so a gain
can't come from modelling the exact bot it plays. Paired by deal (`sw7 xoracle bench`), arms
pre-registered in each script's header, decision = pooled exact sign test on deals won/lost.

## Failed or abandoned candidates (held-out field, pooled up/down, sign p)

| candidate | script | result |
|---|---|---|
| adapt2 (opponent-model adaptation) | adapt.sh | 138/118, p 0.235 |
| adapt3 (+ alternative nets) | adapt3.sh | 69/66, abandoned |
| cands6 (Scholar-X top 6 candidates) | screen.sh -> confirm-screen.sh | screen 17/8; confirm 53/42, p 0.30 |
| scale8 (leaf scale 8) | confirm-scale8.sh | 114/100, p 0.37 |
| puct05 | screen.sh | 37/44 |

## Passed: end2 (`xleaf=-2`)

A search leaf is played on with Scholar-X at every seat to the **game's** end and valued by the
real final scores (live was: to the Age's end, then Mason's evaluation). `end2.sh`, seed 915,
400 deals per size; full output in `results-end2.txt`.

| field | 3p | 5p | 7p | pooled |
|---|---|---|---|---|
| held-out gen030: win % | 74.5 -> 82.2 | 45.8 -> 50.8 | 34.6 -> 37.8 | 51.6 -> 57.0 |
| up/down (sign p) | 63/32 (0.002) | 69/49 (0.08) | 61/48 (0.25) | **193/129 (0.0004)** |
| margin | +3.4 | +2.0 | +1.6 | +2.3 (p < 1e-4) |
| no-degradation, gen060 field (seed 777, v gate rows): win % | 76.0 -> 82.8 | 45.2 -> 48.2 | 30.8 -> 30.0 | 50.7 -> 53.7 |
| up/down (sign p) | 59/32 (0.006) | 64/52 (0.31) | 42/45 (0.83) | 165/129 (0.041) |
| margin | +3.4 | +2.0 | +0.0 | +1.8 (p 1e-4) |

No cell is significantly worse (7p gen060 field: 42/45, margin +0.04).

**Cost** (`timing2.sh`: `sw7 move`, all three + Edifice, idle VM, ~50 positions per size):

| seats | live (xleaf=-1) median / p95 / max | end2 median / p95 / max |
|---|---|---|
| 3 | 1.7 / 3.0 / 3.1 s | 3.1 / 3.9 / 4.1 s |
| 5 | 2.5 / 3.8 / 4.6 s | 5.3 / 6.8 / 7.1 s |
| 7 | 2.2 / 4.0 / 4.6 s | 6.6 / 7.9 / 7.9 s |

The laptop ran the live profile about 3x slower than the idle VM (7p median 6.7 s), so on
laptop-speed hardware end2's 7p worst case would be roughly 20-25 s, inside the 30 s timeout
but with less headroom. Now the live default (`liveExpansionScholar`, cli/main.cpp).
