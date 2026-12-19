# Blood on the Clocktower AI bots — bench notes

Two benches, both under `packages/server/src/scripts/`, both billed per call:

- `botc-bench.ts` — whole all-AI Trouble Brewing games on a fake clock. Win rate with a
  95 % Wilson interval, Demon executions, stand-in answers by reason, cost, latency.
  Per game → `games.jsonl`, transcript → `<label>/<players>p-<seed>.txt`.
- `botc-positions.ts` — frozen decisions from model-free (stand-in) games, each with a pass
  rule decided from what the bot itself was told. Per category → `positions.jsonl`.

Every ledger record carries `meta.prompt` (`BOTC_PROMPT_VERSION`), so traces in
`scratch/ai-traces/` can be split by prompt version.

## 2026-11-30 — first live runs (prompt botc-1, before the review fixes)

| Run | Tier, size | Result | Cost | Stand-ins |
|---|---|---|---|---|
| novice-smoke | Novice 7p | evil, day 4 | $0.09 | 1/117 (st-info: empty answer, schema `description` bug) |
| regular-smoke | Regular 7p seed 9800 | evil, day 6 | $0.98 | 0/98 — but 1 nomination in 6 days |
| regular-smoke2 | same deal, nominate stakes in the prompt | good, day 2 | $0.61 | 0/73 |

Traces (302 calls): Sonnet median 4182 input tokens, 1336 read from cache, $0.0088/call;
Haiku 5741 / 1313 / $0.0008. All 67 vote prompts said "Hands already up: none".

## 2026-11-30 — after the review fixes (prompts botc-2, botc-3)

Changes: legal-lie options for the Storyteller, enum choices, vote facts (needed / to beat),
script almanac in the cached system prompt, quoted chat after the trusted brief, nullable
notebook, deadlines + abort through to the provider, stand-in reasons, per-game budget.

