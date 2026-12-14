# Codenames Mastermind bench (2026-11-16)

Why: production game 63 (2026-11-15, 2 people v 2 Master AI) — the Master clued
BUTTER 1, TADPOLE 1, PLANET 1, SUNRISE 1. At "low" effort Opus barely thinks and
offered only single-word ideas padded with self-rated stretches.

Bench: `packages/server/src/scripts/codenames-bench.ts` — 17 positions (12 seeded
EN/DE boards at open/mid/end + Blue's 5 turns of game 63), a person guesses
(`operatives: [null]`); each clue guessed by the medium/hard/expert operatives
against the real key. "found" = mean own agents touched before stopping/missing.
Profile: anthropic (Opus clue, Sonnet reads/second call, Haiku second reader).

| label | found/clue | avg n | assassin | opponent | bystander | p50 s | p95 s | $/clue |
|---|---|---|---|---|---|---|---|---|
| 1-old-low (prod before) | 1.37 | 1.65 | 0% | 2% | 2% | 7.8 | 13.1 | 0.021 |
| 2-medium | 1.61 | 2.00 | 0% | 2% | 4% | 15.6 | 23.7 | 0.032 |
| 2-medium-again | 1.49 | 1.94 | 0% | 0% | 4% | 16.1 | 25.4 | 0.036 |
| 3-slots | 1.55 | 2.00 | 0% | 0% | 2% | 23.7 | 36.0 | 0.051 |
| 4-slots+second | 1.67 | 2.06 | 0% | 0% | 0% | 22.8 | 44.3 | 0.061 |
| 5-+two readers (ADOPTED) | 1.69 | 2.18 | 0% | 0% | 2% | 22.6 | 34.4 | 0.056 |
| 5-readers-again | 1.82 | 2.18 | 0% | 2% | 4% | 23.2 | 35.5 | 0.057 |
| 6-+resize | 1.63 | 1.94 | 0% | 0% | 0% | 24.3 | 31.9 | 0.056 |
| 7-adopted + medium guessing | 1.51 | 2.18 | 2% | 6% | 2% | 23.8 | 40.8 | 0.058 |

Verdicts:
- Effort low → medium is the big step (+0.18 averaged over two runs).
- Slots + second brainstorm + two readers: 1.76 averaged over two runs vs 1.55 for
  medium alone — won both pairs. Adopted (~23 s typical, ~35 s slowest, ~5.6¢/clue).
- Resize (offer "X k" when reads reach k < n): shrank clues, no gain — removed.
- Medium-effort guessing: worse (an assassin, 6 % opponent) — guessing stays low.
- Noise: one run of 17 positions moves ±0.1; compare labels over ≥ 2 runs.

Game 63 under the adopted setup: JUNGLE 2 / RAINFOREST 2 (FROG, VINE),
MESSENGER 2 (MERCURY, BAG), KIDS 2 / TOY 2 / KINDERGARTEN 2 (CRAYON, WAGON, BAG).

## Every tier as spymaster (2026-11-16, `--tier=…`, same judges)

| tier | found/clue (2 runs) | avg n | assassin | opponent | bystander | p50 s | $/clue |
|---|---|---|---|---|---|---|---|
| Mastermind (expert, adopted) | 1.76 | 2.18 | 0% | 1% | 3% | 23 | 0.056 |
| Mastermind before (low effort) | 1.37 (1 run) | 1.65 | 0% | 2% | 2% | 8 | 0.021 |
| Scout (medium) | 1.30 (1.18, 1.41) | 1.97 | 3% | 10% | 6% | 6 | 0.001 |
| Analyst (hard) | 1.27 (1.22, 1.31) | 1.91 | 1% | 8% | 7% | 4 | 0.007 |
| keyless stand-in (fallback) | 0.29 (1 run) | 1.00 | 0% | 24% | 47% | 0 | 0 |

Scout ≈ Analyst as spymasters (within noise; Analyst a bit safer). The tiers differ
more in guessing (confidence floors), which this bench holds fixed.

## The new top tier (2026-11-16): Mastermind = play-out search, Analyst = the former Mastermind

Judges are now fixed profiles (`judgeProfiles`: fast/0.7, balanced/0.6, smart/0.5), so
renaming tiers doesn't move the yardstick. `--team=ai` = an all-AI team: the clue is
guessed three times by the spymaster's own tier (the game-63 scenario).

People (three judges) — the Mastermind ladder:
| label | found/clue | avg n | p50 s | $/clue | fast / bal / smart |
|---|---|---|---|---|---|
| M1 play-out (3 brainstorms, 8 ideas) | 1.82 | 2.41 | 27.7 | 0.130 | — |
| M2 wide lists (concurrency errors) | 1.84 | 2.59 | 28.0 | 0.145 | — |
| M3 call cap 12 | 1.84 | 2.71 | 33.7 | 0.158 | — |
| M4 refinement round | 1.84 | 2.82 | 47.2 | 0.205 | 1.29 / 2.00 / 2.24 |
| M5 4 lenses + strict screen | 1.98 | 2.88 | 54.8 | 0.227 | 1.35 / 2.12 / 2.47 |
| M6 medium-effort extras | 1.98 | 2.88 | 52.6 | 0.232 | 1.35 / 2.24 / 2.35 |
| M7 + smart "big" list, 3rd look | 1.98 | 2.88 | 53.2 | 0.270 | 1.47 / 2.06 / 2.41 |
| M8 reader-made clues (replaces refine) | 2.00 | 3.18 | 57.7 | 0.256 | 1.41 / 2.18 / 2.41 |
| M9 reader-made triples | 2.04 | 2.88 | 50.1 | 0.237 | 1.35 / 2.24 / 2.53 |
| M9 confirm (2 samples) | 1.94 | 2.76 | 50.0 | 0.238 | 1.32 / 2.12 / 2.38 |
| M10 endgame triples (2 samples) | 1.98 | 2.76 | 49.8 | 0.256 | 1.44 / 2.09 / 2.41 |

For people it plateaus at ~2.0: the fast/0.7 reader stops after one word on most clues
(it rates the 2nd word ~0.5 even when its own reasoning names it), and endgame boards
cap at 2-word clues.

All-AI team (`--team=ai`, 3 guesses per clue by the team's own operative):
| team | found/clue | avg n | assassin | opponent | bystander | p50 s | $/clue |
|---|---|---|---|---|---|---|---|
| old Master (low effort — what game 63 played) | 1.53 | 1.59 | 0% | 0% | 6% | 8.4 | 0.022 |
| Analyst (former Mastermind) | 2.02 | 2.12 | 0% | 0% | 6% | 22.6 | 0.072 |
| **Mastermind** (uncapped) | **2.45** | 2.65 | 0% | 2% | 0% | 48.8 | 0.386 |
| **Mastermind** (62 s search budget) | **2.37** | 2.47 | 0% | 2% | 0% | 44.8 | 0.363 |

(The capped run's one 16 215 s clue is a laptop suspend mid-run, not the code: every
other clue took 36–57 s.)

## Whole games, word dossiers, the "people" stand-ins (2026-11-16)

Whole games (`codenames-games-bench.ts`: our team v Scout, played out; agents found
by our guesses ÷ our clues):
| run | guessers | result |
|---|---|---|
| G1 | people stand-ins (fast, balanced, smart: one per game) | 21/16 = 1.31, won 2 of 3 |
| G2 | all-AI Mastermind team | 34/18 = 1.89, won 4 of 4 |
| G3 + endgame pairs, lower reader-made threshold | all-AI Mastermind team | 51/29 = 1.76, won 6 of 6 (concurrency errors from parallel benches) |
Late-game singles (KETCHUP 1, TOMORROW 1) cost the most; endgame pairs didn't fix it.

Word dossiers (`codenames-dossiers.ts`, `CODENAMES_DOSSIERS`, off by default): $0.0043/word
(305 words $1.31; all ~1,941 ≈ $8). Analyst, people stand-ins: 1.66 plain v 1.57 with
dossiers (clever but obscure clues: HERMES 2, CHEOPS 1). Analyst all-AI team, dossiers
shared with the operative: 2.10 plain v 2.02 shared. Not worth turning on.

"People" are AI stand-ins (fast/0.7, balanced/0.6, smart/0.5), not calibrated against
real players. Real calibration needs room games where people guess AI clues
(`session_replays`); production has none yet.

## The +1 bug, and leftovers (2026-11-16)
- Bug: a leftover pick labelled with its clue's number ("ELECTRIC 3") never matched the
  earlier clue, so it was dropped — 0 of 84 whole-game turns ever used the +1. Fixed
  (`clueWordOf`, tested). Probe: the operative now takes COPPER (left from METAL 3) with
  the +1 at 0.75.
- G4 (+1 fix + leftover valuing): 52/28 = 1.86, won 6 of 6. No turn found more than its
  number: leftovers are rarely identifiable to the operative. Leftover valuing favoured
  bold clues landing one (RING 4→1): now off unless CODENAMES_MASTER_LEFTOVERS=1.
- All-AI team, whole games: 1.89 / 1.76 / 1.86 (16 games, all won).
- G5 (+ whole-game plan brainstorm, smart role, +0.3 bonus to plan clues): 50/27 = 1.85,
  won 6 of 6. Late singles remain (SNAKE 1, LISTEN 1; ARTILLERY 1, WRIST 1). Now opt-in
  (CODENAMES_MASTER_PLAN=1).
- Whole games, all-AI Mastermind team, since the fixes: 1.89 / 1.76 / 1.86 / 1.85 ≈ 1.84
  over 22 games, all won. Plateau.
- G6 (Mastermind's own operative floor 0.5 → 0.35, `CODENAMES_MASTER_FLOOR`): 51/25 = 2.04,
  won 6 of 6 — the first whole-game result above 2. Per game 2.25 / 1.33 / 2.67 / 2.67 /
  1.80 / 2.25. Game 2 includes one stand-in clue (THING 1→0: a failed model call). One
  run of 6 games: per-game spread is wide, so confirm with more games when testing resumes.
- G7 confirmation (same config as G6, on Claude Platform on AWS — `ANTHROPIC_AWS_API_KEY`):
  96/45 = 2.13, won 12 of 12; per game 2.25 / 2.00 / 2.50 / 2.67 / 2.25 / 2.25 / 2.00 /
  2.00 / 2.00 / 1.75 / 2.25 / 2.00. The fixed +1 shows in play: BALLPARK 2→3, WIZARD 1→2.
- **G6 + G7: 147 agents / 70 clues = 2.10 per clue over 18 whole games, all won.** The
  all-AI Mastermind team clears 2. (For people stand-ins the measure stays ~2.0 per
  position, 1.31 whole-game.)

## 2026-11-18 — the ∞ agreement (`closesTheBoard`)

∞ now means exactly "everything left is covered": the clue's targets + the words still owed
from the giver's earlier clues = every agent left (both games, people and AI). The old ∞ uses
(2+ leftovers → ∞; the all-AI play-out ∞ variant) are gone. Bench: `codenames-infinity-bench.ts`,
whole Mastermind games v Scout; every ∞ also guessed as WORD <number>, paired, 6 guesses per arm.

| run | ∞ events with words owed | ∞: found / finished | number: found / finished | bad touches ∞ vs number |
|---|---|---|---|---|
| people (3 profiles) | 14 | 1.32 / 23% | 1.04 / 15% | 4 opp + 1 bys vs 9 bys; no assassin |
| all-AI team | 1 | 2.00 / 0% | 2.00 / 0% | 2 bys vs 0 |

Never worse on agents found in any of the 15 (better in 7). Nothing-owed ∞ (last words) = same as
the number. Games: AI team 6/6 won; people 4/6 (the two losses piled up owed words early).
Weak spot: told ∞, guessers still usually stop before the owed words (finish 23%).

## 2026-11-19 — race-aware confidence (the operative's stop; the spymaster's play-out)

Hypothesis (owner): a fixed confidence floor is wrong — stop by the race (bolder behind, safer
ahead), by what's still face down, by the opponent's rate. Built `core/.../ai/stop-rule.ts`:
race model W(need, their need) from each team's observed rate, optimal stopping over the
operative's listed words, odds per stated-probability band (within / past the clue's number),
a Duet timer model. Benches: `codenames-stop-bench.ts` (classic; `--spymaster`, `--owed`,
`--resample`, `--seeds`), `codenames-duet-stop-bench.ts`. Metric: the race model's win chance
after the turn; paired by position (and by list for same-list rules).

What the Mastermind operative's stated probabilities really mean (s2, 2nd+ listed words):
≥ 0.55 → ours ~97 %; within the number 0.25–0.45 → ours ~55 %, rarely theirs/assassin;
past the number < 0.35 → ours 15–25 %, theirs 23–32 %, assassin 6–10 % (Duet: assassin 19 %).

| run (positions) | race rule v today | v same-list 0.35 floor | note |
|---|---|---|---|
| s2 (104, odds fitted out of fold) | +1.3 (t 1.35) | +0.9 (t 1.2) | |
| s2b (104 resampled, frozen odds) | +0.2 (t 0.3) | +0.2 (t 0.3) | held out |
| s3 (104 fresh seeds, frozen, pre-registered) | −1.2 (t −1.9) | −0.3 (t −0.6) | listed prompt hits more opp cards |
| owed2 (56, owed words) | +1.5 (t 0.8) | +1.5 (t 1.5) | |
| Duet d1 (26) | −1.0 (t −1.1) | −1.1 (t −1.2) | past-number words 19 % assassin |
| spymaster race play-out (62 endgames) | +0.1 (t 0.04) | | picks the same clues |

Robust: floors above 0.35 lose (0.45: −2.8, t −2.3; 0.55: −1.7…−7, t −3 to −5). The 0.35
floor (0.2 when they need one) is already about optimal; the scored long-list prompt is slightly
worse than today's (s3: −0.9, t −2.3). Nothing shipped live: `GuessProfile.stop` defaults to
"floor"; `stop: "score"` and the benches stay for reruns. The spymaster race play-out was removed.

Also tried (2026-11-19), none kept:
- Number-aware hybrid (long list, extra guess for owed words only, floor chosen on s2): s3 −0.2 (t −0.4), owed2 +1.6 (t 0.9).
- Opponent-on-one positions pooled (95): race rule +0.4 (t 0.4), "take every listed word" +0.5 (t 0.4) — today's 0.2 desperate floor already does it.
- All-in Mastermind spymaster when they need one (finish = 1, no assassin ban, leaders as ∞), pre-registered
  on won-this-turn, fresh seeds: stopped for futility at 24 paired — won-now 22.2 % → 18.1 %, Δ win −3.8 (t −0.7);
  ∞ let the operative walk into their last agent (opp-card 9.7 → 11.1 %). Code removed.

## 2026-11-18 — opponent on one: all-in operative (a1), finish-objective spymaster (f0/f1)

Bench data: a team with 1 agent left found it next turn 30/30 (2 left: 15/31, 3 left: 2/20), so
with the other team on one, stopping ≈ losing. Found: the desperate operative was told "use every
guess incl. the +1", but the count line and `capPicks` forbade the +1 on the current clue.

- a1 (160 fresh positions 2v1–5v1, 4 samples, pre-registered won-now): `desperate: "allin"`
  (rank by RELATIVE likelihood, fill every allowed guess, no floor, +1 for any word) v today:
  won-now 24.7 → 23.8 % (Δ −0.9, t −0.9). Stops 27.5 → 8.3 % became bystanders (35 → 53 %):
  once the operative stops, the next words really aren't ours. Bottleneck = the clue
  (3v1 21 %, 4v1 6 %, 5v1 0 %). Kept off (profile option only).
- f0/f1 + f0b/f1b (Mastermind spymaster, its own operative ×4 per clue, fresh seeds 2001–2120,
  pre-registered won-now): play-outs that finish this turn +10 and no assassin ban for a clue
  that ever finishes (`CODENAMES_MASTER_FINISH`) v today. First 118: 39.2 → 43.9 % (t 1.75);
  replication 116: 38.4 → 43.1 % (t 2.04); pooled 234: 38.8 → 43.5 % (+4.7, t 2.66). Race win
  +3.5 both batches; 3v1 gains most (≈ +6). It gives a clue covering every agent left more
  often (3v1 11 → 17 of 40, 4v1 1 → 4). Assassin 0.7 → 1.5 % (losing anyway). SHIPPED default on.
  (The f1b run was killed by memory pressure at 116; the unpaired f0b rest was stopped.)

## Duet AI tuning (2026-12-03)

Goal: a significant (p < 0.05) gain on some Duet benchmark, nothing else worse (cost/time excepted).

1. **Key odds in the guesser** (`key-odds.ts`, `codenames-duet-key-bench.ts`, 56 generated positions,
   Analyst clues): odds in the prompt were WORSE (race −2.66 %, p 0.0001; found −0.28). The own-assassin
   veto alone is neutral → shipped veto only (`duetKey` default "veto").
2. **People's clues** (`codenames-duet-people-bench.ts`, 65 positions from 9 prod games): veto neutral
   (race −0.55, p 0.56); a Duet operative playbook added bystanders (+14.9 %, p 0.0005) → not shipped.
   AI blind guesser ≈ people (1.65 v 1.51 found).
3. **Shared timer for the spymaster — SHIPPED.** The giver read the timer as its own ("6 agents, 6
   tokens: ahead, play safe") although it gives only every other clue. Now `ClueInput.totalAgentsLeft`
   + `duetPace`: own clues ≈ ⌈tokens/2⌉, pace = max(own agents / own clues, all agents / tokens);
   urgency behind > 2, ahead ≤ 1.2; the prompt says so.
   Whole-game bench `codenames-duet-games-bench.ts` (Analyst both seats, 7 tokens, seed-paired):

| | old | pace | Δ | p |
|---|---|---|---|---|
| **won** | 9 % | **24 %** | +15 | **0.0008** (McNemar 18 v 3, 0.0015) |
| agents found | 13.13 | 13.33 | +0.20 | 0.11 |
| found before sudden death | 12.64 | 12.73 | +0.09 | 0.45 |
| assassin | 19 % | 19 % | 0 | 1.0 |
| clues given | 6.99 | 7.00 | | 0.32 |
| $ / game | 0.42 | 0.43 | +0.01 | 0.002 |

   100 pairs = seeds 2000–2039 (first look: 2.5 → 10 %, p 0.08) + 2040–2099 run after that look;
   the 60 extension seeds alone: 15 v 3 discordant wins, p 0.0075 — so the gain is not the peek.
   Guess benches (1, 2) are unaffected (clue input only); classic Codenames untouched.

## Prague (9 turns / 9 mistakes), AI pair — toward "always wins" (2026-12-04)

Games bench `--tokens=9`, Analyst both seats unless noted; `--summary` gives wins + the exact 95 % bound.

| arm | seeds | won | losses |
|---|---|---|---|
| pace (the shared-timer read) | 3000–3039 | 28/40 (70 %) | SD 9, assassin 3 |
| bold (behind from pace 1.4) + owed SD guesser | 3000–3039 | 34/40 (85 %) | SD 5, assassin 1 (paired v pace p 0.08) |
| Mastermind, pace, plain SD | 3000–3019 | 17/20 (85 %), $1.63/game | SD 2, assassin 1 |
| bold + owed SD + final-turn push | 3040–3079 | 32/40 (80 %) | SD 6, assassin 2 |
| + close-out (last 2–3 agents in one clue) | 3040–3079 | 28/40 (70 %) | dropped (paired −10, p 0.21) |
| bolder (`DUET_PACE.behind` 0) | 3040–3079 | 30/40 (75 %) | not better |
| bold + 2 guess votes (`votes: 2`, mean confidence) | 3040–3079 | 34/40 (85 %) | p 0.53 v bold, more clues, fewer tokens left |
| Mastermind bold | 3040–3079 | 38/40 (95 %), ~$1.6/game | assassin 1 (0.40 4th pick), SD 1 |
| bold + per-turn extras (`duetExtras` 6: next listed word while agent ≥ 6× assassin chance) | 3040–3079 | 30/40 (75 %) | assassin 5, SD 5 — worse (paired −5, assassins 2 → 5) |
| bold + whole-side plan (`DUET_PLAN`: split the side into ~ownClues groups, hardest words early) | 3040–3079 | 31/40 (77.5 %) | assassin 5, SD 4 — no better (p 0.77) |
| bold + Duet read pricing (`DUET_READ`: a bystander after a find free, unread target 0.05) | 3040–3079 | 34/40 (85 %) | assassin 1, SD 5 — +5, p 0.53, agents found +0.05 |
| bold + commit (`duetCommit` 4: within the number while agent ≥ 4× assassin) — baseline void, see overhaul | 3040–3079 | 29/40 (72.5 %) | assassin 5, SD 6; −7.5 v the contaminated bold, p 0.37 |
| Mastermind bold + `duetFloor` 0.5 (validation) | 3080–3159 | 63/80 (78.8 %) | SD 11, assassin 6 — the 95 % above was luck |

Verdict (2026-12-04): Prague tops out around 80 % for the AI pair, Mastermind or Analyst. 12 of the 17 validation
losses reached sudden death one or two agents short (13–14 found); the assassins came from the final-turn push
(0.27 / 0.42 picks at one token left), one SD pick at 0.25–0.30 and two ordinary picks at 0.50. A 100 % run over a
significant sample (≥ 40 straight wins needs a loss rate under ~2 %) is out of reach of guess and stop tuning: the
pair spends its 9 turns on ~1.8-word clues, so the gap is clue size, not guessing.

Clue size, all Prague games (A = Analyst 2,418 clues, M = Mastermind 1,147): agents found per clue by its number —
1: 1.00 / 1.01 · 2: 1.80 / 1.78 (all found 81 % / 79 %) · 3: 2.63 / 2.60 (65 % / 68 %) · 4: 3.88 / 3.45.
29 % (A) and 26 % (M) of clues are "1" — mostly a side's last agent, which only that side's key can clue; the close-out
arm (clue the last 2–3 together sooner) lost 10 points. Mastermind's search gives a few more 3s and 4s but lands
each size no better than the Analyst, so a bigger search does not buy bigger clues that work.

Pieces measured on their own:
- Sudden death (`codenames-duet-sd-bench.ts`, 72 replayed positions with 1–3 agents left): plain 13.9 % →
  owed-clue read + key odds (`suddenDeathGuess`) 20.8 % (positions better 12 / worse 4, sign p 0.077).
  With 1 agent left 28 % → 40 %. Sudden death is close to a coin toss at best: the route to ~100 % is not reaching it.
- Final turn push (`--endgame`, 77 positions at one token left, the final clue shared by the arms):
  stop 61.0 % → push 66.9 % (better 9 / worse 1, sign p 0.0215).
- Where the turns go (bold, 40 games): clues average 1.76 words; 56 clues were a side's LAST agent alone and
  34 more were "1" with 2 left. Guess accuracy outside SD: 565 agents, 14 bystanders, 1 assassin.

## Bench overhaul (2026-12-04, after the review)

**The p9c comparisons are void.** The games bench set its arm switches as process globals whenever ANY arm
in the run matched (`if (ARMS.some(a => a.startsWith("bold"))) DUET_PACE.behind = …`). Row order in
`duet-games.jsonl` shows which arms shared a process:
- `p9c bold` + `p9c close` interleave (rows 302–383): the "bold" baseline ran WITH close-out. Same config,
  32 v 28 wins — that gap is the noise of one config.
- `p9c bolder` + `p9c bold-vote` interleave (rows 384–460): one `behind` for both.
- `extra`, `plan`, `read`, `commit` were all compared against that close-out baseline.
Still valid: g7 old → pace (arm difference per input, not global), and the frozen-position results
(sudden-death guesser, final-turn push).

**What changed**
- Tuning travels with each input: `ClueInput.duetTuning` (behind / plan / read), the arm's own
  `GuessProfile`. `DUET_READ` / `DUET_PLAN` are gone and `DUET_PACE` is read-only.
- `src/scripts/codenames-duet-arms.ts`: one arm grammar for every Duet bench (`bold-read-floor0.55`,
  `bold#2` = replica), unknown parts refused, a config hash per arm, two names for one config refused
  (unless replicas), `playOut` shared by the games bench and the position benches.
- Every v2 row records `config`, `hash`, `tokens`, `meta` (git sha, dirty flag + diff hash, models,
  CODENAMES_* env), each guess's WHOLE read with key odds (`guesses`), each clue's candidates
  (`clueNotes`), stand-in counts. A label + arm refuses rows of another config. `--table` / `--summary`
  warn on v1 (unrecorded, possibly contaminated) rows, print the SPRT on discordant games and the
  straight-win bar (under 5 % losses: 59 straight; under 1 %: 299). `--sprt` stops a run once decided.
- `src/scripts/codenames-duet-calibrate.ts` (offline, free): replays the logged games, fits P(agent) and
  P(assassin) for a listed word (`games/codenames-duet-pick.ts` features), a win table, and scores the
  fitted rule against what the guessers did on held-out seeds. `--write` saves the model for "fit" arms
  (`GuessProfile.duetPick`: touch the next word while P(agent)·ΔW ≥ P(assassin)·W).
- `codenames-duet-sd-bench.ts --clue`: frozen clue phases 2–4 tokens from the end, each arm's spymaster
  plays to the end (989 positions in p9/p9c/p9cx/p9v). Old arm names still work.

**First fit** (525 games, 7,868 turn picks, held out on odd seeds; `duet-pick-model.json`):
- P(agent): raw confidence is badly underconfident (stated 54 % → 88 % agents, 70 % → 96 %). Log-loss raw
  0.287, binned confidence 0.112, fitted 0.110 — the key odds add little over a calibrated confidence.
- P(assassin): only 19 assassins in all touched turn picks (11 train / 8 held out): the guessers already
  avoid them; most assassin LOSSES are in sudden death and the final turn. The fit is thin.
- Win table (turn start, agents hidden × tokens left): 1 hidden with 1 token 100 % (n174); 2 hidden with
  1 token 53 % (n102); sudden death with 1 hidden 40 % (n97), 2 hidden 29 % (n34).
  Raw cells were non-monotone near 100 % (2 hidden 99 %, 1 hidden 95 % on 19 games), which made one more
  agent look worse and stopped every pick; the priced table is shrunk toward a logistic model and
  pooled to be non-increasing in agents.
- Rule against the guessers (held out): it would skip 41 agents and 13 bystanders that were taken, to avoid
  1 assassin — in states the table already scores as won. Whether it would go FURTHER than the guessers
  needs v2 rows (whole reads); there were none yet.

## First clean runs on the overhauled bench (2026-12-04 evening)

**Void games.** A provider outage (connect timeouts, 17:44–18:04 UTC) made 13 of p9n's 120 games stand-in
games — 12 of them losses. A game where any call fell back to the stand-in measured the fallback, not the
arm: both benches now leave such rows out of `--table` / `--summary` (`--keep-void` counts them), the games
bench replays it once in the same run and the next run of the command fills it. Clue calls that run past
58 s and fall back to the "quick" clue are NOT counted as stand-ins (yet).

**p9n** (Analyst, seeds 3160–3199, 34 clean seeds): `bold` 31/34 (91 %), its exact replica `bold#2`
25/34 (74 %), `bold-fit` (the fitted pick rule) 28/34 (82 %).
- The replica pair differs by 17.6 points, paired p 0.03, SPRT "decided" — two runs of ONE config. A
  40-game whole-game comparison cannot resolve anything under ~20 points; pooled, `bold` is ~82 % (56/68).
- `bold-fit` v `bold`: −2 / +5 discordant, assassins 3 → 8 over all 40 (incl. void) — the fitted assassin
  model (12 training assassins) prices assassins near zero and touches more. Not adopted.
- Clean losses (19 over the three arms): 10 sudden death ONE agent short (found 14), 1 SD at 13,
  6 assassins on a 0.2–0.45 pick with 1 token left (the final-turn push), 1 assassin in SD, 1 at 0.5 early.
  16 / 19 losses are "one agent short at the end": the lever is pace (one more agent over the game).
- Clue sizes (clean p9n): with 2 of a side's agents left the giver says "1" 73 times, "2" 45 times;
  3+ ideas were among the candidates on only 192 of 920 turns.

**Refit with v2 reads** (660 games): rule v guessers on held out seeds — 3a skips 67 agents / 17 bystanders /
3 assassins; 3b would add 23 agents, 8 bystanders, 0 assassins where the guessers stopped (30 turns). Win table
at the start: 78 % (n660), matches the bench.

**c9** (`--clue --at=3`, 72 p9v positions × 2 samples, Analyst, 16 void play-outs out): bold 84.0 % v bold-read 77.1 %
(better 4 / worse 11, sign p 0.12, SPRT not better) — worse; bold v bold-plan 82.6 → 79.2 % (6 / 9, p 0.61) — no better.
Neither the Duet read pricing nor the whole-side plan is the missing agent.

**c10**: `--clue --at=4`, 197 positions from p9v + p9n, bold v bolder (behind 0 — the "bolder" arm was
only ever measured in the contaminated p9c block). Another outage voided 110 of 394 play-outs; on the 142
clean pairs bold 75.4 % v bolder 76.1 % (better 16 / worse 15, sign p 1.0). Pushing for bigger clues does not
buy the missing agent either.

**Verdict (2026-12-05).** Every lever measured cleanly is null or worse: guess rule (fit), Duet read pricing,
whole-side plan, bolder sizing; earlier Mastermind validation 78.8 % on 80. The AI pair wins Prague ~80 %
(pooled clean bold 82 %, frozen-position baselines 75–84 %). 40 straight wins needs a loss rate near 2 %:
a step change in the models' clue-finding, not tuning. Stop spending on Prague arms until a new model or a
new idea for finding 3-word clues among a side's leftovers is on the table.

**c11** (the new idea: `hunt`, 2026-12-05): with 2–5 of a side's agents left, every pair / triple / the whole
rest is handed to reader models for a clue linking exactly those, and the answers join the ideas the guesser
test-reads (`DuetClueTuning.hunt`, `huntLeftovers` in `codenames-agent.ts`, arm `bold-hunt`). `--clue --at=2,3`,
p9v + p9n, `--per-game=1`; reaped once at ~133 play-outs, resumed as a systemd user unit (out of the reaper's
reach) and finished. 187 clean positions (2 void out): bold 77.0 % v bold-hunt 78.6 % (paired t 0.73, better 10 /
worse 7, sign p 0.63, SPRT continue); agents found 14.61 v 14.63; $15.90 v $20.00 (+26 %). Null: the readers'
clues for the leftovers are no better than the ones the Analyst already brainstorms. Not adopted.

**Prague parked (2026-12-05).** Five levers, all null: fit, read, plan, bolder, hunt. ~82 % is where the
current models stand; 40/40 needs a model that finds 3-word clues among leftovers that its guesser reads.
Re-run c11-style frozen positions (`--clue --at=2,3 --arms=bold,<new>`) first whenever a new model lands.

**c12 — a new model: Fable 5.2 (2026-12-05).** Same 189 positions as c11, arm `bold`, the Analyst on
`CODENAMES_MODEL_HARD=anthropic:claude-fable-5-2` (clue giver AND guesser; the "bold" brainstorm stays on
Sonnet 5.5). Paired with c11's Opus 5.5 `bold` rows (`scratchpad pair.py`, newest row per label/arm/id, voids out):
187 positions, Opus 77.0 % v Fable 87.2 %, better 21 / worse 2, sign p 0.0001; found 14.61 v 14.77. The first
lever that moves Prague. Cost not known: pricing.ts has no Fable 5.2 entry (ledger shows `$?`).
Next: whole games, label f1, seeds 3200–3239, `bold` on Fable.

**f1 — whole games on Fable 5.2** (label f1, seeds 3200–3239, `bold`, `CODENAMES_MODEL_HARD=fable-5-2`):
37/40 (92.5 %), 0 void; losses 1 assassin, 2 sudden death (3202 found 13, 3225 14, 3231 14); streak 8.
Opus `bold` whole games: p9n 32/35 (91.4 %), p9 34/40 (85 %) — 40 games can't separate them; the frozen
positions (c12, +10 points, p 0.0001) can. Games ran ~2× faster than on Opus (40 in ~50 min at --parallel=4).
**c13**: same as c12 plus the "bold" brainstorm on Fable (`CODENAMES_MODEL_IDEAS`) — the only call of
the AI pair still off Fable (test reads already use the guesser's tier).
c13 result (185 paired, 2 void out): c12 87.0 % v c13 84.9 % (better 3 / worse 7, p 0.34) — the brainstorm on
Fable buys nothing; it stays on Sonnet. c11 (Opus) v c13: 76.3 v 84.9 %, 18 / 2, p 0.0004 — Fable's gain replicates.
**c14**: on Fable, `bold` v `bold-hunt` in one label (hunt was null on Opus, c11; re-asked with the stronger giver).
c14 result (187 paired, 1 void out): on Fable, bold 84.0 % v bold-hunt 86.6 % (better 12 / worse 7, sign p 0.36,
t 1.15); found 14.77 v 14.79. Pooled with c11 (Opus, 10 / 7): 22 / 14, still not significant. The replica gap
(c12 bold v c14 bold, identical config and model) is 87.2 v 84.0 %, 4 / 10 — the same size as hunt's effect.
Not adopted. **State (2026-12-05 06:00):** Fable 5.2 as the Analyst is the only real gain (+9–10 points on
positions, twice); whole games 37/40. Switching the live Analyst to Fable is a product decision (price unknown:
add it to pricing.ts first). 40/40 still out of reach; nothing else queued.
**e15** (`--endgame`, 469 final turns from p9v + p9n + f1, Fable, 1 sample, 0 void) — f1's 3 losses all ended on a
low-confidence pick (0.45 assassin; SD at 0.55 / 0.2 / 0.13). bold 64.2 % v bold-stopfinal 64.6 % (12 / 10,
p 0.83) v bold-vote 63.5 % (2 / 5, p 0.45). The final-turn rule is not the lever either: by then the position is
already lost or won. Prague on Fable ≈ 87–92 %; nothing queued.

**c17 / c18 (2026-12-05, Fable, `value` arm = clue chosen by win-table value of a played-out read, `--fit=duet-pick-model.json`).**
c17 (`--at=2,3`, 188 positions, 2 samples each): bold#4 83.2 % v bold-value 87.8 % — Δ +4.5 ± 3.0, t 2.93, 18 better / 5 worse, sign p 0.011, SPRT better.
c18 (`--at=5,6`, 196 positions, 1 sample): bold#5 89.3 % v bold-value 90.8 % — Δ +1.5 ± 4.8, t 0.62 (13 / 10). First engineering lever with a significant gain; whole games next (f2: seeds 3240–3279, bold v bold-value, 4 parallel).
**f2** (whole games, Fable, seeds 3240–3279): bold 38/40 v bold-value 36/40 (discordant 1 v 3, SPRT continue) — noise at 40 games. Fable bold over f1+f2: 75/80 (93.8 %). 8 of 9 losses across f1+f2 reached sudden death ONE agent short (14 found); the value pick's frozen-position gain did not show here. f3 (3280–3359, both arms) running to sharpen it.
**f3** (Fable, 3280–3359; a DNS outage 14:40–15:33 voided 56 games, replayed by f3b): before replays bold 65/72 (90.3 %, SD 6, assassin 1) v bold-value 63/70 (90.0 %, assassin 5, SD 2); discordant 6 v 5. The value pick does NOT carry to whole games and roughly quintuples assassin losses (f2+f3: 6 v 1) — its two read samples underprice the assassin. Not adopted. Fable bold over f1–f3: 140/152 (92.1 %); its losses are sudden death one agent short.
**f4** (Fable, 3360–3439; DNS outage + a 20 h suspend voided 246 games, all replayed): bold 73/80 (SD 6, assassin 1) v bold-value-safe 75/80 (assassin 3, SD 2); discordant 3 v 5, p 0.48. Over f2–f4 the value family has half bold's SD losses (7 v 14) but far more assassins (9 v 2). 5 of those 9 assassins were the SECOND pick of a 2-clue at exactly 0.5 — the value pick favours clues whose second target is weak, and the guesser fills it at the floor. Next: f5 bold-value-safe v bold-value-safe-floor0.6.
**f5** (Fable, 3440–3519, 0 void): bold-value-safe 78/80 (97.5 %, SD 2) v +floor0.6 75/80 (assassin 3, SD 2) — the higher floor is not the fix (discordant 5 v 2). Value-safe over f4+f5: 153/160 (95.6 %) v bold f1–f4 221/240 (92.1 %). f6: bold v bold-value-safe on 3520–3599 to confirm.
**f6** (Fable, 3520–3599, 0 void): bold 75/80 (assassin 3, SD 2) v bold-value-safe 73/80 (SD 6, assassin 1); discordant 7 v 5. Paired over f4+f6: 148/160 each — value-safe is NOT better; f5's 97.5 % was luck. Fable bold over f1–f4+f6: 296/320 (92.5 %). Next: Mastermind (expert search) on Fable, f7, seeds 3520–3559, paired with f6 bold.
**f7** (Mastermind tier on Fable — `--tier=codenames-expert`, CODENAMES_MODEL_EXPERT=fable — seeds 3520–3559, 0 void): **39/40 (97.5 %)**, 1 assassin (3541); f6 bold on the same seeds 36/40; discordant 4 v 1 (sign p 0.38). Priced spend $9 (Sonnet brainstorms) + unpriced Fable. f8: Mastermind on 3600–3679 to validate the rate.
**f8** (Mastermind on Fable, 3600–3679, 0 void; OOM-killed twice by other load, resumed): **79/80**, 1 assassin (3626, 11 found). Mastermind on Fable over f7+f8: **118/120 (98.3 %)**, both losses assassins, no sudden-death loss. f9 = pre-registered 40/40 test on fresh seeds 3680–3719.
**f9** (Mastermind on Fable, 3680–3719, stopped at 24 games): 21/24, three assassins — every one a guess at 0.50–0.55 (oyster 0.55 as the 3rd of TOADSTOOL 3; guitar 0.55; canary 0.50). With f7/f8: 5 Mastermind losses, all assassins, 4 of 5 on picks ≤ 0.55 that the Mastermind's 0.35 floor (CODENAMES_MASTER_FLOOR) allowed; no sudden-death losses, so tempo can pay for a stricter floor. f10: CODENAMES_MASTER_FLOOR=0.6, fresh seeds 3720–3759, the 40/40 attempt.
**f10** (Mastermind on Fable, CODENAMES_MASTER_FLOOR=0.6, 3720–3759, 0 void): 39/40, 1 sudden death (3734, 14 found), no assassin. Mastermind on Fable overall f7–f10: 178/184 (96.7 %); floor 0.35 139/144 v floor 0.6 39/40 — not separable. A true ~97–98 % wins 40 straight only 30–45 % of the time.
**2026-12-07 bench fixes.** (1) `pricing.ts`: Fable 5.2 $8 / $40, cache read $0.20, write $10 (platform.claude.com pricing; Claude Platform on AWS bills the same); Sonnet 5.5 cache read corrected 0.2 → 0.1. Priced in hindsight: Codenames Fable calls Dec 3–7 ≈ $1,525 (+ $828 other models); the Mastermind on Fable ≈ $3.2 Fable + $0.24 Sonnet ≈ **$3.5 a game**. (2) The operative's stop rule is arm config, not env: `opfloor<x>` (replaces CODENAMES_MASTER_FLOOR, removed) and `tempo[<x>]` (after opfloor: while more than x (1.45) agents are left per token after this turn, picks down to 0.35 are touched) — `OperativeTuning`, applied to the guesser AND the spymaster's play-outs (`operativeProfile`). (3) Config hash includes the behaviour env (models, CODENAMES_*, AI_PROFILE): rows from today on hash differently from older rows of the same arm. (4) `--table`: `--base=label:arm --vs=label:arm` pairs across labels; new rows "assassin exposure ×100" (per game: Σ touched words' miss chance by stated confidence × the key's assassin share, ×0.25 — fitted on f1–f10, 11 real assassins) and "reached sudden death %". f6:bold v f7:bold: exposure 2.07 → 2.67 (p 0.013) and SD 20 % → 0 % (p 0.003) separate in 40 games where won % cannot (p 0.18). f12 queued after f11: bold-opfloor0.6-tempo on 3720–3799, paired against f10 / f11 (floor 0.6).
**f11** (Mastermind on Fable, env floor 0.6, 3760–3799, 0 void): 39/40, 1 assassin (3797: brick 0.6, key assassin 0.33 — key odds don't separate: extra picks < 0.8 with key assassin ≥ 0.25 were the assassin 1 / 105 v 4 / 899 under 0.15). Floor 0.6: 78/80; Mastermind on Fable overall 217/224 (96.9 %).
**f12** (tempo, pace 1.45 any time) stopped after 1 game: lost 3720 to a 0.55 assassin at 8 tokens — the rule fired early, where 15 over 8 is "behind" by arithmetic (67 of the 77 picks it would have kept in f7–f9 were early). Now endgame-only: ≤ 5 tokens after the turn, pace > 1.2 (in sample: 20 agents, 3 bystanders, 0 assassins kept). f12b = that, 3720–3799, paired against f10 / f11.
**f12b paused 2026-12-07 18:01** (owner offline) at 18/18 won, 0 void. Resume: same command, same label, code unchanged (hash must match):
`CODENAMES_MODEL_HARD=CODENAMES_MODEL_EXPERT=anthropic:claude-fable-5-2 … codenames-duet-games-bench.ts --yes --label=f12b --tier=codenames-expert --games=80 --from=3720 --arms=bold-opfloor0.6-tempo --tokens=9 --parallel=3` — it plays only the missing seeds.
**f12b DONE 2026-12-07 21:39: 80/80** (Mastermind on Fable, `bold-opfloor0.6-tempo` = floor 0.6, endgame tempo ≤5 tokens after / pace >1.2 → floor 0.35; seeds 3720–3799, 0 void; paused 18:01–18:48 for the owner offline, resumed by label). 95 % upper bound on the loss rate 4.5 %. Paired on the same seeds: v f10 (floor 0.6) 40/40 v 39/40, tokens left +0.42 (p 0.005), clues −0.40 (p 0.008); v f11 40/40 v 39/40. Discordant 2–0 overall: suggestive, not significant (SPRT continue). Exposure flat (1.66 v 1.55, 1.53 v 1.49). Tempo pace/within were chosen in sample on f7–f9 and f10's loss is one of its seeds; f11's 40 seeds were not used for tuning. Cost ≈ $3.3–3.4 a game (Fable priced; f10/f11's $0.24 is unpriced Fable).
