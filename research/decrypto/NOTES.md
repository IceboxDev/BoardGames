# Decrypto Mastermind bench (2026-11-22)

Bench: `packages/server/src/scripts/decrypto-bench.ts` — whole games through the real
machine, every seat an AI, tier A v tier B; each seed played twice with sides swapped.
`--people`: every decode by a simulated person (fast/balanced/smart in turn), encryptors
told a person decodes. Profile: anthropic on the AWS key (Opus smart, Sonnet balanced,
Haiku fast). Games append to `games.jsonl` with full transcripts and the Mastermind's
estimates (decode / intercept / exposure, played triples).

Tiers after the slide: Scout = old Analyst (Sonnet, one call), Analyst = old Mastermind
(Opus, one call), Mastermind = the search (`server/src/games/decrypto-mastermind.ts`).

Mastermind v Analyst, 10 games each (W–L–shared, "leak" = Analyst intercepts Mastermind):
| label | change | W–L–S | leak | Mastermind intercepts | decode |
|---|---|---|---|---|---|
| m0 | search v1 (one list per reader) | 0–2–4 (6 games) | 89% | 83% | 100% |
| m1 | + exposure term | 0–0–8 | 89% | 89% | 100% |
| m2 | readers in mixed groups (fix) | 6–1–3 | 50% | 86% | 97% |
| m3 | exposure cost 1.2 (ADOPTED) | 8–0–2 | 35% | 87% | 97% |
| m3 | exposure cost 2.0 | 7–0–3 | 55% | 100% | 100% |
| m4 | 1.2, new seeds | 6–0–4 | 62% | 95% | 100% |
| p1 | 1.2, people decode both sides | 3–0–7 | 90% | 100% | 100% (Analyst 97%) |
| m5 | second play-out wave, seeds of m4 | 8–1–1 | 48% | 90% | 97% |
| m5 | second play-out wave, seeds of m3 | 7–0–3 | 52% | 95% | 100% |

Verdicts:
- Every AI's clues gave the keyword away (tesserae → mosaic, belled cap → jester), so from
  round 2 nearly every transmission was intercepted and games ended in round 3. The lever
  is concealment: a clue only has to single out its keyword among the team's FOUR.
- A reader shown a whole pool saw a dozen clues for ONE keyword and named it from the
  list (exposure 1.00 for "chilly", "grid"). Reading in groups of one candidate per
  position (three different keywords) fixed it — the biggest single gain.
- Exposure cost 1.2 tokens per newly nameable keyword: best of 0.6 / 1.2 / 2.0.
- People decoders: the stand-ins decoded every Mastermind transmission; the search plays
  clearer for people (their reads are more pessimistic), so it leaks more.