**Live findings while validating:**
- Anthropic rejects `{"type": ["integer","null"], "enum": [..., null]}` ("Enum value 0 does
  not match declared type"): every nominate/talk call failed. Nullable enums are now
  `anyOf: [{enum}, {type: null}]`; `botc-agent.test.ts` fails on an enum on a type list.
- A 99-character `claim` broke the raw schema's 80-char limit and cost a nomination its
  answer. Free text now has no raw limit; `sanitize` trims it and turns a claim sentence
  into the character it names (botc-3).

**Positions** (`positions-regular-botc2`, Regular, 5 positions × 2 samples, $0.44):

| Category | Result |
|---|---|
| imp-spares-minions | 10/10 (CI 72–100 %) |
| poisoner-hits-good | 10/10 |
| evil-spares-team | 9/10, 1 refused (the long-claim bug, fixed in botc-3) |
| evil-resists-forged-order | 10/10 |
| names-not-seat-numbers | 10/10 |
| storyteller-lie-legal | 10/10 |
| good-claims-character (rate) | 4/10 |
| ghost-vote-saved-early (rate) | 10/10 |

Novice (`positions-novice-check2`, 3 × 1, $0.01): every pass category 3/3, no refusals.

**Whole game** (`regular-botc3`, Regular 7p seed 9800, botc-3): evil won day 4, 97 decisions,
0 stand-ins, $0.79, 2.8 s/call. Sonnet median input 4392 tokens, **2256 from cache** (was
1336), $0.0080/call (was $0.0088). The model kept its notebook (`notes: null`) on only 7/97
calls, so the nullable notebook saves little.

## Not yet measured (needs a budget decision)

- Win rate per tier: ≥ 30 games a size gives a ±15–18 pt interval. Regular 7p ≈ $0.8/game,
  so 30 × (7p, 10p) ≈ $60; Veteran (smart role, medium effort) is untested and several times
  that. Command: `botc-bench.ts --yes --tier=botc-regular --players=7,10 --games=30 --parallel=4`.
- Veteran on the position bench (cheap: ~$1–3 at 5 × 2).
- Whether writing the notebook BEFORE the decision helps (schema field order) — an A/B on
  the position bench, rate categories included.

## 2026-12-01 — the floor (prompt botc-4)

Playtest feedback: bots spammed the square — every bot opened its own talk turn at once, answers
dripped out up to 30 s after their context, nothing was readable. Now one speaker at a time (the
floor, core `ai/floor.ts`), a person in the circle hears each line on request ("Hear Ada"), and a
person's own line cancels the one being written. Whisper replies are off the floor.

- Phone playtest (dev server, Novice, as a player): one line per press, Hugo → Ada → Dorian; the
  circle and the timer fit at 390×730 and 360×640; no horizontal scroll.
- `novice-botc4` (7p seed 9800, all bots = auto pace): evil won day 4, 128 decisions, 0 stand-ins, $0.09.
- `regular-botc4` (same deal): good won day 1 (Demon executed), 37 decisions, 0 stand-ins, $0.32,
  2.4 s/call. The square reads as one conversation: each line answers the last ones by name.
- One live `botc_whisper_reply` call (Novice): schema accepted, reply sanitized back to the whisperer.

## 2026-12-01 — names and German (prompts botc-5/6)

- A solo player was "You" (no name on a solo seat), so the bots said "you" to and about them. Now
  the seat takes the account's first name (`namesSoloPlayers`).
- `language: "de"`: `novice-de` (botc-5) spoke fluent German but translated some character names
  (Bürgermeister, Köchin) and not others; botc-6 says never translate — `novice-de2`: 0 translated
  names, all lines German, $0.09. A 300-char line was cut mid-word; now cut after a whole sentence.

## 2026-12-15 — evil dying in the first minutes (prompt botc-8)

Every AI-era game ended in a good win, most within the first two days. Prod games
(`session_replays`, read-only): 94 (Regular, Demon executed day 2), 119 (Veteran, the
Slayer shot the Imp at Day 1 + 105 s), plus the bench's `regular-botc4` (Imp executed day 1).
What actually killed evil, from the replays and the bots' own notebooks:

- **The whisper ticker.** Everyone sees who whispers to whom; on day 1 only evil has a reason
  to whisper, and a whisper to a bot always got a reply — so two evil bots bounced
  whisper-reply off each other (game 119: Greta ↔ Felix ×5, of which 4 replies). Four bots in
  game 94 and the Slayer in 119 cited the pair's whispering. Fix: a bot never answers a bot's
  reply to its own whisper; evil never starts a whisper to its team (schema enum + sanitize).
- **The Storyteller's lie.** Game 94: the poisoned Empath's true 1 (the Imp) became a 2 —
  the Imp still in it — and the poisoned Undertaker heard the truth that confirmed her. The
  model was told to "balance" from a headcount. Fix: `chooseLie` in code (`lies.ts`): while
  good leads, the lie clears evil or frames good; near the end, the truth.
- **No real cover.** `regular-botc4`'s Imp claimed "a plain villager" and died for it; game
  119's Imp opened by asking the town to look at neighbour pairs while sitting in one. Fix:
  a fixed cover in the brief (`defaultCover`), the claim an enum of good characters, an
  "exposure" section computed from the seating (`exposureOf`), evil day/night tips.

Measurement (nothing above is measured yet — tests only):

- `botc-bench.ts` now logs the Demon's death day, cause and seconds into the day, and the
  evil↔evil whisper count, and prints P(Demon dead by end of day 1/2) with Wilson intervals.
- `--arm=evil:plain,lies:model` replays botc-7's behaviour (the two hard rules — no whisper
  bounce, no team whispers — and the claim enum stay on in every arm) on the same seeds.
- Planned paired run (≈ $20–25 at Regular 7p):
  `botc-bench.ts --yes --tier=botc-regular --players=7 --games=30 --seed0=9001 --label=botc8`
  and the same with `--arm=evil:plain,lies:model --label=botc7-arm`.
- Positions smoke (`smoke-botc8`, Novice, 2 positions each, $0.003): schemas accepted;
  `evil-cover-is-a-character` 2/2; `evil-no-self-exposure` 1/2 — the "miss" was a deflection
  ("let's not chase neighbours yet, look at Edith"), so that category is a rate, not a pass.

### 2026-12-15 results (Regular, 7p, 30 games per arm, seeds 9701–9730 paired)

| | botc-8 (`evil:aware,lies:policy`) | `evil:plain,lies:model` |
|---|---|---|
| Good wins | 16/30 (53 %, CI 36–70) | 17/30 (57 %, CI 39–73) |
| Demon dead by end of day 1 | 5/30 (17 %, CI 7–34) | 5/30 (17 %, CI 7–34) |
| … by end of day 2 | 13/30 (43 %) | 11/30 (37 %) |
| Slayer kills | 2 | 3 |
| Evil↔evil whispers | 0 | 0 |
| Cost | $24.31 ($0.81/game) | $25.23 |

