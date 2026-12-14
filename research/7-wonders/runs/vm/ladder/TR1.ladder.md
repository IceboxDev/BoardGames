# Ladder TR1 (set TR, sides=choose, policy rl/run1/gen052.policy.bin)

## Tuned Architect > Architect?

| n | test | deals | win: weaker → stronger | stronger only / weaker only | Holm p | mean rank | margin Δ (z) | verdict |
|---|---|---:|---|---|---:|---|---|---|
| 3 | 1 tuned vs 1 arch in arch field | 8192 | 33.9% → 54.7% | 2685 / 977 | 1.7e-180 | 1.96 → 1.59 | +4.62 (+35.0) | CONFIRMED |
| 3 | 1 tuned vs 1 arch in tuned field | 8192 | 19.7% → 33.4% | 2004 / 878 | 7.8e-99 | 2.25 → 1.95 | +3.28 (+26.1) | CONFIRMED |
| 4 | 1 tuned vs 1 arch in arch field | 8192 | 25.7% → 40.0% | 2216 / 1041 | 6.7e-95 | 2.43 → 2.03 | +3.23 (+27.0) | CONFIRMED |
| 4 | 1 tuned vs 1 arch in tuned field | 8192 | 16.5% → 25.5% | 1568 / 827 | 1.8e-51 | 2.73 → 2.43 | +2.20 (+18.7) | CONFIRMED |
| 5 | 1 tuned vs 1 arch in arch field | 8192 | 19.6% → 33.9% | 2032 / 862 | 2.2e-106 | 2.93 → 2.37 | +3.52 (+29.1) | CONFIRMED |
| 5 | 1 tuned vs 1 arch in tuned field | 8192 | 11.8% → 19.5% | 1282 / 653 | 3.8e-46 | 3.28 → 2.92 | +2.18 (+18.5) | CONFIRMED |
| 6 | 1 tuned vs 1 arch in arch field | 8192 | 16.3% → 28.4% | 1764 / 776 | 2e-86 | 3.45 → 2.78 | +3.32 (+28.2) | CONFIRMED |
| 6 | 1 tuned vs 1 arch in tuned field | 8192 | 11.7% → 16.9% | 1081 / 653 | 4.6e-24 | 3.62 → 3.37 | +1.25 (+11.0) | CONFIRMED |
| 7 | 1 tuned vs 1 arch in arch field | 8192 | 14.8% → 24.1% | 1506 / 744 | 5.8e-58 | 3.86 → 3.20 | +3.00 (+24.9) | CONFIRMED |
| 7 | 1 tuned vs 1 arch in tuned field | 8192 | 11.0% → 14.2% | 900 / 641 | 2.7e-10 | 4.06 → 3.90 | +0.70 (+5.9) | CONFIRMED |

## Learned AI > Tuned Architect?

| n | test | deals | win: weaker → stronger | stronger only / weaker only | Holm p | mean rank | margin Δ (z) | verdict |
|---|---|---:|---|---|---:|---|---|---|
| 3 | 1 rl vs 1 tuned in tuned field | 8192 | 33.4% → 52.1% | 2535 / 1002 | 8.6e-150 | 1.95 → 1.60 | +4.48 (+36.1) | CONFIRMED |
| 3 | 1 rl vs 1 tuned in rl field | 8192 | 18.8% → 33.4% | 2082 / 885 | 1.4e-108 | 2.29 → 1.96 | +3.69 (+26.5) | CONFIRMED |
| 4 | 1 rl vs 1 tuned in tuned field | 8192 | 25.5% → 41.8% | 2300 / 965 | 9.7e-123 | 2.43 → 1.93 | +4.04 (+34.6) | CONFIRMED |
| 4 | 1 rl vs 1 tuned in rl field | 8192 | 14.4% → 25.3% | 1589 / 694 | 5.2e-79 | 2.87 → 2.45 | +3.48 (+26.9) | CONFIRMED |
| 5 | 1 rl vs 1 tuned in tuned field | 8192 | 19.5% → 39.1% | 2403 / 796 | 4.1e-184 | 2.92 → 2.17 | +4.69 (+38.7) | CONFIRMED |
| 5 | 1 rl vs 1 tuned in rl field | 8192 | 11.1% → 20.0% | 1296 / 563 | 2.9e-65 | 3.45 → 2.92 | +3.47 (+26.7) | CONFIRMED |
| 6 | 1 rl vs 1 tuned in tuned field | 8192 | 16.9% → 34.5% | 2135 / 699 | 3.7e-166 | 3.37 → 2.46 | +4.66 (+39.9) | CONFIRMED |
| 6 | 1 rl vs 1 tuned in rl field | 8192 | 9.0% → 16.8% | 1135 / 494 | 4.4e-57 | 4.11 → 3.41 | +3.68 (+29.1) | CONFIRMED |
| 7 | 1 rl vs 1 tuned in tuned field | 8192 | 14.2% → 32.0% | 2025 / 565 | 3.6e-190 | 3.90 → 2.79 | +5.10 (+42.2) | CONFIRMED |
| 7 | 1 rl vs 1 tuned in rl field | 8192 | 7.2% → 13.9% | 960 / 411 | 5.8e-50 | 4.63 → 3.91 | +3.29 (+25.5) | CONFIRMED |

