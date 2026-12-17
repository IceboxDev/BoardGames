# M7 — the expansion ladder gate (2026-12-16)

Question: is the live ladder Mason < Scholar < Oracle in every expansion setup (Leaders,
Cities, Armada, all three, all three + Edifice) at 3, 5 and 7 seats?

- Mason = the tuned heuristic with its expansion evaluation (`tunedWeights(n)`).
- Scholar = Scholar-X, the SWP3 net gen060 (`nets/scholar-x.bin`, the same net as
  `learned-x.gen.ts`), greedy.
- Oracle = `sw7 move profile=live` in an expansion game (`liveExpansionConfig`), which after
  this run has Scholar-X inside its search (below).

Format (as `cpp/seven-wonders/bench/ladder.py`): "X stronger than Y" = substitution in a field
of Y — each deal is played with X in the measured seat (rotating with the deal) and Y
elsewhere, and again with Y everywhere; X's seat must win more often, exact one-sided sign
test on the discordant deals, Holm over the 15 cells of the pair. Tool: `sw7 xoracle bench`
(`me= field= net=`, rows as JSON lines, resumable), table: `cpp/seven-wonders/train/xladder.py`.
Held-out seed 777 for the gate; the pilots used seeds 1 and 99.

## 1. The old Oracle lost to Scholar-X

The search as it was (every other seat modelled as Mason, a leaf = one more round then
Mason's evaluation) in a field of Scholar-X, seed 1, 40 deals (`pilot-cmp.py`, data
`research/7-wonders/data/expansion-ladder-2026-12-16/p1`):
3 seats, all three expansions: Oracle won 5 % of its deals where Scholar-X in that seat won
25 % (Δmargin −11.4 VP); 5 seats, all three: 0 % v 33 % (12 deals). The old Mason-only bench
(Oracle 30–77 % v Mason) did not transfer: Scholar-X is far stronger than Mason.

## 2. What fixed it (dev seed 1, 40 deals per cell, a field of Scholar-X)