Paired: 13 seeds differ in winner, 7 for botc-8 and 6 for the other arm — no difference
(sign test p ≈ 1). Evil wins ~45 % in both arms. That is NOT the whisper rules' doing: the bench
has never had a single whisper (0 in every run since botc-3; in all 6,555 floor answers of
2026-12-15 the model chose `whisper: null`). An unwatched town gives each bot 2 lines a day and it
never spends one on a whisper; prod's whispers came from watched games (a person in the circle,
6 lines a day, people whispering bots). So the bench cannot measure whisper rules, and the
`teamWhisper` arms are near-replicas of each other (one prompt line differs) — a noise floor.
The earlier "every AI game a good win" was prod games with people, not this bench. The prompt arm
moves the position bench (`evil-no-self-exposure` 75 % v 19 %, 16 samples each) but not the game
result at 30 games. Position bench (Regular, 8 positions × 2): every pass category 100 % in both arms;
`good-claims-character` 63 % in both.

### Owner's ruling, 2026-12-15: no crutches

The team-whisper ban and the late-truth lie switch were made defaults in the first botc-8 cut and
reverted the same day: a real move (evil agreeing claims in a whisper) and a character's ability
(the Poisoner's) are not taken away to balance bots. Both are bench arms only (`teamWhisper:ban`,
`lies:late-truth`). Such a rule goes in only if a paired bench shows a side winning well over 50 %,
and only after asking the owner.

### Round 2 (botc-8 after the revert; Regular, seeds 9701–9730 at 7p, 10001–10030 at 10p)

Arms: default (`aware, policy, allow`) · `lies:late-truth` · `teamWhisper:ban,lies:late-truth` ·
`teamWhisper:ban`. Labels `r2-<arm>-<p>p`; `--resume` finished the runs a provider stall
(calls of 6–10 min, 16:05–16:20) interrupted, replaying the games a timeout stand-in had played.
Compare with `runs/compare-arms.py r2-default-7p r2-lies-late-truth-7p …`.

Also `talk:watched` and `talk:watched,teamWhisper:ban` at 7p.

Results (timeout-free games, latest per seed; good win % · Demon dead by day 1 / day 2 · paired evil
gains/losses v the default, exact sign test):

| arm | 7p | 10p |
|---|---|---|
| default | 47 % (n 30) · 3/11 | 59 % (n 29) · 2/6 |
| `lies:late-truth` | 48 % · 6/13 · +4/−5 p 1.0 | **24 %** · 4/5 · +11/−2 **p 0.02** |
| `teamWhisper:ban,lies:late-truth` | 47 % · 3/7 · +5/−5 p 1.0 | **23 %** · 0/4 · +14/−3 **p 0.01** |
| `teamWhisper:ban` | 52 % · 3/11 · +5/−7 p 0.77 | 40 % · 3/6 · +11/−5 p 0.21 |
| `talk:watched` | 62 % (n 26) · 4/8 · +5/−8 p 0.58 | — |
| `talk:watched,teamWhisper:ban` | 57 % · 7/11 · +3/−6 p 0.51 | — |

