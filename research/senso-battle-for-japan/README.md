# Sensō: Battle for Japan AI research

The research behind Kami, Tenka and Shōgun: search budgets, learned playout and opponent models,
value nets (all null or worse), the posterior deal sampler, and every gate. See `../README.md` for the layout.

| Path | What |
|---|---|
| `NOTES.md` | The Kami log (rewards-phase max^n, ship gates), then the posterior-sampler log (p0). |
| `runs/bench/` | Every `bench.ts` result as JSON (timestamped; the bench's default output). |
| `runs/kami/`, `runs/p0/`, `runs/ab*` | Launch scripts and logs of the Kami gates, the sampler study and the A/B benches. |
| `data/value/` | Value-net samples and fixtures (`collect-value.ts`, `dump-v*-fixture.ts`). |
| `data/policy/` | Playout-policy and opponent-model decisions (`collect-policy.ts`, `collect-board.ts`). |
| `data/p0/` | The sampler's ESS measurements. |

Code: `packages/core/src/games/senso-battle-for-japan/` (`bench.ts`, `mcts/`), trainers in `scripts/senso-train/`.
The shipped weights are `mcts/*-weights*.ts`.
