# The Hunger AI research

The research behind Lilith, Dracula, Strigoi and Nosferatu: C++ search tuning, the Rose run,
the CMA-ES plans that became Lilith at 5–6p, and the failed neural-net and learned-policy attempts.
See `../README.md` for the layout.

| Path | What |
|---|---|
| `NOTES.md` | The research log. Read it before touching the AI. |
| `runs/*.json`, `runs/*.txt` | Gate and duel results (paired Δwin per table size). |
| `runs/lilith/` | Lilith's scripts, logs and best plans (`exec/p5-best.txt`, `p6-best.txt` = `LILITH_PLAN_5P/6P`). |
| `runs/value/` | The value net's reports. |
| `data/lilith/` | CMA-ES runs, learned-policy loop data and nets, gate sweeps (4.8 GB). |
| `data/value/` | Value-net self-play shards and weights (`gen-value.ts`, `train_value.py`). |
| `data/replays/` | Production games decoded for behaviour study (private). |

Code: `cpp/the-hunger/` (engine, `hg duel`, `train/`), `packages/core/src/games/the-hunger/search/` and `bench.ts`.
Caches: `scratch/cache/the-hunger/` (`bench/` for bench.ts, `cpp/` for `hg duel --cache`).