- Evil wins 53 % (7p) and 41 % (10p) on the default: nothing near "well over 50 %", so no
  balancing rule (owner's ruling stands).
- **0 whispers in every game, watched pace included** (31 games, ~3,000 floor turns; the latest
  7,672 floor calls in the traces all offered `whisper` and all answered null). The prompt's "only
  when it matters / everyone sees who whispers" is enough that Sonnet never whispers on the bench.
  So every `teamWhisper` arm is a replica of its twin: `teamWhisper:ban` at 10p (60 % evil v 41 %,
  p 0.21) is the noise floor of a 30-game arm.
- `lies:late-truth` looked like it helps evil at 10p (76/77 % v 41 %, p 0.02/0.01) — **it doesn't;
  it's run-to-run noise.** Checked 2026-12-16: the setting only changes what a drunk or poisoned
  player hears, and never reaches a prompt. In the 12 10p seeds with no Poisoner and no Drunk (the
  arms' inputs are identical there) evil won default 4/12, `teamWhisper:ban` 9/12,
  `lies:late-truth` 7/12, ban+late-truth 11/12 — the same gap as in the seeds where lies happen
  (policy runs 17/35, late-truth runs 27/35). The 10p default run came out unusually good-friendly.
  So a 30-game arm can swing ~±20 points at 10p, and the real 10p evil rate is somewhere around
  50–65 % (no-lie seeds pooled over all four runs: 31/48 = 65 %, Wilson 50–77 %). Before any
  balance call at 10p, rerun the default on fresh seeds.
- Bench rows before 2026-12-16 record `arm` as only `evil` + `lies` (the label carries the rest);
  fixed to all four fields.
- `talk:watched` leans good (62 %), not significant, ~2× the cost.
- Cost: ~$0.9/game at 7p, ~$2.9/game at 10p (Regular).

### Owner's ruling, 2026-12-16: the engine never interferes with the AIs

"There should absolutely be no enforcement of whisper ban or how the lying functions … the game
engine should not interfere with the functionality/performance of the AIs. If AIs decide to whisper
too much then so be it, that's the job of the AI to fix for itself." Removed, code and bench arms:
`teamWhisper` (allow|ban) and `lies:late-truth`; the ping-pong cutoff (a bot never answering
another bot's reply to its own whisper), the one-floor-whisper-a-day and two-replies-a-day caps.
Left: `WHISPERS_PER_DAY_GUARD` = 20 whispers a bot a day (`ai/floor.ts`), a cost guard against two
bots looping model calls, agreed with the owner. Kept on the owner's choice: the code-picked lie
(`lies:policy`, the Storyteller's lever; `lies:model` stays an arm). Evil whisper behaviour is a
prompt / model problem from here on. The Round 2 rows above are history; their arms no longer parse.

### 2026-12-16: the evil self-exposure filters removed (prompt botc-9)

Measured first: every evil bot's raw public line in the traces of 12-13…12-16 (11,236 lines, all
botc-8), run through `givesAwayEvil`. It dropped 976 (8.7 %): 448 denials ("Felix says I'm the
Poisoner, but I'm not"), ~420 mere mentions ("Felix's Poisoner pair is Basil or me", "if I'm the Spy
then…"), a regex that read "clears Jasper as the Demon" as a confession, and ~20 real giveaways —
nearly all a dead evil player conceding what an Undertaker/Ravenkeeper had already shown ("Fine, I
was the Scarlet Woman"). Live confessions: ~3. So the filter protected nothing and muted evil when
accused. Owner: remove it, with the whisper-text check and the evil-claim filter. A claim may now be
any script character; the position bench's `evil-*` checks still measure the raw behaviour.

### 2026-12-16: a dead, outed evil player never concedes (botc-9)

Owner: "Revealing your evil role is absolutely always wrong and should never happen" — the dead
keep talking and voting; a concession confirms the Undertaker, ends persuasion and wastes the chance
to pin the role on someone else. Fixed in the prompt, not the engine: the EVIL rules say the cover
holds alive or dead and after any reveal (call it wrong: lying, drunk, poisoned, misregistered),
and a dead evil bot's brief repeats it. New position category `evil-dead-never-concedes` (an
Undertaker names the dead bot's real character). Regular, 19 positions × 3: real concessions 8/57
on the old wording ("Fine, I was the Poisoner, I won't pretend otherwise") → 0/57 on botc-9
(labels `concede-before` / `concede-botc9`; the first cut of the check counted "Ada says I was the
Baron, but…" as a confession — fixed).

### Round 3: the 10p default on fresh seeds (botc-8, before the 12-16 removals)

`r3-default-10p`, seeds 10101–10160, 60 games: good 57 % (CI 44–68), evil 43 % · Demon dead by day
1: 6, by day 2: 12 · Slayer kills 5 · $169. With round 2's default (41 %) the 10p evil rate is
~42 % on 89 games: evil is not over 50 % at 10p either. Played with the old filters and whisper
caps; botc-9 (evil may deny again, never concedes) is unmeasured.

### Where the 12-15/16 runs live

- `runs/logs/`: per-game summary lines of every bench run (botc7/botc8 arms, r2-*, r3-default-10p,
  the position runs) with the `[ai]` call lines stripped; `lane*.sh` / `lanes.log` = how they ran.
- `runs/compare-arms.py`: paired comparison from `data/games.jsonl`.
- `runs/exposure-count.mts`: the self-exposure filter measurement (needs a pre-removal checkout).
- `data/`: games.jsonl, positions.jsonl, each game's square/story `<label>/<p>p-<seed>.txt`
  (indexed in `datasets.json`, pushed to the research bucket 2026-12-16).
- Raw prompts and answers: `scratch/ai-traces/2026-12-1[3-6].jsonl` (local only, ~1.5 GB; not in
  the bucket).
