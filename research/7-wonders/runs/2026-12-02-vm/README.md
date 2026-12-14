# 2026-12-02 VM runs (legacy `sw7 duel` logs)

Copied from the Allude VM (`~/bg-sw7`), sha1-verified. These predate `sw7 arena`:
their `=== …` header lines record only the positional `duel` arguments
(`n games worlds cands threads seed0 mw iters explore tcands`) and `SW7_SELFX`.
**The environment variables that changed the search are not in the logs** —
the table below reconstructs them from the session. Treat it as the only key.

Binaries (`~/bg-sw7/bN/build/sw7`, built from the laptop tree at the time):

| Binary | What changed |
|---|---|
| `build` | flat search v1, old leaky determinizer |
| `next` | flat + `mw` argument |
| `b2` | tree search (SO-ISMCTS) |
| `b3` | CMA-ES `tune` command |
| `b4` | `SW7_PEEK=1` (sees everything) |
| `b5` | peek levels 2 (true hands) / 3 (true later decks) |
| `b6` | `SW7_SELFX` (tuned own weights) |
| `b7` | inference from Architect picks (with the tie/free-card bugs) |
| `b8` | `SW7_FAST=1` (later Ages without hate-draft), fresh world per pass |
| `b9` | `SW7_GAMES` (replay chosen deals) |
| `b10` | inference fixes; a fixed set of worlds per decision, cycled |
| `b11` | cheaper inference (tries 32, restarts 3) |
| `b12` | `SW7_FAST=2` (later Ages also without the economy term) |
| `b13` | value net v1 leaves (`SW7_NET`) |
| `b14` | hybrid leaves (`SW7_HYBRID`: finish the Age, then the net) |
| `b15` | value net v2 features (943) |
| `b16` | inference swap-repair |
| `b17` | observation branching (`SW7_OBS`) |

| Log | Binary | Environment | Notes |
|---|---|---|---|
| v1 | build | — | flat, 3/5/7p, 24 games |
| scale | build | — | worlds 128 / cands 20 |
| margin | next | — | mw 0.05 / 1 |
| tree | b2 | — | 600 passes |
| tune3..7 | b3 | — | CMA-ES of own weights vs n-1 Architects |
| peek | b4 | SW7_PEEK=1 | ceiling |
| peek2, peek3 | b5 | SW7_PEEK=2 / 3 | ceilings, flat |
| self7, base7 | b6 | SW7_SELFX=x7 / 0 | |
| inf, noinf | b7 | — / SW7_NOINFER=1 | flat, 3/5/7p |
| t4, t5, t7 | b7 | — | tree 1.5k/3k |
| f5 | b8 | SW7_FAST=1 | |
| big | b8 | SW7_FAST=1 | tree 10k, 5p then 7p |
| hard5 | b9 | SW7_FAST=1 SW7_GAMES=6,36 | 30k passes on two deals |
| g6* | b9 | SW7_FAST=1 SW7_GAMES=6 | one deal each — n=1, no conclusions |
| peek6, peek6t | b9 | SW7_PEEK=1 SW7_GAMES=6 | |
| combo | b9 | SW7_FAST=1 | killed, no result |
| combo2 | b10 | SW7_FAST=1 | 64 cycled worlds |
| abA, abB | b11 | SW7_FAST=1 | earlier 1000-world attempt killed; these are 300 worlds |
| w2k | b11 | SW7_FAST=1 | seed set 141 |
| b8s | b8 | SW7_FAST=1 | seed set 141 |
| s6base, s7base, s7self | b11 | SW7_FAST=1 (+SELFX) | |
| lvl2 | b12 | SW7_FAST=2 | first section is a stray 32-world run |
| lvl1 | b12 | SW7_FAST=1 | |
| lvl2b | b14 | SW7_FAST=2 | |
| net3k, net30k | b13 | SW7_NET=net1 | net30k killed |
| hyb | b14 | SW7_FAST=1 SW7_NET=net1 SW7_HYBRID=1 | |
| six10k | b14 | SW7_FAST=1 | |
| hyb2, pure2 | b15 | SW7_FAST=1 SW7_NET=net2 (+HYBRID for hyb2) | |
| hyb7, hyb7big | b15 | SW7_FAST=1 SW7_NET=net2 SW7_HYBRID=1 | 10k / 50k |
| pk2h, pk3h | b15 | + SW7_PEEK=2 / 3 | ceilings |
| noinf7h | b15 | + SW7_NOINFER=1 | |
| rep7, h4big, h5big | b16 | SW7_FAST=1 SW7_NET=net2 SW7_HYBRID=1 | |
| obs5, obs7 | b17 | + SW7_OBS=1 | |

`val/`: value-net generation and training logs (v1 = `gen.log`/`train.log`,
v2 = `gen2.log`/`train2.log`). The data files (~9 GB) were not copied; they
regenerate from `sw7 valdata` with the seeds in `val/run*.sh`.

From now on runs are `sw7 arena` JSONL files: every setting, the source hash and
git state are in the file itself, and `cpp/seven-wonders/bench/compare.py`
pairs two runs deal for deal.