- Second play-out wave (`DECRYPTO_MASTER_WAVES=2`): within noise — off.
- Adopted config over 30 games: 17–0–13. Mastermind encrypt p50 ~42 s, p95 ~59 s
  (search budget 92 s inside the machine's 120 s race); ~$0.8 per game for both sides.

## 2026-11-23 — strategy research (the owner's five ideas and more)

Benches added: head-to-head games (variant v plain Mastermind, same seeds, flags via
`decrypto-expert:<flags>` with DECRYPTO_BENCH_VARIANTS=1), `decrypto-positions.ts` (40 fixed
positions, each variant encrypts, 4 interceptors judge), `decrypto-intercepts.ts` (160 fixed
real transmissions, every interceptor guesses the same items — the lowest-noise bench).

**Found first: the search was failing under load.** 37 % of Mastermind encrypts silently
fell back to the one-call clue (phase deadlines expired while queued behind other searches'
calls) and those leaked 80 % vs 59 %. Fix: the call queue serves the oldest search first
(AsyncLocalStorage carries the search's start time) → fallbacks ~3 %, encrypt p50 62 → 37 s.
Every earlier Mastermind-v-Mastermind number was contaminated by this.

Encryptor variants v plain Mastermind (clean runs, leak = intercepted against):
| variant | games | leak variant | leak plain | verdict |
|---|---|---|---|---|
| joint lens (ambiguous alone, resolved together) | 16 | 25/44 | 25/44 | null |
| prism lens (a different sense each time) | 16* | 26/35 | 29/35 | null (*pre-fix run) |
| same-axis sets, judged jointly | 16* | 28/39 | 21/39 | worse |
| joint final read of finalists | 16* | 22/39 | 23/39 | null |
| deep (joint read + 6 play-outs, 2 real-interceptor samples, trust play-outs) | 32 | 52/91 | 57/91 | within noise; positions bench 47 % v 49 % |
Calibration: the search expects 32 % interception, suffers 56 %; even "safe" (<10 %)
triples leak 31 %. A single position's leak swings more between two encrypts than between
strategies — clue choice looks saturated against an Opus interceptor.

Interceptors on 160 fixed transmissions (exact code):
| interceptor | exact | v plain (only-this / only-plain) |
|---|---|---|
| plain Mastermind (3 averaged probability tables) | 61 % | — |
| keyword hypotheses first | 63 % | 15 / 12 |
| 5 tables | 59 % | 4 / 7 |
| Analyst (one call, Opus) | 65 % | 19 / 13 |
| one assignment-style call (ana1) | 69 % | 22 / 9 |
| same at high effort | 69 % | 20 / 9 |
| 3 calls, plurality | 66 % | 17 / 9 |
| **candidates (3 tables + 2 calls) → one high-effort adjudication (ADOPTED)** | **70 %** | **21 / 7** |
Voting across interceptors never beat the best single one (any-interceptor oracle 79 %).
Whole games, adjudicated v plain (32 games): intercepts 56/83 (67 %) v 48/83 (58 %), wins 15–7.
Adopted as the Mastermind's guess (budget: candidates 25 s, adjudication within 52 s total,
tables' code as the fallback). `decrypto-expert:tables` = the old guess for benches.

## 2026-12-13 — bench overhaul, Fable, calibration, refine (after the train-review)

**What was wrong with the old numbers.**
- The interception bench re-picked its 160 items from games.jsonl on every run. The "notes" run
  (2026-11-26, "77 %") shared only 23 items with i2 (70 %); on those 23 both scored 16. The 77 % was
  never a gain. Today's picker reproduces the notes set, not i2.
- 24 games (v1-prism / v1-sets / v1-joint) were played by the keyless stand-in ("signal 2.1" clues,
  an outage). 4 of i2's 160 items came from them, and 89 of the 100 own-side misreads.
- Rows recorded no model, commit or config. Unknown variant flags silently became ignored "lenses".
- Adjudicated v Analyst one call (i2 v i1, same 156 items): 15 / 7, sign p 0.13 — never shown.
  Adjudicated v plain tables: 21 / 7, p 0.013 — real.

**Overhaul** (`scripts/decrypto-bench-lib.ts`, `bench-stats.ts`; see README):
- Frozen item sets `intercept-items-v1` (156) / `-v2` (400, tune 292 / holdout 108) and leak
  positions `leak-positions-v1` (120, tune 94 / holdout 26), ids = the old item keys.
- Arms carry their settings in the name: `decrypto-expert:fable+cal`, models pinned per arm through
  AsyncLocalStorage (a nested guess as another tier runs under that tier's flags). Unknown flags and
  two names for one config are refused. The config hash is of the parsed config, not the name.
- `tierOf("decrypto-hard:fable")` used to play Mastermind (the colon wasn't stripped). Fixed.
- Every row has `meta` (sha, dirty + diff hash, people models, DECRYPTO_* env) and `hash`. Failed
  guesses and stand-in games are written `void` and left out. `--table` pairs two label:arm on the
  same items / positions (exact sign test, SPRT, paired t, by round).

**Calibration** (`decrypto-calibrate.ts`, free; 771 Mastermind transmissions from round 2, the
estimate BEFORE the play-out recovered from the blend):
| search's estimate | n | really intercepted |
|---|---|---|
| 0–10 % | 316 | 43 % |
| 10–20 % | 187 | 56 % |
| 20–30 % | 87 | 68 % |
| 30–40 % | 75 | 77 % |
| 40–60 % | 69 | 91 % |
Decode is wrong the other way (est 72 % → real 100 %, AI teammate). Isotonic fit on even seeds, held
out on odd: interception Brier 0.367 → 0.213, decode 0.039 → 0.005. Knots in
`games/decrypto-calibration.generated.ts`. Own side when the search ran: 11 misreads in 1,275 (1 %).

**x1: Fable as the interceptor** (v2 tune, 292 items, paired; Codenames' biggest lever):
| arm | exact |
|---|---|
| Mastermind (adjudicated), Opus | 72.6 % |
| Mastermind, Fable (`:fable`) | 71.9 % (25 / 27, p 0.89) |
| Analyst one call, Opus | 69.5 % (v Mastermind 14 / 23, p 0.19) |
| Analyst one call, Fable | 63.0 % (v Opus one call 25 / 44, **p 0.03 — worse**) |
Fable does not intercept better; as a single call it is worse. Not adopted. Spend $37.9.
Found on the way: the high-effort adjudication sometimes answers with no text (27 of 394 Opus
calls, 48 of 152 Fable). A parse failure isn't transient, so it was never retried, and the guess fell to
the averaged tables. Now `adjudicateOrRetry` retries once at medium effort when ≥ 8 s are left.
x2 (80 items, Opus): 1 unreadable, recovered; none dropped; 72.5 % v x1's 68.8 % on the same 80
(5 / 2, p 0.45 — noise-level, as expected for a ~7 % fallback rate). Spend $4.1.

**l1: leak bench** (60 tune positions, judges 2× Mastermind + 2× Analyst interceptor, Mastermind
decoder; every judge on the default config):
| arm | leak | decoded | v default |
|---|---|---|---|
| default | 65.8 % | 100 % | — |
| `cal` (calibrated decode + interception in the pick) | 63.3 % | 98.3 % | 16 less / 12 more, p 0.57, Δ −2.5 ± 5.0 |
| `refine` (counter-read clues when the real chance ≥ 0.6) | 62.1 % | 100 % | 16 / 11, p 0.44, Δ −3.8 ± 6.3 |
Refine ran on 33 of 60 positions (≈ 8 new clues each); on exactly those its leak was 104 / 132 v the
default's 105 / 132 — the new clues get caught as often as the old. Both null; neither adopted.
Spend $104.7 (≈ $0.58 a position-arm: the search plus five judge guesses).

**Verdict.** Interception stays at ~72 % on v2 with the adjudicated Opus guess. Fable doesn't move it
(unlike Codenames, where the guesser had a key to read and Fable read clues better). Concealment against
an Opus interceptor looks saturated: calibrating the trade-off and aiming new clues at the rival's own
reading both measured null at ±5–6 points. The leak bench's SE per arm at 60 positions is ~5 points;
proving a 3-point effect would need ~4× the positions (≈ $400) — not worth it on these effect sizes.
Shipped: the adjudication retry (a bug fix), the bench infrastructure, the calibration (as data and an
opt-in switch). Next ideas, if any: a different interception method (the any-interceptor oracle is still
79 % v 72 %), or `readmed` (not run).

## 2026-12-13 (evening) — where the improvement is hiding: tiebreak, trajectory, arbiter, leak noise

Second train-review: the 11-22/23 games end in round 3 (173/256), interceptions run 0 / 54 / 78 % in rounds
1–3, and **90/256 (35 %) ended level** — every one before the keyword tiebreak existed (11-26). Four fixes
built and measured (spend ≈ $341).

**Bug: the whole-game bench never named keywords.** Its agent wrapper had no `nameKeywords`, so the
machine settled every level game with the fallback (the first word of each column read). Fixed; rows now
carry `tiebreak` and each team's `firstInterception`.

**k1: the keyword tiebreak** (`decrypto-tiebreak.ts`, frozen `tiebreak-states-v1`: both teams of the
256 games, 398 tune / 114 holdout, split by game; scored by the rulebook's `keywordsNamed`). A wrong
name costs nothing, so this is a pure naming task.
| arm (Mastermind's naming) | named | v default (398 states) |
|---|---|---|
| default (one call, low effort) | 76.4 % | — |
| replica `#2` | 76.9 % | 37 / 30, p 0.46 (noise floor) |
| `kwexact` (only the exact word scores) | 77.2 % | p 0.18 |
| **`kwmed` (medium effort)** | **78.5 %** | **+0.083 a state, 52 / 23, p 0.001** |
| `kwvote` (plurality of 3) | 77.8 % | +0.055, p 0.008 |
| `kwjudge` (3 brainstorms + high adjudicator) | 78.1 % | +0.070, p 0.004 |
| `kwcand` (candidates per column first) | 72.4 % | −0.161, p < 0.0001 — worse |
| `kwdeck` (shown the keyword deck) | 93.4 % | +0.68, 201 / 3 — a FAIRNESS question, not adopted |
| Analyst (`decrypto-hard`) | 76.4 % | = Mastermind (same one call, other model) |
Holdout (114 states, checked once): `kwmed` +0.105 (18 / 7, p 0.04); Analyst + `kwmed` +0.070 (p 0.12).
**Adopted: medium effort for every tier's naming** (`nameKeywords`, p95 9 s, max 22 s inside the
machine's 60 s; `kwlow` = the old setting). Honest size: in level games played head-to-head the gain
moves few results (`kwmed` v default 48 won / 43 lost / 45 still shared on tune) — both sides already
name ¾ of the rival's keywords, so the tiebreak is decided mostly by how much each side's CLUES gave
away. `kwvote` / `kwjudge` cost 3–4× for less than `kwmed`. `kwdeck` would make the AI near-perfect
in every tiebreak against a person who never sees the deck — the owner's call; it stays a bench switch.

**Arbiter** (`--arbiter`, `arb`). On x1's 71 items where Opus and Fable Mastermind disagreed, one more
Opus adjudication between the two codes fixed 12 / broke 4 (35/71 v 27/71, p 0.08; projected 72.6 →
75.3 %). Built for real as `arb` (after the candidates, an Opus and a Fable adjudicator on the SAME
candidates; an arbiter when they differ): x3, 292 tune items, paired with a fresh default — **72.6 →
72.3 %, 11 / 12, null**. The two adjudicators disagreed on only 23 items (arbiter 10 right v base 12):
the x1 disagreements came from whole pipelines (different candidate sets), not from the final call.
Not adopted. x1 v x3 default (same config, a week of code apart): 72.6 = 72.6 %, 20 discordant —
interception noise floor confirmed (≈ 7 % of items flip).

**l2: leak-bench noise floor** (36 contested positions, `leak-positions-v2`, default v replica, now with
per-judge reads and a soft leak from the Mastermind judges' chances): **the same config twice = 63.2 v
57.6 % (Δ −5.6 ± 7.5)** — every l1 "null" (cal −2.5, refine −3.8) was inside the bench's own noise. The
soft score cuts the error to ±4.5 (≈ ⅓ of the positions for the same precision). The contested set
regressed to the mean (54 % in l1 → 63 % fresh): use it only for new runs. Spend $42.6.

**t1: trajectory bench** (`decrypto-trajectory.ts`: the official Interceptor variant through the real
machine — the arm transmits rounds 1–5, one fixed Mastermind interceptor; same seed = same keywords and
codes; 30 seeds × 4 arms, no void games, $210.7):
| arm | rounds survived (6 = never beaten) | v default |
|---|---|---|
| default | 4.00 | — |
| replica `#2` | 4.00 | Δ 0.00 ± 0.22, 11 / 10 |
| `cal` | 4.07 | +0.07 ± 0.21, 12 / 6, p 0.24 |
| `refine` | 3.97 | −0.03 ± 0.22 |
Interception by round (default): r2 10/30, r3 20/30, r4 18/20, r5 5/7; never beaten 7 %. Calibration
and counter-read clues don't keep columns dark for longer either — now on the metric that matches the
game, not just one transmission. **Concealment against an Opus interceptor is saturated for every knob
tried** (exposure price, joint/prism/sets/false trail, cal, refine, Fable).

**Verdict.** Against AI rivals the remaining levers are small: naming (+0.08–0.10 keywords, shipped) and
nothing measurable on interception or concealment. The open questions are product ones: whether the AI
may know the deck (`kwdeck`), and how it does against PEOPLE — fix 5, waiting for real usage (human
clues and human interceptors in production replays). Bench sizes for next time: interception ±1.9 pts
at 292 items; tiebreak ±0.02 keywords a state at 398; trajectory ±0.22 rounds at 30 seeds (≈ $210); leak
±4.5 pts soft at 36 positions.

## 2026-12-14 — the tiebreak sees the deck

Owner's ruling: the best Decrypto players know the keyword deck by heart, so the AI may too. The deck
(EN or DE by the game's language) is now in every `nameKeywords` call; `kwnodeck` hides it for benches.
k2h, 114 holdout states ($3.5): **default (deck + medium) 96.7 %** v the old default (no deck, low, k1h)
75.7 % — +0.84 keywords a state, 63 better / 2 worse, all four named 37 → 87 %, level games head to head
won 19 / lost 4. With the deck, effort barely matters (low 95.6 %, Δ 0.04, p 0.34); medium kept.
Analyst 96.1 %. Faster too: p50 3.7 s, p95 6.1 s, max 10 s (the deck turns recall into recognition).
