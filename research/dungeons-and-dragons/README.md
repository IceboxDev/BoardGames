# Dungeons & Dragons AI DM research

Playtests of the AI Dungeon Master, run by the adventure pipeline's playtest stage
(`packages/server/src/scripts/dnd-adventure.ts playtest`, logic in `lib/dnd-solo/playtest.ts`).
No research log yet: start `NOTES.md` with the first measured change. See `../README.md` for the layout.

| Path | What |
|---|---|
| `data/runs.log` | One line per bench run (the retired `dnd-solo-bench.ts`). Names a commercial adventure pack: private. |
| `data/playtests/playtest-<pack>-<time>.json` | One report per playtest: per style turns, rolls, fights won, places, leaks, refusals, cost, verdict. Names the pack: private. |

Adventure packs themselves never come here: they live only in the database.
