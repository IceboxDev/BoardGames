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
