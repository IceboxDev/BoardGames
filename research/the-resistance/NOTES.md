# The Resistance — AI notes

## 2026-12-17 · LLM operatives (prompt `res-1`)

**The design.** BotC's online AI, carried over:
- one model call per decision (propose / choose / floor line), with every closed choice an enum in a strict schema;
- the bot's notebook is rewritten with every answer;
- its brief comes from its own `playerView` plus the Solver's read from its seat (`ai/brief.ts` `solverRead`: spy odds, best teams; an informed spy gets the teams the table would trust);
- the model-free Analyst (`ai-strategies.ts`) is the stand-in on a timeout, error, refusal, budget cap or missing key.

**The talk.** Talk runs on BotC's floor. A deterministic judge (`ai/floor.ts`) picks who speaks next:
- named by a person +100, by a bot +40;
- in the spotlight +80, leader +60, on the team +40, quiet so far +30;
- −15 per line already said.

With a person at the table a line is said only on "Hear X". With none, each discussion gets `teamTalk` (3) / `missionTalk` (2) floor lines. The only cap is a cost guard (12 lines a round). The leader's pitch follows the proposal.

**Rules for the bots:**
- spies decide their cards on their own (owner ruling: no coordination);
- nothing a bot says is censored;
- nothing in the engine stops a legal move.

**First live check** (dev server, Recruit at 5p, 2026-12-17): ~2.8k prompt tokens → ~100–200 out per call, ~$0.0004 a call on the fast role, 2–3 s each. Bench numbers are still to come:

    cd packages/server && pnpm exec tsx src/scripts/resistance-bench.ts --yes --tier=res-operative --players=5,7,10 --games=4

## 2026-12-19 · No more hivemind (prompt `res-2`)

**The problem (owner):** every bot got the Solver's odds and best teams. Two Resistance seats hold almost the same evidence, so they got almost the same numbers, under a prompt that called them "exact arithmetic" (they rest on assumptions about how spies play). The table voted as a block, talk couldn't compete with a percentage, and Haiku got the same analysis as Opus.

**The change:**
- the brief carries only what is *proven* (`provenFacts` in `ai/brief.ts`, the Solver's core deductions). A spy who knows its partners gets what the table can prove;
- each bot has a temperament (`ai/temperament.ts`): trust, voice, what it reads, how fast it turns. Dealt from the seed and the seat, never the role; each trait's values are dealt like a deck, so every table is mixed;
- the Solver stays in the Coach, the post-game analysis and the Analyst stand-in.

**Yardstick:** `resSplit` in the bench, the share of votes where the Resistance seats alone disagree.

**First comparison** (Recruit, 4 paired deals each at 5 and 7 players, `--seed0=9100`, $0.28 in all, no stand-ins):

| | res-1 (odds) | res-2 (facts + temperament) |
|---|---|---|
| votes not unanimous | 11/34 = 32 % | 25/37 = 68 % |
| Resistance seats split, 5p | 5/17 = 29 % | 3/17 = 18 % |
| Resistance seats split, 7p | 5/17 = 29 % | 13/20 = 65 % |
| teams approved | 31/34 | 35/37 |
| Resistance wins | 4/8 | 5/8 |

Far too few games to judge balance. At 5p the extra split came from the spies (they voted no 32 % of the time, the Resistance 8 %); at 7p it was the other way round (10 % v 31 %), so no steady voting tell shows yet. Watch it in the next run. Nearly every team still passes: Recruit rarely votes a team down. Operative and Mastermind are unmeasured.
