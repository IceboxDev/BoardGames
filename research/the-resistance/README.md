# The Resistance AI research

The LLM operatives (Recruit / Operative / Mastermind) at all-AI tables. See `../README.md` for the layout.

| Path | What |
|---|---|
| `NOTES.md` | The research log. |
| `data/games.jsonl` | All-AI table games (`resistance-bench.ts`). |
| `data/<label>/` | Per-game transcripts (characters, history, talk, notebooks) for reading. |

Code: `packages/server/src/scripts/resistance-bench.ts`, `packages/server/src/games/resistance-{agent,prompts}.ts`, `packages/core/src/games/the-resistance/ai/`.
