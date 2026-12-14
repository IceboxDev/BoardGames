# Codenames and Codenames: Duet AI research

The tier ladder (Scout, Analyst, Mastermind), the position bench, ∞ clues, stop rules,
and Duet's campaign benches (f2–f12b, the 80/80 Prague run). See `../README.md` for the layout.

| Path | What |
|---|---|
| `NOTES.md` | The research log, both games. |
| `data/results.jsonl` | Position bench (`codenames-bench.ts`). |
| `data/duet-games.jsonl`, `data/duet-sd.jsonl` | Duet whole games and frozen positions (`codenames-duet-games-bench.ts`, `-sd-bench.ts`). |
| `data/f*.log` | Logs of the Duet campaign runs. |
| `data/duet-prod-games.json` | Production Duet games (private). |
| `data/dossiers.json` | Word dossiers (`codenames-dossiers.ts`). |

Code: `packages/server/src/scripts/codenames-*.ts`, `packages/server/src/games/codenames-agent.ts`,
`packages/core/src/games/codenames/ai/`.