## Strategist > Learned AI?

| n | test | deals | win: weaker → stronger | stronger only / weaker only | Holm p | mean rank | margin Δ (z) | verdict |
|---|---|---:|---|---|---:|---|---|---|
| 3 | 1 strat vs 1 rl in rl field | 512 | 32.4% → 47.1% | 146 / 71 | 1.6e-06 | 1.98 → 1.80 | +4.14 (+7.2) | CONFIRMED |
| 4 | 1 strat vs 1 rl in rl field | 512 | 23.6% → 36.5% | 131 / 65 | 8.4e-06 | 2.42 → 2.22 | +2.24 (+4.3) | CONFIRMED |
| 5 | 1 strat vs 1 rl in rl field | 512 | 21.9% → 33.2% | 113 / 55 | 9e-06 | 2.86 → 2.52 | +4.32 (+8.4) | CONFIRMED |
| 6 | 1 strat vs 1 rl in rl field | 512 | 18.0% → 29.1% | 102 / 45 | 8.4e-06 | 3.29 → 2.96 | +3.11 (+6.7) | CONFIRMED |
| 7 | 1 strat vs 1 rl in rl field | 512 | 14.5% → 26.4% | 99 / 38 | 9.4e-07 | 3.83 → 3.18 | +4.36 (+8.3) | CONFIRMED |

## Learned AI > Architect? (non-adjacent check)

| n | test | deals | win: weaker → stronger | stronger only / weaker only | Holm p | mean rank | margin Δ (z) | verdict |
|---|---|---:|---|---|---:|---|---|---|
| 3 | 1 rl vs 1 arch in arch field | 8192 | 33.9% → 63.0% | 3244 / 855 | 0 | 1.96 → 1.45 | +6.34 (+47.9) | CONFIRMED |
| 3 | 1 rl vs 1 arch in rl field | 8192 | 17.6% → 33.4% | 2110 / 810 | 8.1e-131 | 2.32 → 1.96 | +3.96 (+28.1) | CONFIRMED |
| 4 | 1 rl vs 1 arch in arch field | 8192 | 25.7% → 50.1% | 2890 / 893 | 1.6e-241 | 2.43 → 1.76 | +5.22 (+43.1) | CONFIRMED |
| 4 | 1 rl vs 1 arch in rl field | 8192 | 11.0% → 25.3% | 1731 / 555 | 1.9e-138 | 3.01 → 2.45 | +4.29 (+32.3) | CONFIRMED |
| 5 | 1 rl vs 1 arch in arch field | 8192 | 19.6% → 50.2% | 3179 / 669 | 0 | 2.93 → 1.86 | +6.91 (+56.3) | CONFIRMED |
| 5 | 1 rl vs 1 arch in rl field | 8192 | 8.1% → 20.0% | 1386 / 406 | 1.4e-123 | 3.61 → 2.92 | +4.30 (+33.1) | CONFIRMED |
| 6 | 1 rl vs 1 arch in arch field | 8192 | 16.3% → 42.7% | 2765 / 607 | 0 | 3.45 → 2.19 | +6.48 (+53.6) | CONFIRMED |
| 6 | 1 rl vs 1 arch in rl field | 8192 | 6.5% → 16.8% | 1207 / 358 | 3.2e-106 | 4.22 → 3.41 | +4.01 (+31.0) | CONFIRMED |
| 7 | 1 rl vs 1 arch in arch field | 8192 | 14.8% → 34.8% | 2280 / 649 | 1.8e-209 | 3.86 → 2.61 | +5.61 (+44.5) | CONFIRMED |
| 7 | 1 rl vs 1 arch in rl field | 8192 | 6.2% → 13.9% | 986 / 352 | 1.3e-68 | 4.71 → 3.91 | +3.33 (+25.0) | CONFIRMED |

**Chain Architect < Tuned < Learned < Strategist at every size: CONFIRMED** (35 tests, Holm-corrected together)
