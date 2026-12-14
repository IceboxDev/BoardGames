# Decrypto AI research

The Mastermind search (exposure pricing, grouped readers), the interception bench, the
owner's clue strategies that measured null, and (2026-12-13) the bench overhaul:
frozen item sets, run meta in every row, void games, paired tables, calibration — and the
benches for what games turn on (tiebreak, trajectory, arbiter, contested leak positions).
See `../README.md` for the layout.

| Path | What |
|---|---|
| `NOTES.md` | The research log. |
| `data/games.jsonl` | Whole AI-vs-AI games (`decrypto-bench.ts`); source of the trainer's drills, the item sets and the calibration. v2 rows carry `meta`, config `hashes` and `void`. |
| `data/intercepts.jsonl` | Interception bench rows (`decrypto-intercepts.ts`). v2 rows: `set`, `split`, `arm`, `hash`, `meta`, `void`. |
| `data/intercept-items-v1.json` | Frozen: the 156 non-void items the 11-23 i1/i2 runs guessed. |
| `data/intercept-items-v2.json` | Frozen: v1 + 244 spread over the rest (400; tune 292 / holdout 108 by hash of the id). |
| `data/positions.jsonl` | Leak bench rows (`decrypto-positions.ts`): each arm encrypts, fixed judges decode / intercept. |
| `data/leak-positions-v1.json` | Frozen: 120 encrypt positions, rounds 2–4 (tune 94 / holdout 26). |
| `data/leak-positions-v2.json` | Frozen: the 36 v1 tune positions l1 showed contested (mixed outcomes); judge fresh runs only — re-tabling l1 on them is selection-biased. |
| `data/tiebreak.jsonl` | Keyword-tiebreak rows (`decrypto-tiebreak.ts`): each arm's `nameKeywords`, scored by the rulebook matcher. |
| `data/tiebreak-states-v1.json` | Frozen: both teams' end-of-game tables of all 256 non-void bench games (512; tune 398 / holdout 114, split by game; 180 from level games). No column reads (those games kept no notes). |
| `data/trajectory.jsonl` | Interceptor-variant games (`decrypto-trajectory.ts`): the arm transmits rounds 1–5, one fixed interceptor; rounds survived. |
| `data/arbiter.jsonl` | `decrypto-intercepts.ts --arbiter`: one more adjudication on items two recorded arms guessed differently. |

Code: `packages/server/src/scripts/decrypto-*.ts` (shared: `decrypto-bench-lib.ts`, stats in
`bench-stats.ts`), `packages/server/src/games/decrypto-mastermind.ts`, calibration in
`packages/server/src/games/decrypto-calibration.ts` (+ `.generated.ts`, written by
`decrypto-calibrate.ts --write`, free).

Which bench for which question:
- A guesser change → `decrypto-intercepts.ts` (±1.9 points at 292 items; a replica flips ~10 % of items).
- A naming change → `decrypto-tiebreak.ts` (35 % of AI-v-AI games end level).
- An encryptor change → `decrypto-trajectory.ts` first (whole-game concealment); the leak bench
  (`decrypto-positions.ts`, `--only=v2` for contested positions, per-judge reads and a soft
  leak from judges' chances) only to see why.

Rules (from the Codenames overhaul, research/codenames/NOTES.md 2026-12-04):
- Compare arms only with `--table` (paired on the same items / positions, exact sign test, SPRT).
- An arm's settings travel in its name (`decrypto-expert:fable+cal`); never set a behaviour env
  var for one arm of a multi-arm run.
- Decide on the tune split; check the holdout once, after deciding.
- A replica (`x#2`) gives the noise floor; a label + arm refuses rows of another config.