New `StrategistConfig` fields (expansion games only; base games byte-identical — `make test`):
`xPolicy` (the net), `xPolicyOpp` (every other seat answers with the net's greedy move),
`xPolicyMe` (my own play-on too), `xPolicyCands` (the net's top k card uses join Mason's
candidates), `xPuct` (PUCT with the net's priors at my nodes). The search's net calls compute
only the legal actions' logits (`Mlp::forwardSome`, bit-identical to the full pass —
tests/xpolicy_test.cpp checks it on 3837 decisions).

| arm | settings | 3p all: win (field) | 5p Armada: win (field) |
|---|---|---|---|
| A (old) | — | 5.0 % (25.0) | — |
| C | xopp xme xcands=4 | 22.5 % (25.0) | — |
| D | C + xleaf=−1 (play on to the Age's end) | 40.0 % (25.0) | 12.5 % (10.0) |
| E | C + xleaf=−2 (to the game's end), 120 passes | 30.0 % (25.0) | — |
| G | C + xleaf=−2, 150 passes | 35.0 % (25.0) | 7.5 % (10.0) |
| K | D + Mason candidates 4/4 | 62.5 % (25.0) | 20.0 % (10.0) |
| **P** | **D + xpuct=1** | **85.0 % (25.0)** | **32.5 % (10.0)** |
| Q | P + Mason candidates 4/4 | 85.0 % (25.0) | 32.5 % (10.0) |
| R | D + xpuct=2 | 77.5 % (25.0) | 27.5 % (10.0) |
| S | P + Mason candidates 3/3, xcands=6 | 80.0 % (25.0) | 35.0 % (10.0) |

The gate's first 60 deals showed 7-seat Armada at −5 points, so four arms were run there on
dev seed 1 (`p4`, cut at 26–54 deals): P +9.1 pts / +5.9 VP over the field; 400 passes
+15.4 / +5.1 (4.5 s/move on the VM, max 13.4 — too slow on the laptop); xscale=8 +20.5 / +4.2;
xleaf=2 +14.8 / +4.1. Paired against P none moved the margin (−1.6…+0.4 ± 1.3–2.7 VP), so P
stayed.

P is the live expansion profile (`liveExpansionScholar` in cli/main.cpp; Q/R/S no better).
Without `nets/scholar-x.bin` `sw7 move` falls back to the old search.

## 3. Timing (laptop, `sw7 move` live profile, all three + Edifice, `timing-laptop.txt`)

| seats | positions | median | p95 | max |
|---|---|---|---|---|
| 3 (400 passes) | 42 | 4.1 s | 7.1 s | 9.1 s |
| 5 (350 passes) | 49 | 7.4 s | 10.6 s | 13.3 s |
| 7 (250 passes) | 42 | 6.7 s | 11.6 s | 15.2 s |

Positions: the draft's first pick, Age I Recruitment, Age I turn 1, Age II turn 3, Age III
turn 2 and the first pending choice of each kind met (`sw7 xoracle dump`). The server's
timeout is 30 s.

## 4. The gate (seed 777)

Read at 300 deals per Oracle cell (18:00 CET); `gate-300.md` is this snapshot.

**Verdict: Mason < Scholar < Oracle CONFIRMED in all 30 cells** (both adjacent pairs, every
setup at 3, 5 and 7 seats; the largest Holm-adjusted p is 1.5e-4, 7-seat Armada).

### Oracle (live) in a field of Scholar-X — 300 deals per cell  (substitution, paired by deal; Holm over 15 cells)

| setup | n | deals | win (95% CI) | field win | Δwin pts (95% CI) | Δmargin (95% CI) | up/down | p | Holm p | verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| leaders | 3 | 300 | 59.3% ±5.6 | 33.7% | +25.7 ±6.3 | +4.33 ±1.28 | 95/18 | 4e-14 | 3.6e-13 | CONFIRMED |
| leaders | 5 | 300 | 30.0% ±5.2 | 15.3% | +14.7 ±4.5 | +2.97 ±0.99 | 49/5 | 1.9e-10 | 1.2e-09 | CONFIRMED |
| leaders | 7 | 300 | 20.7% ±4.6 | 12.3% | +8.3 ±3.8 | +2.22 ±0.85 | 30/5 | 1.1e-05 | 2.2e-05 | CONFIRMED |
| cities | 3 | 300 | 71.0% ±5.1 | 36.3% | +34.7 ±5.8 | +7.01 ±1.30 | 109/5 | 7.4e-27 | 8.9e-26 | CONFIRMED |
| cities | 5 | 300 | 42.3% ±5.6 | 21.3% | +21.0 ±5.5 | +3.83 ±1.07 | 73/10 | 2.9e-13 | 2.3e-12 | CONFIRMED |
| cities | 7 | 300 | 22.3% ±4.7 | 11.7% | +10.7 ±4.6 | +2.31 ±1.07 | 42/10 | 4.5e-06 | 1.4e-05 | CONFIRMED |
| armada | 3 | 300 | 76.3% ±4.8 | 33.7% | +42.7 ±6.1 | +10.99 ±1.74 | 135/7 | 3.8e-32 | 5.3e-31 | CONFIRMED |
| armada | 5 | 300 | 40.0% ±5.6 | 19.3% | +20.7 ±5.7 | +7.36 ±1.46 | 76/14 | 8.9e-12 | 6.2e-11 | CONFIRMED |
| armada | 7 | 300 | 23.0% ±4.8 | 13.7% | +9.3 ±4.9 | +3.47 ±1.40 | 43/15 | 0.00015 | 0.00015 | CONFIRMED |
| all | 3 | 300 | 77.3% ±4.7 | 32.3% | +45.0 ±6.5 | +12.12 ±1.98 | 147/12 | 5.3e-31 | 6.9e-30 | CONFIRMED |
| all | 5 | 300 | 47.0% ±5.7 | 19.3% | +27.7 ±6.0 | +7.49 ±1.86 | 95/12 | 1.7e-17 | 1.7e-16 | CONFIRMED |
| all | 7 | 300 | 28.0% ±5.1 | 15.7% | +12.3 ±5.0 | +4.72 ±1.71 | 50/13 | 1.5e-06 | 6e-06 | CONFIRMED |
| all+edifice | 3 | 300 | 83.0% ±4.3 | 32.0% | +51.0 ±6.0 | +16.91 ±2.11 | 157/4 | 9.5e-42 | 1.4e-40 | CONFIRMED |
| all+edifice | 5 | 300 | 54.7% ±5.6 | 20.0% | +34.7 ±6.0 | +11.53 ±1.88 | 112/8 | 6.8e-25 | 7.5e-24 | CONFIRMED |
| all+edifice | 7 | 300 | 38.3% ±5.5 | 17.7% | +20.7 ±6.4 | +8.40 ±1.98 | 85/23 | 7.6e-10 | 3.8e-09 | CONFIRMED |

### Scholar-X in a field of Mason — 1000 deals per cell  (substitution, paired by deal; Holm over 15 cells)

| setup | n | deals | win (95% CI) | field win | Δwin pts (95% CI) | Δmargin (95% CI) | up/down | p | Holm p | verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| leaders | 3 | 1000 | 62.5% ±3.0 | 33.5% | +29.0 ±3.9 | +7.18 ±0.80 | 385/95 | 9.9e-43 | 6e-42 | CONFIRMED |
| leaders | 5 | 1000 | 45.4% ±3.1 | 21.2% | +24.2 ±3.8 | +6.49 ±0.72 | 339/97 | 8.3e-33 | 3.3e-32 | CONFIRMED |
| leaders | 7 | 1000 | 40.6% ±3.0 | 13.9% | +26.7 ±3.3 | +7.69 ±0.72 | 314/47 | 6.7e-50 | 5.4e-49 | CONFIRMED |
| cities | 3 | 1000 | 57.3% ±3.1 | 34.7% | +22.6 ±4.0 | +5.71 ±0.78 | 345/119 | 7.2e-27 | 2.2e-26 | CONFIRMED |
| cities | 5 | 1000 | 43.8% ±3.1 | 20.1% | +23.7 ±3.7 | +6.08 ±0.73 | 327/90 | 5.5e-33 | 2.8e-32 | CONFIRMED |
| cities | 7 | 1000 | 43.5% ±3.1 | 12.7% | +30.8 ±3.6 | +8.61 ±0.79 | 367/59 | 1e-55 | 1e-54 | CONFIRMED |
| armada | 3 | 1000 | 55.9% ±3.1 | 33.9% | +22.0 ±3.9 | +8.47 ±1.10 | 337/117 | 4.6e-26 | 9.2e-26 | CONFIRMED |
| armada | 5 | 1000 | 39.3% ±3.0 | 21.0% | +18.3 ±3.6 | +8.11 ±1.02 | 280/97 | 5.3e-22 | 5.3e-22 | CONFIRMED |
| armada | 7 | 1000 | 49.7% ±3.1 | 14.3% | +35.4 ±3.5 | +14.32 ±1.07 | 397/43 | 3.6e-73 | 4.4e-72 | CONFIRMED |
| all | 3 | 1000 | 68.1% ±2.9 | 34.9% | +33.2 ±3.9 | +14.72 ±1.33 | 418/86 | 1.1e-53 | 1e-52 | CONFIRMED |
| all | 5 | 1000 | 60.2% ±3.0 | 19.6% | +40.6 ±3.7 | +17.58 ±1.36 | 468/62 | 2e-78 | 2.7e-77 | CONFIRMED |
| all | 7 | 1000 | 75.6% ±2.7 | 15.0% | +60.6 ±3.3 | +29.03 ±1.42 | 628/22 | 1.1e-155 | 1.6e-154 | CONFIRMED |
| all+edifice | 3 | 1000 | 64.4% ±3.0 | 34.5% | +29.9 ±3.9 | +12.79 ±1.33 | 394/95 | 1.4e-44 | 9.6e-44 | CONFIRMED |
| all+edifice | 5 | 1000 | 53.0% ±3.1 | 19.0% | +34.0 ±3.6 | +15.14 ±1.32 | 400/60 | 4.9e-63 | 5.4e-62 | CONFIRMED |
| all+edifice | 7 | 1000 | 64.0% ±3.0 | 14.4% | +49.6 ±3.5 | +24.71 ±1.39 | 533/37 | 5.7e-114 | 7.9e-113 | CONFIRMED |

The earlier Mason < Scholar gate (head-to-head, `../2026-12-16-scholar-x/`) agrees; this one
is the substitution format the base ladder used. The weakest Oracle cells are at 7 seats
(+8 to +12 points over Scholar-X's 12–16 % fair share), where 250 passes have to cover 6
opponents; 3 seats are +26 to +51.

**Old v new Oracle, held out** (seed 777, the same deals and seats; old = `xold=1`):

| cell | deals | old win | new win | Δwin pts | Δmargin | up/down | sign p |
|---|---|---|---|---|---|---|---|
| all 3p | 100 | 12.0% | 76.0% | +64.0 ±9.9 | +27.44 ±4.18 | 65/1 | 9.1e-19 |
| Armada 5p | 100 | 6.0% | 40.0% | +34.0 ±10.5 | +13.83 ±3.16 | 37/3 | 9.7e-09 |
| all 5p | 100 | 7.0% | 42.0% | +35.0 ±10.2 | +15.73 ±4.18 | 37/2 | 1.4e-09 |

**600 deals (`gate2.sh`, finished 2026-12-16 23:04 CET): all 15 Oracle cells CONFIRMED again**
(`gate-600.md`). Δwin over the field's share: Leaders +27.2 / +14.7 / +8.0, Cities +35.2 / +22.2 /
+11.0, Armada +43.7 / +20.5 / +9.8, all +46.2 / +26.0 / +12.3, all + Edifice +51.0 / +35.5 / +22.5
at 3 / 5 / 7p; the weakest, Leaders 7p, Holm p 4.5e-8. With Scholar-in-Mason (1000 deals) the
ladder holds in all 30 cells, and the expansions were unhidden on 2026-12-17.

Scripts: `gate.sh` (300 deals per Oracle cell round-robin, Scholar-in-Mason 1000 per cell,
the old Oracle on three cells), `gate2.sh` (Oracle cells 300 → 600). Build bg-sw7/bx6. Data
`research/7-wonders/data/expansion-ladder-2026-12-16/gate/`.
