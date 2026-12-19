# The Resistance Art

Everything the singleplayer board paints. That covers:

- the safehouse table, the city behind it and the rail textures;
- the mission board, the reject track and their markers;
- the mission cards, the vote tokens and the seat rims, glows and markers;
- the loyalty cards, the side seals and the AI-level crests;
- the phase medallions and the announcement and game-over scenes;
- the plot cards and the module tokens and special cards;
- the character cards of every module;
- the game-over dossier, its stamps and its evidence frame;
- a portrait for each of the eighteen AI operatives.

Together they replace the plain CSS and emoji the board draws today:

| Today | Shown on | Replaced by |
| --- | --- | --- |
| a flat CSS oval and page colour | the table and the page behind it | `table-top`, `backdrop-city` |
| CSS circles and ✓ / ✗ | the mission board and the reject track | `mission-board`, `reject-track`, `result-*`, `round-marker`, `reject-marker` |
| 👍 👎 and coloured chips | the vote flips | `vote-approve`, `vote-reject`, `vote-back` |
| 👑 ⭐ and CSS rings | the leader and the team on the seats | `leader-badge`, `team-pin`, `glow-leader`, `glow-team` |
| 🟦 🟥 text badges | your loyalty, the spies' reveal, the winner | `role-*`, `seal-*` |
| 💬 | a bot with the floor; the "Hear Vera" button | `marker-speaking`, `icon-hear` |
| plain text cards | characters and plot cards in the left rail | `char-*`, `plot-*` |

The prompts generate **only pictures**: no names, numbers, rules text or labels. The board sets every word in type.

Every file is a **PNG with a fully transparent background** unless its prompt says *opaque*. Drop the raw PNGs into `packages/web/art-src/the-resistance/<name>.png` (gitignored; this file is the reproducible source). They are converted to `assets/art/*.webp` with `pnpm --filter @boardgames/web card-art --game=the-resistance` per `assets/art/manifest.json`.

---

**Status (2026-12-19):** 112 prompts in 13 batches of at most 9, all generated and wired in. Until a file exists in `assets/art/`, its spot keeps today's CSS or emoji. A batch heading says `— pending` while its images are not yet in `assets/art/`.

**How to use.** Work one batch at a time, in a fresh image-generator conversation:

1. Paste the batch's **setup block** first. It is the base style directive followed by the batch's own direction, so everything in the batch shares one look.
2. Then paste each item prompt of that batch in turn and save the result under the file name above it, in `packages/web/art-src/the-resistance/`.

If your generator does not remember the conversation, put the setup block in front of every item prompt instead. Every item prompt repeats its own crop, background and aspect ratio, so it also works alone.

## Why the set is built this way

- **Parts, not a painted board.** The table is laid out by code: 5–10 seats on an oval, sized to the screen, a phone in portrait included. A painted whole table would put seats, missions and tokens where the generator happens to draw them. So the table-top is one painting with nothing on it, and each token, slot, rim, glow and marker is its own image, seen from directly above and centred, that the board places exactly.
- **Blank faces.** Every token face, card, track, frame and folder is left empty. Names, mission sizes, counts, APPROVE/REJECT and character names are set by the board, so they stay sharp, translatable and correct.
- **Two lights, one city.** Everything belongs to one rain-soaked surveillance city under an unnamed regime, and two lights carry the whole game:
  - inside the safehouse, warm tungsten lamp amber on worn oak, paper and brass;
  - outside, the regime's cold sodium-orange streetlights, searchlights and monitor-green screens.

  The cell's things are always lit by the lamp; the regime's are always lit from outside.
- **The Resistance is teal, the Spies are crimson.** Success cards, Resistance loyalty and Resistance characters carry teal; Fail cards, Spy loyalty and Spy characters carry crimson. Nothing else in the set uses saturated teal or red, so those two colours keep their meaning. Paired character cards (a Defector, a Rogue, a Chief in either loyalty) are the same archetype in two loyalties, told apart by that accent alone.
- **Quiet under type.** The table's centre, the scenes, the textures and the dossier carry text on top. They are dark or even, low in contrast, with their focal points pushed to the edges.
- **Never gory.** Sabotage is a cut wire, a dead streetlight or a burnt fuse; capture is an empty chair under a searchlight, never violence on a body. The game is a bluffing game in a tense city, not a war game.
- **People only on cards and portraits.** The only figures in the set are the character cards (batches 09–11) and the operatives' head-and-shoulder portraits (batches 12–13), in-world characters. Every other prompt shows only the city, the safehouse and their objects, and no picture shows players, hands at a table or a game being played.

## Base style directive

Every setup block starts with this, verbatim. The character and portrait batches change only its last sentences (people allowed on character cards and as head-and-shoulders portraits):

> Painterly ink-and-gouache noir illustration of a rain-soaked surveillance city at night under an unnamed near-future regime with a retro dieselpunk edge: visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy paper; crisp, readable silhouettes; a world of worn oak, paper maps, manual typewriters, tin mugs, valve radio sets, string on corkboard, wax-sealed envelopes, tarnished brass, wet asphalt and rusted iron; two lights only, warm tungsten lamp amber inside the safehouse against the regime's cold sodium-orange streetlights and monitor-green glow outside; tense, conspiratorial and noir, never gory, never cartoonish, never glossy 3D, and never in the style of any published board game's box art. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no logos, no signature, no watermark.

**Palette words** (they become the board's `--res-*` tokens):

| Role | Colour |
| --- | --- |
| Night city, page behind the board | night slate #141820 |
| Streetlights, searchlights | sodium orange #e08a2e |
| Surveillance screens (sparingly) | monitor green #6fbf73 |
| Lamp glow, brass | theme gold #c89b5e |
| Paper, dossiers, card stock | parchment cream #e9dcc0 |
| Ink, shadows | ink #1d1a17 |
| The Resistance | teal #2f8f8a, light #7fd1c8 |
| The Spies | crimson #a3201c, dark #5e0f0d |
| Theme accent (gold) | #c89b5e |

---

## Files

| File | Aspect ratio | Used on |
| --- | --- | --- |
| `table-top.png` | 3:2 opaque | the safehouse table under the seats (`SafehouseTable`) |
| `backdrop-city.png` | 16:9 opaque | the rainy window view behind the whole board |
| `tex-dossier.png`, `tex-corkboard.png` | 1:1 opaque, seamless | the left rail (`RoleRail`); the feed rail (`Feed`) |
| `frame-panel.png` | 3:1, frame | around the announcement card (`PhaseBanner`) |
| `mission-board.png` | 5:1 | the five mission slots in the table's centre (`MissionBoard`) |
| `reject-track.png` | 5:1 | the five rejected-team notches (`RejectTrack`) |
| `card-success.png`, `card-fail.png`, `card-back.png` | 2:3 | the mission cards, played and flipped (`MissionReveal`) |
| `result-success.png`, `result-fail.png` | 1:1 | a finished mission's marker in its slot |
| `round-marker.png`, `reject-marker.png` | 1:1 | the current mission; the reject count |
| `team-pin.png`, `leader-badge.png` | 1:1 | a seat on the proposed team; the leader's seat (now ⭐ / 👑) |
| `vote-approve.png`, `vote-reject.png`, `vote-back.png` | 1:1 | the vote tokens, face down then flipped on every seat |
| `seat-rim.png`, `token-back.png` | 1:1 | the frame of every seat; a seat with no portrait |
| `glow-leader.png`, `glow-team.png` | 1:1, ring | the leader's seat; seats on the proposed team (now CSS rings) |
| `marker-speaking.png`, `icon-hear.png` | 1:1 | a bot with the floor (now 💬); the "Hear Vera" button (`FloorButton`) |
| `role-resistance.png`, `role-spy.png`, `loyalty-back.png` | 2:3 | your loyalty card in the left rail |
| `seal-resistance.png`, `seal-spy.png` | 1:1 | the side's seal: your loyalty, the spies' reveal, the winner |
| `crest-recruit.png`, `crest-operative.png`, `crest-mastermind.png` | 1:1 | the AI-level cards on the setup screen |
| `phase-reveal.png` … `phase-accuse.png` (8) | 1:1 | the phase track and the announcement card's medallion |
| `scene-briefing.png` … `scene-hammer.png` (6), `end-resistance.png`, `end-spies.png` | 3:1 opaque | behind the announcement card and the game-over header |
| `plot-overheard-conversation.png` … `plot-take-responsibility.png` (9), `plot-back.png` | 2:3 | the plot cards in hand and in play |
| `token-watch.png`, `token-sergeant.png`, `token-inquisitor.png`, `token-investigator.png` | 1:1 | module tokens on the seats |
| `card-rogue-success.png`, `card-reverse.png`, `card-chief-fail.png` | 2:3 | the modules' special mission cards |
| `loyalty-chief.png`, `loyalty-not-chief.png` | 2:3 | the Hunter module's chief loyalty cards |
| `switch-no-change.png`, `switch-change.png` | 2:3 | the Defector module's loyalty deck |
| `char-*.png` (20) | 2:3 | the character cards (`CharacterCard`) |
| `stamp-classified.png`, `stamp-burned.png` | 3:1 | rubber-stamp marks on the game-over dossier |
| `folder-dossier.png` | 4:3 opaque | the game-over poster's backing (`GameOver`) |
| `frame-evidence.png` | 4:5, frame | a paperclipped evidence photo around a portrait on the dossier |
| `operative-vera.png` … `operative-dario.png` (18) | 1:1, round | an AI operative's seat while their loyalty is hidden |

## Batches

| # | Batch | Prompts |
| --- | --- | --- |
| 01 | [Safehouse table and textures](#batch-01) | 7 |
| 02 | [Mission pieces](#batch-02) | 9 |
| 03 | [Votes and seats](#batch-03) | 8 |
| 04 | [Loyalty and AI crests](#batch-04) | 9 |
| 05 | [Phase medallions](#batch-05) | 8 |
| 06 | [Scenes](#batch-06) | 8 |
| 07 | [Plot cards](#batch-07) | 9 |
| 08 | [Module tokens and cards](#batch-08) | 9 |
| 09 | [Loyalty and the Assassin module](#batch-09) | 9 |
| 10 | [Characters II](#batch-10) | 9 |
| 11 | [Characters III and debrief](#batch-11) | 9 |
| 12 | [Operatives I](#batch-12) | 9 |
| 13 | [Operatives II](#batch-13) | 9 |
| | **Total** | **112** |

---

<a id="batch-01"></a>

## Batch 01 · Safehouse table and textures (7)

**Setup block** — paste first:

```text
Painterly ink-and-gouache noir illustration of a rain-soaked surveillance city at night under an unnamed near-future regime with a retro dieselpunk edge: visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy paper; crisp, readable silhouettes; a world of worn oak, paper maps, manual typewriters, tin mugs, valve radio sets, string on corkboard, wax-sealed envelopes, tarnished brass, wet asphalt and rusted iron; two lights only, warm tungsten lamp amber inside the safehouse against the regime's cold sodium-orange streetlights and monitor-green glow outside; tense, conspiratorial and noir, never gory, never cartoonish, never glossy 3D, and never in the style of any published board game's box art. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no logos, no signature, no watermark. This batch is the safehouse table the game is played on, the city outside its window, the surfaces of the side rails and the frames and tracks laid on the table. The game lays out 5 to 10 seats around the oval table by code, so the table-top is painted with nothing on its rim or its centre, and the board's tracks are drawn alone, seen exactly from above or perfectly straight on. One coherent set: the same worn oak, the same brass, the same warm lamp from the upper left. Isolated on a fully transparent background unless the prompt says opaque, no cast shadow, no text, no lettering, no numbers, no watermark.
```

### `table-top.png`

Used on: the safehouse table under the seats and the mission board (`SafehouseTable`).

```text
A worn oval oak table seen exactly from above, filling about 90% of a wide canvas, on dark scuffed floorboards that fill the corners. The oak is old and well used: deep honey-brown grain, ring stains from tin mugs, cigarette burns near the rim, a few knife nicks, a faint pale outline where a map was once pinned. A warm pool of tungsten lamp light (#c89b5e) from an unseen hanging lamp falls on the middle of the table and fades toward the rim, and a cold thin bar of sodium-orange light (#e08a2e) from a window blind lies across one corner of the floor. The rim of the table is completely bare, because the game sets its seats there, and the wide centre is plain, even and low in contrast, because the game lays the mission board and text there. Nothing on the table: no papers, no tokens, no objects. The floorboards at the edges are dark enough that the board can crop the picture to a tall phone screen. No people, players, hands, or seated figures anywhere in the scene. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no watermark. Landscape composition, 3:2 aspect ratio.
```

### `backdrop-city.png`

Used on: the page behind the whole board, under a dark scrim.

```text
A wide view out through a tall rain-streaked safehouse window at night onto a surveillance city: wet rooftops and water towers, a tangle of power lines, a distant concrete ministry tower with searchlights sweeping a low cloud, rows of cold sodium-orange streetlights (#e08a2e) reflected in the wet street far below, a few windows glowing monitor green (#6fbf73), large blank propaganda posters peeling on a brick wall with nothing legible on them. Raindrops and runnels on the glass soften everything, and the window's dark frame edges just enter at the left and right. The middle of the picture is dark, soft and low in contrast, night slate (#141820), because the board sits on top of it. No people, no figures in the windows or the street. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no logos, no watermark. Wide composition, 16:9 aspect ratio.
```

### `tex-dossier.png`

Used on: the left rail (`RoleRail`), dimmed under a scrim.

```text
A seamless, tileable texture of an old manila dossier cover seen flat and straight on: dull buff card (#e9dcc0 toned down toward brown), soft paper fibres, faint coffee-ring stains, a few pale scuffs and creases, very faint blind-pressed lines, no edges, no border, no focal point and nothing that would repeat visibly when tiled, low in contrast because text sits on top of it. Darkened overall to a dim, muted tone for use behind light text on a dark screen. Full-bleed and opaque, seamless on all four edges, no text, no lettering, no numbers, no stamps, no watermark. Square composition, 1:1 aspect ratio.
```

### `tex-corkboard.png`

Used on: the town feed rail (`Feed`), dimmed under a scrim.

```text
A seamless, tileable texture of an old corkboard seen flat and straight on: dark brown cork granules (#1d1a17 into a warm umber), a scatter of tiny empty pin holes, a few faint pale squares where notes were once pinned and taken down, no edges, no frame, no pins, no string, no focal point and nothing that would repeat visibly when tiled, dark and low in contrast because light text sits on top of it. Full-bleed and opaque, seamless on all four edges, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `frame-panel.png`

Used on: around the announcement card (`PhaseBanner`).

```text
A wide rectangular frame seen perfectly straight on: a thin border of dark riveted iron with brass corner plates, like the frame of an old control-room panel or a blackout window, each corner plate held by two round rivet heads, a small brass bracket at the middle of the top edge, the metal catching a thin warm highlight along its upper edges. The whole inside of the frame is fully transparent, because the game shows a scene and a title there. The frame filling about 98% of the canvas, its border about one twentieth of the height thick. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Wide composition, 3:1 aspect ratio.
```

### `mission-board.png`

Used on: the five mission slots in the centre of the table (`MissionBoard`).

```text
A long strip of dark, worn oxblood-brown leather (not red, deep brown) seen exactly from above, stitched along its edges and held by small brass corner caps, with five identical round recessed slots evenly spaced in a row along it, each slot lined with dull brass and completely empty inside, because the game places mission markers and mission sizes there. A thin engraved brass rail runs between the slots. Warm lamp light from the upper left. The strip centred and filling about 96% of the width. No marks, numbers or symbols in the slots. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Wide composition, 5:1 aspect ratio.
```

### `reject-track.png`

Used on: the rejected-team track under the mission board (`RejectTrack`).

```text
A narrow brass plate seen exactly from above, riveted at both ends, with five small round notches evenly spaced in a row, the first four plain and empty, the fifth larger, set in a ring of blackened iron with a faint cold sodium-orange glow (#e08a2e) around it and a fine crack in the brass beside it, ominous, the point where the cell falls apart. All five notches are empty inside, because the game places the reject marker there. Warm lamp light from the upper left. The plate centred and filling about 96% of the width. No numbers, no symbols. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Wide composition, 5:1 aspect ratio.
```

---

<a id="batch-02"></a>

## Batch 02 · Mission pieces (9)

**Setup block** — paste first:

```text
Painterly ink-and-gouache noir illustration of a rain-soaked surveillance city at night under an unnamed near-future regime with a retro dieselpunk edge: visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy paper; crisp, readable silhouettes; a world of worn oak, paper maps, manual typewriters, tin mugs, valve radio sets, string on corkboard, wax-sealed envelopes, tarnished brass, wet asphalt and rusted iron; two lights only, warm tungsten lamp amber inside the safehouse against the regime's cold sodium-orange streetlights and monitor-green glow outside; tense, conspiratorial and noir, never gory, never cartoonish, never glossy 3D, and never in the style of any published board game's box art. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no logos, no signature, no watermark. This batch is the pieces of a mission: the cards played in secret, the markers that record each mission's result, and the pins and badge that mark the team and its leader. Cards are seen perfectly straight on as card art with slightly rounded corners and no words; markers, pins and badges are small objects seen exactly from above, centred, bold enough to read at a tiny size. Success is teal (#2f8f8a, light #7fd1c8) and failure is crimson (#a3201c, dark #5e0f0d), and that colour dominates those pieces; every other piece is brass, cream and ink. One coherent set: the same light from the upper left, the same crisp dark outline. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark.
```

### `card-success.png`

Used on: a Success mission card, flipped face up (`MissionReveal`).

```text
A mission card seen perfectly straight on, slightly rounded corners, its face cream card stock (#e9dcc0) with a thin teal border (#2f8f8a). In the middle, one bold emblem in teal and light teal (#7fd1c8): an open palm-shaped stencil cut-out with a rising sun breaking behind it in rays, drawn like a resistance stencil sprayed on a wall, the edges of the paint slightly soft. Hopeful, defiant, simple enough to read at a small size. The rest of the card plain and even. No words, no letters, no numbers on the card. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `card-fail.png`

Used on: a Fail mission card, flipped face up (`MissionReveal`).

```text
A mission card seen perfectly straight on, slightly rounded corners, its face cream card stock (#e9dcc0) toned darker and with a thin crimson border (#a3201c). In the middle, one bold emblem in crimson and dark red (#5e0f0d): a broken circuit, a thick insulated cable cut clean through, its two ends pulled apart with a single small spark between them, the cut wires splayed. Sabotage, quiet and deliberate, simple enough to read at a small size. The rest of the card plain and even. No words, no letters, no numbers on the card. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `card-back.png`

Used on: a mission card face down, played and shuffled (`MissionReveal`).

```text
The back of a mission card seen perfectly straight on, slightly rounded corners: dark ink-blue-black card (#1d1a17 toward #141820) printed with a fine, symmetrical engraved pattern in faded brass (#c89b5e) like a security banknote's guilloche, around a small central emblem of a closed wax-sealed envelope. Neither teal nor crimson anywhere, so it gives nothing away. Even and low in contrast. No words, no letters, no numbers. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `result-success.png`

Used on: a mission slot whose mission succeeded (`MissionBoard`).

```text
A round marker seen exactly from above: a thick disc of teal enamel (#2f8f8a) with a light teal rim (#7fd1c8) set in a thin brass bezel, bearing in its centre a small cream emblem of a rising sun, slightly embossed and catching a warm highlight at the upper left. It reads at a glance as "the mission succeeded". The marker centred and filling about 86% of the canvas. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `result-fail.png`

Used on: a mission slot whose mission failed (`MissionBoard`).

```text
A round marker seen exactly from above: a thick disc of crimson enamel (#a3201c) darkening to a dark red rim (#5e0f0d) set in a thin blackened iron bezel, bearing in its centre a small cream emblem of a cut cable with a spark, slightly embossed and catching a warm highlight at the upper left. It reads at a glance as "the mission was sabotaged". The marker centred and filling about 86% of the canvas. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `round-marker.png`

Used on: the mission now being played (`MissionBoard`).

```text
A round brass marker seen exactly from above, like a heavy old compass with its glass gone: a polished brass ring (#c89b5e) with fine engraved tick marks and a small compass needle in the middle pointing up, a few worn spots showing darker metal, lit warm from the upper left. Neither teal nor crimson. It reads as "we are here". The marker centred and filling about 86% of the canvas. No numbers, no letters on the dial. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `reject-marker.png`

Used on: the reject track's marker (`RejectTrack`).

```text
A small round marker seen exactly from above: a dull iron washer-like disc with a blackened face, a single cold sodium-orange glow (#e08a2e) shining through a pierced hole in its centre like a warning lamp, a ring of tiny rivets around its edge, lit with a thin warm highlight at the upper left. Neither teal nor crimson. It reads as "another team turned down". The marker centred and filling about 86% of the canvas. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `team-pin.png`

Used on: a seat chosen for the proposed team (`SafehouseTable`).

```text
A small lapel pin seen exactly from above: a round brass pin (#c89b5e) with a cream enamel centre bearing a simple ink emblem of a key, a short strip of faded cloth armband in cream and ink stripes tucked behind it, lit warm from the upper left with a crisp dark outline. Neither teal nor crimson, because team members can be from either side. It reads at a glance as "on the team". The pin centred and filling about 86% of the canvas. No people, no hands. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `leader-badge.png`

Used on: the current leader's seat (`SafehouseTable`).

```text
A small brass oil lamp of the kind used in a safehouse cellar, seen from directly above at a slight tilt: a round brass base (#c89b5e), a glass chimney glowing with a warm tungsten-amber flame, a little ring handle on one side, the light spilling softly onto its own base, crisp dark outline. Neither teal nor crimson. It reads at a glance as "the one who holds the light leads". The lamp centred and filling about 86% of the canvas. No people, no hands. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-03"></a>

## Batch 03 · Votes and seats (8)

**Setup block** — paste first:

```text
Painterly ink-and-gouache noir illustration of a rain-soaked surveillance city at night under an unnamed near-future regime with a retro dieselpunk edge: visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy paper; crisp, readable silhouettes; a world of worn oak, paper maps, manual typewriters, tin mugs, valve radio sets, string on corkboard, wax-sealed envelopes, tarnished brass, wet asphalt and rusted iron; two lights only, warm tungsten lamp amber inside the safehouse against the regime's cold sodium-orange streetlights and monitor-green glow outside; tense, conspiratorial and noir, never gory, never cartoonish, never glossy 3D, and never in the style of any published board game's box art. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no logos, no signature, no watermark. This batch is the vote tokens and the parts of each seat at the table: its rim, its glows, a seat with no portrait and the marker for whoever has the floor. Each is drawn alone, seen exactly from above, perfectly circular where it is round, centred, bold enough to read at a small size. Votes are not loyalty, so nothing in this batch uses teal or crimson: approve is light, reject is dark. One coherent set: the same top-down view, the same warm light from the upper left, the same crisp outline. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark.
```

### `vote-approve.png`

Used on: an Approve vote, flipped on a seat (`SafehouseTable`).

```text
A round vote token seen exactly from above: a thick disc of ivory enamel (#e9dcc0) in a thin brass rim, bearing a raised brass emblem of a lantern with its shutter thrown open and its flame burning bright warm amber, a soft glow around it. It reads at a glance as "yes, go ahead". Neither teal nor crimson. The token centred and filling about 86% of the canvas. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `vote-reject.png`

Used on: a Reject vote, flipped on a seat (`SafehouseTable`).

```text
A round vote token seen exactly from above: a thick disc of black enamel (#1d1a17) in a thin brass rim, bearing a raised brass emblem of the same lantern with its slatted shutter closed tight, no flame showing, a thin curl of smoke rising from its top. It reads at a glance as "no, not this team". Neither teal nor crimson. The token centred and filling about 86% of the canvas. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `vote-back.png`

Used on: a vote token face down, before the flip (`SafehouseTable`).

```text
The back of a round vote token seen exactly from above: a thick disc of dull gunmetal grey in a thin brass rim, engraved with a fine symmetrical guilloche pattern around a small blank circle in its centre, matte and low in contrast, giving nothing away. Neither teal nor crimson, neither light nor dark. The token centred and filling about 86% of the canvas. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `seat-rim.png`

Used on: the frame of every seat; the portrait sits inside (`SafehouseTable`).

```text
The rim of a round seat token seen exactly from above: a perfectly circular ring of dark worn oak with an inner bevel of tarnished brass (#c89b5e), like the bezel of an old dashboard gauge, four tiny brass screw heads evenly spaced around it, the brass catching a soft warm highlight at the upper left. The ring is about one eighth of the token's width thick. The whole inside of the ring is fully transparent, because the game puts the portrait there. The ring centred and filling about 96% of the canvas. No markings, no numbers. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `glow-leader.png`

Used on: the leader's seat (`SafehouseTable`).

```text
A soft ring of warm tungsten lamplight seen exactly from above: a perfectly circular halo of glowing amber light (#c89b5e brightening toward warm gold) brightest just outside a token's edge and fading smoothly outward, with a few drifting dust motes caught in it, like the pool of light under a hanging lamp. The inner circle, about 70% of the canvas wide, is fully transparent, because a token sits there. The glow centred and filling the canvas. No hard edges, no objects, neither teal nor crimson. Isolated on a fully transparent background, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `glow-team.png`

Used on: a seat on the proposed team (`SafehouseTable`).

```text
A ring of pale searchlight seen exactly from above: a perfectly circular band of cool cream-white light (#e9dcc0) with a crisp inner edge and a soft outer falloff, faint rain streaks drifting through it, as if a hand torch were trained on the chosen. The inner circle, about 70% of the canvas wide, is fully transparent, because a token sits there. The ring centred and filling about 92% of the canvas. No objects, neither teal nor crimson. Isolated on a fully transparent background, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `token-back.png`

Used on: a seat with no portrait, inside the rim (`SafehouseTable`).

```text
A round seat token face seen exactly from above: a perfectly circular disc of cream card stock (#e9dcc0) stained darker at the edges, with a single faded ink thumbprint pressed slightly off-centre and a fine ring of tiny printed dots around the edge, like a blank identity card. Muted and low in contrast, because the game may write a player's initial over its centre. Neither teal nor crimson. The disc centred and filling about 86% of the canvas, so it sits inside the seat rim. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `marker-speaking.png`

Used on: a bot with the floor, writing its line (`SafehouseTable`, `Feed`).

```text
A small, sturdy manual typewriter seen from a slight three-quarter angle above, black enamel body with worn brass trim, a sheet of cream paper (#e9dcc0) rolled into it with a few blurred unreadable lines typed, one key bar caught mid-strike, lit warm amber from the upper left with a crisp dark outline. It reads at a glance as "someone is writing a line". Neither teal nor crimson. The typewriter centred and filling about 86% of the canvas. No people, no hands, no readable letters. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-04"></a>

## Batch 04 · Loyalty and AI crests (9)

**Setup block** — paste first:

```text
Painterly ink-and-gouache noir illustration of a rain-soaked surveillance city at night under an unnamed near-future regime with a retro dieselpunk edge: visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy paper; crisp, readable silhouettes; a world of worn oak, paper maps, manual typewriters, tin mugs, valve radio sets, string on corkboard, wax-sealed envelopes, tarnished brass, wet asphalt and rusted iron; two lights only, warm tungsten lamp amber inside the safehouse against the regime's cold sodium-orange streetlights and monitor-green glow outside; tense, conspiratorial and noir, never gory, never cartoonish, never glossy 3D, and never in the style of any published board game's box art. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no logos, no signature, no watermark. This batch is the two sides and the three skill levels of the AI operatives: loyalty card art, the sides' seals, and small heraldic crests. Cards are seen perfectly straight on as card art with slightly rounded corners and no words; seals and crests are single bold emblems, flat and symmetrical, with a thick dark outline, so they read at a tiny size. The Resistance is teal (#2f8f8a, light #7fd1c8), the Spies crimson (#a3201c, dark #5e0f0d), and that colour dominates their pieces; the AI levels and the loyalty back are brass (#c89b5e), cream and ink. One coherent set: the same light from the upper left, the same outline weight. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark.
```

### `role-resistance.png`

Used on: your loyalty card when you are Resistance (`RoleRail`).

```text
A loyalty card seen perfectly straight on, slightly rounded corners, its art a small painted still life in teal light: a stencilled rising sun sprayed in teal paint (#2f8f8a) on a wet brick wall at night, a paint can and a rolled bundle of leaflets tied with string at its foot, a warm safehouse lamp glow from a cellar window at the lower left, the whole card framed by a thin light-teal border (#7fd1c8). Defiant and hopeful. The lower third of the card is darker and even, because the game may set a word there. No words, no letters, no numbers. No people, no hands. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `role-spy.png`

Used on: your loyalty card when you are a Spy (`RoleRail`).

```text
A loyalty card seen perfectly straight on, slightly rounded corners, its art a small painted still life in crimson light: a regime surveillance camera mounted on a wet concrete wall at night, its lens glowing crimson (#a3201c), a coil of wire running from it into a crack in the wall, a folded wax-sealed envelope tucked behind a pipe, the whole card framed by a thin dark-red border (#5e0f0d). Watchful and treacherous. The lower third of the card is darker and even, because the game may set a word there. No words, no letters, no numbers. No people, no hands. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `seal-resistance.png`

Used on: your loyalty, the winner, the dossier (`RoleRail`, `GameOver`).

```text
A round wax seal pressed in deep teal wax (#2f8f8a) with a lighter teal sheen (#7fd1c8), its edge irregular where the wax spread, the impression showing a rising sun over a broken chain, slightly embossed and catching a warm highlight at the upper left. It reads as "the Resistance". The seal centred and filling about 86% of the canvas, seen straight on. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `seal-spy.png`

Used on: your loyalty, the spies' reveal, the winner (`RoleRail`, `GameOver`).

```text
A round wax seal pressed in crimson wax (#a3201c) darkening to dark red (#5e0f0d) at the edge, its edge irregular where the wax spread, the impression showing a single open eye inside a cog wheel, slightly embossed and catching a warm highlight at the upper left. It reads as "the Spies". The seal centred and filling about 86% of the canvas, seen straight on. Never gory. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `loyalty-back.png`

Used on: a loyalty card face down; the deal (`RoleRail`).

```text
The back of a loyalty card seen perfectly straight on, slightly rounded corners: aged cream card stock (#e9dcc0) printed in faded ink (#1d1a17) with a symmetrical engraving of a closed padlock over a folded city map, framed by a fine double border and a ring of tiny printed stars, a small brass-coloured corner ornament in each corner. Neither teal nor crimson, so it gives nothing away. Even and low in contrast. No words, no letters, no numbers. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `crest-recruit.png`

Used on: the easiest AI level's card on the setup screen.

```text
A small round roundel of tarnished brass (#c89b5e) with a simple plain rim, bearing a single emblem in dark ink: one plain old door key. It reads as "the first, simplest skill level". Flat, symmetrical, thick dark outline, the plainest of the three roundels. Neither teal nor crimson. The roundel centred and filling about 86% of the canvas. No people. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `crest-operative.png`

Used on: the middle AI level's card on the setup screen.

```text
A small round roundel of tarnished brass (#c89b5e) with a rim of small engraved beads, bearing a single emblem in dark ink: a pair of crossed lock picks over a small compass rose. It reads as "the middle skill level, a trained hand". Flat, symmetrical, thick dark outline, a little richer than the first roundel. Neither teal nor crimson. The roundel centred and filling about 86% of the canvas. No people. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `crest-mastermind.png`

Used on: the hardest AI level's card on the setup screen.

```text
A small round roundel of tarnished brass (#c89b5e) with an ornate rim of engraved laurel and tiny stars, bearing a single emblem in dark ink: a round magnifying lens held over a folded city map criss-crossed with fine string lines, a glint of light on the lens. It reads as "the highest skill level, sharp and calculating". Flat, symmetrical, thick dark outline, the richest of the three roundels. Neither teal nor crimson. The roundel centred and filling about 86% of the canvas. No people. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `icon-hear.png`

Used on: the "Hear Vera" button (`FloorButton`).

```text
An old ribbon microphone on a short chrome-and-brass stand, its grille rounded and slotted, tilted slightly toward the viewer, three short curved strokes of sound radiating from it drawn as simple ink lines, lit warm amber from the upper left with a thick dark outline. It reads at a glance as "hear the next speaker". Neither teal nor crimson. The microphone centred and filling about 86% of the canvas. No people, no hands. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-05"></a>

## Batch 05 · Phase medallions (8)

**Setup block** — paste first:

```text
Painterly ink-and-gouache noir illustration of a rain-soaked surveillance city at night under an unnamed near-future regime with a retro dieselpunk edge: visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy paper; crisp, readable silhouettes; a world of worn oak, paper maps, manual typewriters, tin mugs, valve radio sets, string on corkboard, wax-sealed envelopes, tarnished brass, wet asphalt and rusted iron; two lights only, warm tungsten lamp amber inside the safehouse against the regime's cold sodium-orange streetlights and monitor-green glow outside; tense, conspiratorial and noir, never gory, never cartoonish, never glossy 3D, and never in the style of any published board game's box art. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no logos, no signature, no watermark. This batch is the set of round medallions that name each part of a round: the deal, the plot cards, the proposal, the talk, the vote, the mission, its result and the final accusation. Each is a small round painted vignette set into a thin ring of tarnished brass (#c89b5e), seen straight on, like the face of an old gauge; the vignette must still read at a small size, with one clear subject and a strong silhouette. Nothing in this batch uses teal or crimson; any string is faded ochre, never red. One coherent set: the same round brass ring, the same thickness, the same lamp light. Isolated on a fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark.
```

### `phase-reveal.png`

Used on: the deal, when everyone learns their loyalty (`PhaseBanner`).

```text
A round medallion in a thin ring of tarnished brass: inside, a single cream envelope (#e9dcc0) on dark oak, its wax seal just broken, a card slid halfway out showing only its blank patterned back, lit by one warm lamp from the upper left. It reads as "everyone learns who they are, in secret". The medallion centred and filling about 94% of the canvas. No people, no hands. Fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `phase-plot.png`

Used on: the plot cards being dealt (`PhaseBanner`).

```text
A round medallion in a thin ring of tarnished brass: inside, a patch of corkboard with three pinned photographs whose faces are blank and turned away, joined by taut faded ochre string between brass drawing pins, a fan of three face-down cards tucked under one pin, lit by a warm lamp from the upper left. It reads as "schemes are dealt". The medallion centred and filling about 94% of the canvas. No people, no faces, no hands. Fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `phase-propose.png`

Used on: the leader choosing a team (`PhaseBanner`).

```text
A round medallion in a thin ring of tarnished brass: inside, a city street map spread on the oak table seen from above, a small brass oil lamp standing on one corner, and a short row of brass lapel pins laid out across the map as if being chosen, warm light pooling around the lamp. It reads as "the leader picks the team". The medallion centred and filling about 94% of the canvas. No people, no hands. Fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `phase-discuss.png`

Used on: the talk before the vote (`PhaseBanner`).

```text
A round medallion in a thin ring of tarnished brass: inside, three dented tin mugs steaming on the oak table around an old ribbon microphone, a cheap alarm clock beside them, rain streaks on a dark window behind, lit by a warm lamp from the upper left. It reads as "the cell argues it out". The medallion centred and filling about 94% of the canvas. No people, no hands. Fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `phase-vote.png`

Used on: everyone voting on the team (`PhaseBanner`).

```text
A round medallion in a thin ring of tarnished brass: inside, a scatter of round vote tokens on the oak table, some ivory with an open lantern emblem, some black with a closed lantern emblem, and a few still face down in gunmetal grey, lit by a warm lamp from the upper left. It reads as "the votes are cast". Neither teal nor crimson. The medallion centred and filling about 94% of the canvas. No people, no hands. Fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `phase-mission.png`

Used on: the team on its mission (`PhaseBanner`).

```text
A round medallion in a thin ring of tarnished brass: inside, a narrow wet alley at night, a steel door at its end standing ajar with warm light behind it, a searchlight beam sweeping across the low clouds above, cold sodium-orange streetlight (#e08a2e) glinting on the puddles. It reads as "the team goes out". The medallion centred and filling about 94% of the canvas. No people, no figures. Fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `phase-result.png`

Used on: the mission cards being shuffled and revealed (`PhaseBanner`).

```text
A round medallion in a thin ring of tarnished brass: inside, a slit-open envelope on the oak table with a small fan of mission cards spilling out face down, their patterned backs only, a brass letter opener beside them, lit by a warm lamp from the upper left. It reads as "the mission's cards come back". Neither teal nor crimson. The medallion centred and filling about 94% of the canvas. No people, no hands. Fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `phase-accuse.png`

Used on: the final accusation (the Assassin's shot, the Hunter's accusation) (`PhaseBanner`).

```text
A round medallion in a thin ring of tarnished brass: inside, one empty wooden chair at the end of the oak table caught in a hard white beam of light from above, the rest of the room fallen into deep shadow, a single blank dossier lying on the seat. It reads as "one is singled out". Never violent. The medallion centred and filling about 94% of the canvas. No people, no figures. Fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-06"></a>

## Batch 06 · Scenes (8)

**Setup block** — paste first:

```text
Painterly ink-and-gouache noir illustration of a rain-soaked surveillance city at night under an unnamed near-future regime with a retro dieselpunk edge: visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy paper; crisp, readable silhouettes; a world of worn oak, paper maps, manual typewriters, tin mugs, valve radio sets, string on corkboard, wax-sealed envelopes, tarnished brass, wet asphalt and rusted iron; two lights only, warm tungsten lamp amber inside the safehouse against the regime's cold sodium-orange streetlights and monitor-green glow outside; tense, conspiratorial and noir, never gory, never cartoonish, never glossy 3D, and never in the style of any published board game's box art. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no logos, no signature, no watermark. This batch is eight wide, opaque establishing views, used as the backdrop of the card that announces each part of the game and as the game-over header. The game sets a big title and a line of text across the middle of each one, so every scene keeps its middle third quiet, dark and even, low in contrast, with the interest at the left and right ends. One coherent set: the same safehouse room and the same city seen from it, only the light and the details changing. Teal and crimson appear only in the success, sabotage and ending scenes, and only as restrained accents. Full-bleed and opaque to every edge.
```

### `scene-briefing.png`

Used on: the deal and the start of a round (`PhaseBanner`).

```text
A wide view across the dim safehouse room at night: at the left, a hanging tungsten lamp pours warm amber light over the end of the worn oak table with a spread city map, a manual typewriter and a valve radio set; at the right, a tall rain-streaked window with cold sodium-orange streetlight (#e08a2e) and a far searchlight beyond the glass, a corkboard with pinned papers and faded ochre string on the wall beside it. The middle third of the picture is dark, quiet wall and shadow, even and low in contrast, for a title. No people, no figures. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no logos, no watermark. Wide composition, 3:1 aspect ratio.
```

### `scene-vote.png`

Used on: the vote on the team (`PhaseBanner`).

```text
The same wide view of the safehouse room, closer on the table: at the left, a scatter of round vote tokens, ivory and black, and three dented tin mugs under the warm lamp; at the right, an old alarm clock and a ribbon microphone beside a half-drawn blackout blind with sodium-orange light (#e08a2e) cutting through its slats. Tension, a decision about to be made. The middle third of the picture is quiet, even shadow over the oak, low in contrast, for a title. Neither teal nor crimson. No people, no figures. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no logos, no watermark. Wide composition, 3:1 aspect ratio.
```

### `scene-mission.png`

Used on: the team on its mission (`PhaseBanner`).

```text
A wide, low view of a rain-soaked city street at night: at the left, a narrow alley with a steel service door ajar and a rusted fire escape; at the right, the base of a concrete regime ministry with a monitor-green security booth (#6fbf73) and a searchlight sweeping the low clouds; cold sodium-orange streetlights (#e08a2e) reflected in long streaks on the wet asphalt. Stealth and nerve. The middle third of the picture is dark, wet street and rain, even and low in contrast, for a title. Neither teal nor crimson. No people, no figures. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no logos, no watermark. Wide composition, 3:1 aspect ratio.
```

### `scene-sabotage.png`

Used on: a mission that failed (`PhaseBanner`).

```text
The same wide, low view of the rain-soaked street at night, now gone wrong: at the left, a junction box hanging open with a thick cable cut clean through, one small crimson spark (#a3201c) at the cut; at the right, the streetlights along the ministry wall dead and dark, only the searchlights still sweeping, a dropped satchel lying in a puddle. Betrayal, quiet and cold. The middle third of the picture is dark street and rain, even and low in contrast, for a title. Never gory. No people, no figures. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no logos, no watermark. Wide composition, 3:1 aspect ratio.
```

### `scene-success.png`

Used on: a mission that succeeded (`PhaseBanner`).

```text
The same wide, low view of the rain-soaked street at night, the mission done: at the left, a regime broadcast mast with its warning lights gone dark and a stencilled rising sun in teal paint (#2f8f8a) fresh on the wall below it; at the right, the ministry's monitor screens blank, a stack of leaflets fluttering down from a rooftop, the rain easing. Quiet triumph. The middle third of the picture is dark, even sky and street, low in contrast, for a title. No people, no figures. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no logos, no watermark. Wide composition, 3:1 aspect ratio.
```

### `scene-hammer.png`

Used on: the fifth rejected team, when the cell falls apart (`PhaseBanner`).

```text
The same wide view of the safehouse room, abandoned in a hurry: at the left, chairs knocked over around the oak table, the hanging lamp swinging and throwing its warm light askew, papers and vote tokens scattered on the floor; at the right, the door flung open onto a dark stairwell and a hard sodium-orange searchlight (#e08a2e) sweeping through the rain-streaked window. The cell has fallen apart. The middle third of the picture is dark shadow, even and low in contrast, for a title. Neither teal nor crimson. Never violent. No people, no figures. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no logos, no watermark. Wide composition, 3:1 aspect ratio.
```

### `end-resistance.png`

Used on: the game-over header when the Resistance wins (`GameOver`).

```text
A wide view from the safehouse window at first dawn over the city: at the left, the window thrown open, the tungsten lamp still burning on the sill beside a tin mug; at the right, the concrete ministry tower with its searchlights dead, the big blank propaganda posters torn half down the walls, and teal banners (#2f8f8a) hanging from the windows of the street below; the rain stopped, the sky clearing from night slate (#141820) to pale gold. Relief and liberation. The middle third of the picture is a soft, even, glowing sky, low in contrast, for a title. No people, no figures. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no logos, no watermark. Wide composition, 3:1 aspect ratio.
```

### `end-spies.png`

Used on: the game-over header when the Spies win (`GameOver`).

```text
A wide view of the safehouse room raided and empty: at the left, the door broken open and the oak table bare, the hanging lamp out and dangling; at the right, the window full of hard searchlight and long crimson regime banners (#a3201c, dark #5e0f0d) unfurled down the ministry tower outside, the monitor screens across the street glowing green (#6fbf73) and watching. Dread, the cell is broken. Never violent, no bodies. The middle third of the picture is dark, even shadow, low in contrast, for a title. No people, no figures. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no logos, no watermark. Wide composition, 3:1 aspect ratio.
```

---

<a id="batch-07"></a>

## Batch 07 · Plot cards (9)

**Setup block** — paste first:

```text
Painterly ink-and-gouache noir illustration of a rain-soaked surveillance city at night under an unnamed near-future regime with a retro dieselpunk edge: visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy paper; crisp, readable silhouettes; a world of worn oak, paper maps, manual typewriters, tin mugs, valve radio sets, string on corkboard, wax-sealed envelopes, tarnished brass, wet asphalt and rusted iron; two lights only, warm tungsten lamp amber inside the safehouse against the regime's cold sodium-orange streetlights and monitor-green glow outside; tense, conspiratorial and noir, never gory, never cartoonish, never glossy 3D, and never in the style of any published board game's box art. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no logos, no signature, no watermark. This batch is the art of the plot cards, one distinct picture per effect: each is a small painted still life of objects that tells the card's idea at a glance, never its rules. Each card is seen perfectly straight on, slightly rounded corners, a thin brass-coloured border (#c89b5e), the picture filling its upper two thirds and the lower third darker and even, because the game sets the card's name and effect there. Plot cards belong to no side, so nothing in this batch uses teal or crimson. One coherent set: the same border, the same warm lamp from the upper left, the same painterly finish. Transparent outside each card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark.
```

### `plot-overheard-conversation.png`

Used on: the Overheard Conversation plot card (look at a neighbour's card).

```text
A plot card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: its picture a drinking glass pressed upside down against a thin wallpapered wall, a pair of old headphones beside it with their cord running into a hole in the plaster, a faint line of warm light under the next room's door. It reads as "listening in on the one beside you". The lower third of the card darker and even for text. Neither teal nor crimson. No people, no hands, no words. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `plot-opinion-maker.png`

Used on: the Opinion Maker plot card (vote first, face up, for good).

```text
A plot card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: its picture a tall brass loudspeaker horn bolted to a lamp post, aimed down at the street, a single vote token lying face up on the pavement beneath it in a cone of light. It reads as "your opinion goes first and out loud". The lower third of the card darker and even for text. Neither teal nor crimson. No people, no hands, no words. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `plot-establish-confidence.png`

Used on: the Establish Confidence plot card (the leader shows their card).

```text
A plot card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: its picture a small brass oil lamp standing on an opened identity folder on the oak table, its glow falling across a card lying face up beside it whose face is blank and pale, an unlocked padlock set next to it. It reads as "the leader opens up to earn trust". The lower third of the card darker and even for text. Neither teal nor crimson. No people, no hands, no words. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `plot-open-up.png`

Used on: the Open Up plot card (the holder shows their card).

```text
A plot card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: its picture a battered tin lockbox standing open on the oak table, its lid back, a single blank pale card propped up inside it in warm lamp light, the key still in the lock. It reads as "showing your hand to someone". The lower third of the card darker and even for text. Neither teal nor crimson. No people, no hands, no words. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `plot-no-confidence.png`

Used on: the No Confidence plot card (cancel an approved team).

```text
A plot card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: its picture a row of brass team pins on a map, a heavy ink line struck right through them, a fountain pen lying across the map where it was dropped, a blotted pool of ink spreading beside it. It reads as "the approved team is thrown out". The lower third of the card darker and even for text. Neither teal nor crimson. No people, no hands, no words. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `plot-keeping-a-close-eye.png`

Used on: the Keeping a Close Eye on You plot card (peek at a played mission card).

```text
A plot card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: its picture a jeweller's loupe resting on a face-down mission card whose corner is lifted just enough to show a sliver of pale face, a thin beam of torchlight falling on the lifted corner. It reads as "a secret look at what was played". The lower third of the card darker and even for text. Neither teal nor crimson on the card's face. No people, no hands, no words. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `plot-strong-leader.png`

Used on: the Strong Leader plot card (take the lead).

```text
A plot card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: its picture a brass oil lamp being carried away from the table on its ring handle, caught swinging mid-move, its warm light streaking, an empty brass lamp-stand left behind. It reads as "seizing the lead". The lower third of the card darker and even for text. Neither teal nor crimson. No people, no hands, no words: the lamp seems to swing on its own. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `plot-in-the-spotlight.png`

Used on: the In the Spotlight plot card (a mission card must be played face up).

```text
A plot card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: its picture a single mission card lying face up on bare concrete in the hard white circle of a searchlight, its face blank and pale, the rest of the ground in deep shadow, rain falling through the beam. It reads as "forced into the open". The lower third of the card darker and even for text. Neither teal nor crimson. No people, no hands, no words. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `plot-take-responsibility.png`

Used on: the Take Responsibility plot card (take a plot card from someone).

```text
A plot card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: its picture a coat hook on a wall with a trench coat hanging from it, a plot card being drawn out of the coat's pocket on a thin brass clip on a string that runs away out of frame, a hat on the hook above. It reads as "taking another's burden". The lower third of the card darker and even for text. Neither teal nor crimson. No people, no hands, no words. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

---

<a id="batch-08"></a>

## Batch 08 · Module tokens and cards (9)

**Setup block** — paste first:

```text
Painterly ink-and-gouache noir illustration of a rain-soaked surveillance city at night under an unnamed near-future regime with a retro dieselpunk edge: visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy paper; crisp, readable silhouettes; a world of worn oak, paper maps, manual typewriters, tin mugs, valve radio sets, string on corkboard, wax-sealed envelopes, tarnished brass, wet asphalt and rusted iron; two lights only, warm tungsten lamp amber inside the safehouse against the regime's cold sodium-orange streetlights and monitor-green glow outside; tense, conspiratorial and noir, never gory, never cartoonish, never glossy 3D, and never in the style of any published board game's box art. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no logos, no signature, no watermark. This batch is the modules' extra pieces: the plot card back, the round tokens the modules put on a seat, the special mission cards and the chief's loyalty card. Tokens are single bold emblems on round discs in a thin brass rim, seen exactly from above, centred, readable at a tiny size; cards are seen perfectly straight on with slightly rounded corners and no words, the same card stock as the mission cards. A piece that belongs to the Resistance carries teal (#2f8f8a, light #7fd1c8), one that belongs to the Spies carries crimson (#a3201c, dark #5e0f0d); the side-less tokens are brass, cream and ink. One coherent set: the same light from the upper left, the same crisp outline. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark.
```

### `plot-back.png`

Used on: a plot card face down, in the deck and in hand.

```text
The back of a plot card seen perfectly straight on, slightly rounded corners: dark umber card (#1d1a17 warmed toward brown) printed in faded brass (#c89b5e) with a symmetrical engraving of a corkboard pin joined by fine string lines to four smaller pins in a diamond, framed by a fine double border. Neither teal nor crimson, so it gives nothing away. Even and low in contrast. No words, no letters, no numbers. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `token-watch.png`

Used on: the Rogue module's Watch token on a seat.

```text
A round token seen exactly from above: a cream enamel disc (#e9dcc0) in a thin brass rim, bearing a raised dark-ink emblem of a pair of field binoculars, a small glint on each lens. It reads at a glance as "under watch". Neither teal nor crimson. The token centred and filling about 86% of the canvas. No people, no hands. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `token-sergeant.png`

Used on: the Sergeant token on a seat.

```text
A round token seen exactly from above: a dark olive-drab enamel disc in a thin brass rim, bearing a raised brass emblem of three chevrons stacked over a small field whistle on a cord. It reads at a glance as "the sergeant, second in command of the team". Neither teal nor crimson. The token centred and filling about 86% of the canvas. No people, no hands. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `token-inquisitor.png`

Used on: the Inquisitor token on a seat.

```text
A round token seen exactly from above: a black enamel disc in a thin brass rim, bearing a raised brass emblem of an old desk interrogation lamp on a jointed arm, its shade aimed down, a cone of cold white light falling from it. It reads at a glance as "the inquisitor who questions loyalty". Neither teal nor crimson. Never violent. The token centred and filling about 86% of the canvas. No people, no hands. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `token-investigator.png`

Used on: the Investigator token on a seat.

```text
A round token seen exactly from above: a deep slate-grey enamel disc (#141820 lightened) in a thin brass rim, bearing a raised brass emblem of a magnifying glass over a single fingerprint. It reads at a glance as "the investigator". Neither teal nor crimson. The token centred and filling about 86% of the canvas. No people, no hands. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `card-rogue-success.png`

Used on: the Rogue module's special success card (`MissionReveal`).

```text
A mission card seen perfectly straight on, slightly rounded corners, its face cream card stock (#e9dcc0) with a thin teal border (#2f8f8a) broken at one corner. In the middle, one bold emblem in teal and light teal (#7fd1c8): a lone wolf's head stencil sprayed over a rising sun, the paint dripping slightly, a single set of footprints leading away beneath it. A lone operative's success, simple enough to read at a small size. No words, no letters, no numbers on the card. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `card-reverse.png`

Used on: the Reverser module's Reverse card (`MissionReveal`).

```text
A mission card seen perfectly straight on, slightly rounded corners, its face cream card stock (#e9dcc0) with a border split down its length, teal (#2f8f8a) on the left and crimson (#a3201c) on the right. In the middle, one bold emblem in ink and brass: an old heavy knife switch thrown from one side to the other, a curved arrow of sparks tracing its swing. It reads as "it turns the result around". No words, no letters, no numbers on the card. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `card-chief-fail.png`

Used on: the Spy Chief's special fail card (`MissionReveal`).

```text
A mission card seen perfectly straight on, slightly rounded corners, its face cream card stock (#e9dcc0) toned darker, with a heavier double crimson border (#a3201c, dark #5e0f0d). In the middle, one bold emblem in crimson: a cut cable with its spark, crowned by a small iron officer's star, heavier and more severe than the ordinary fail emblem. The chief's sabotage, simple enough to read at a small size. No words, no letters, no numbers on the card. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `loyalty-chief.png`

Used on: the Hunter module's chief loyalty card (`RoleRail`).

```text
A loyalty card seen perfectly straight on, slightly rounded corners, cream card stock (#e9dcc0) with a fine double border in brass (#c89b5e): in the middle, one bold emblem in ink and brass, an old brass officer's star pinned on a folded command map, a small key hanging from the star on a ribbon. Neither teal nor crimson, because either side has a chief. It reads as "you are the chief". The lower third of the card plain and even. No words, no letters, no numbers. No people, no hands. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

---

<a id="batch-09"></a>

## Batch 09 · Loyalty and the Assassin module (9)

The first three cards are objects; the six character cards are people. A character card is one in-world figure, waist-up, painted as a portrait card: not a player at a table, nothing that shows a game being played. Allegiance shows only as a restrained teal or crimson accent on the figure (a scarf, an armband, a coat lining, a pin), never as a costume colour.

**Setup block** — paste first:

```text
Painterly ink-and-gouache noir illustration of a rain-soaked surveillance city at night under an unnamed near-future regime with a retro dieselpunk edge: visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy paper; crisp, readable silhouettes; a world of worn oak, paper maps, manual typewriters, tin mugs, valve radio sets, string on corkboard, wax-sealed envelopes, tarnished brass, wet asphalt and rusted iron; two lights only, warm tungsten lamp amber inside the safehouse against the regime's cold sodium-orange streetlights and monitor-green glow outside; tense, conspiratorial and noir, never gory, never cartoonish, never glossy 3D, and never in the style of any published board game's box art. People appear only on the character cards, each one in-world figure, waist-up, never players at a table, no hands holding cards or tokens, nothing that shows a game being played. No text, no lettering, no numbers, no logos, no signature, no watermark. This batch is the Defector module's loyalty deck and the character cards of the Assassin module. Every card is seen perfectly straight on, slightly rounded corners, a thin brass-coloured border (#c89b5e), the picture filling the upper two thirds and the lower third darker and even, because the game sets the name there. Character cards are painted portrait cards: one figure, waist-up, three-quarter view, against a dim safehouse or rainy street background, lit warmly from the upper left with a cold rim of streetlight from behind. Allegiance shows only as a restrained accent on the figure: teal (#2f8f8a, light #7fd1c8) for the Resistance, crimson (#a3201c, dark #5e0f0d) for the Spies; nothing else on a card uses those colours. One coherent set: the same border, the same framing, the same two lights. Transparent outside each card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark.
```

### `loyalty-not-chief.png`

Used on: the Hunter module's not-chief loyalty card (`RoleRail`).

```text
A loyalty card seen perfectly straight on, slightly rounded corners, cream card stock (#e9dcc0) with a fine double border in brass (#c89b5e): in the middle, one bold emblem in ink, a plain empty officer's star outline pinned on a folded map with no key on it, quieter and plainer than the chief's card. Neither teal nor crimson. It reads as "you are not the chief". The lower third of the card plain and even. No words, no letters, no numbers. No people, no hands. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `switch-no-change.png`

Used on: the Defector loyalty deck's No Change card.

```text
A loyalty-deck card seen perfectly straight on, slightly rounded corners, cream card stock (#e9dcc0) with a fine brass border: in the middle, one bold emblem in ink and brass, an old toggle switch on a riveted plate, its lever held firmly in place by a small brass padlock, no sparks. Neither teal nor crimson. It reads as "nothing changes". The lower third of the card plain and even. No words, no letters, no numbers. No people, no hands. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `switch-change.png`

Used on: the Defector loyalty deck's Change card.

```text
A loyalty-deck card seen perfectly straight on, slightly rounded corners, cream card stock (#e9dcc0) with a fine border split teal (#2f8f8a) on the left and crimson (#a3201c) on the right: in the middle, one bold emblem in ink and brass, the same toggle switch on a riveted plate, its lever just flipped to the other side with a small burst of sparks and a curved arrow of motion. It reads as "loyalties switch". The lower third of the card plain and even. No words, no letters, no numbers. No people, no hands. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-commander.png`

Used on: the Commander's character card (Resistance; knows the spies).

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: a woman in her late forties with close-cropped iron-grey hair and a weathered, steady face, a long dark wool greatcoat over a knitted jumper, a teal scarf (#2f8f8a) knotted at her throat as the only colour, a leather map case slung on her shoulder, waist-up, three-quarter view, gazing past the viewer with calm authority as if she knows more than she says. Behind her, the dim safehouse with a corkboard of pinned papers, warm lamp light from the upper left and a cold streetlight rim. The lower third of the card darker and even for the name. Hands, if visible, rest at her sides; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-assassin.png`

Used on: the Assassin's character card (Spy; names the Commander at the end).

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: a lean, still man in his thirties with sharp cheekbones and pale watchful eyes under the low brim of a dark fedora, a charcoal overcoat with its collar up and a crimson lining (#a3201c) just showing at the lapel, waist-up, three-quarter view, half in shadow, patient and unreadable. Behind him, a rainy street with a sodium-orange streetlight (#e08a2e) blurred in the wet. No weapon shown, never violent. The lower third of the card darker and even for the name. Hands in his coat pockets; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-body-guard.png`

Used on: the Body Guard's character card (Resistance; knows who the Commander is).

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: a broad-shouldered man in his forties with a shaved head, a short dark beard and a broken nose, a heavy canvas work jacket with a teal armband (#2f8f8a) on one sleeve, waist-up, three-quarter view, standing squarely as if blocking a doorway, alert eyes glancing to one side. Behind him, the safehouse door and stairwell, warm lamp light from the upper left and a cold streetlight rim. Protective and steady. The lower third of the card darker and even for the name. Arms folded; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-deep-cover.png`

Used on: the Deep Cover's character card (Spy; hidden from the Commander).

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: an utterly ordinary-looking clerk in his fifties with thinning hair, round glasses and a tidy grey suit, a mild, forgettable face, a tiny crimson pin (#a3201c) half-hidden under his lapel as the only colour, waist-up, three-quarter view, blending into the background. Behind him, a ministry office corridor with a monitor-green screen (#6fbf73) glowing softly. Harmless on the surface. The lower third of the card darker and even for the name. Hands at his sides; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-blind-spy.png`

Used on: the Blind Spy's character card (Spy; unknown to the other spies).

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: a young woman in her twenties with a dark bob and a guarded expression, wearing small round dark glasses that hide her eyes, a plain raincoat with a thin crimson thread (#a3201c) stitched along its collar, waist-up, three-quarter view, standing alone in fog under a single streetlight, cut off from everyone. Isolated and uncertain. The lower third of the card darker and even for the name. Hands in her pockets; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-false-commander.png`

Used on: the False Commander's character card (Spy; looks like the Commander to the Body Guard).

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: a woman in her late forties dressed almost exactly like the Commander, the same long dark wool greatcoat and leather map case, close-cropped grey hair, but her scarf is crimson (#a3201c) and her smile is a fraction too sure, waist-up, three-quarter view, the same safehouse corkboard behind her but lit a shade colder. An impostor of authority. The lower third of the card darker and even for the name. Hands at her sides; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

---

<a id="batch-10"></a>

## Batch 10 · Characters II (9)

Paired cards are one archetype in two loyalties: the same build, clothing, pose and background, told apart by the teal or crimson accent and a small change of expression.

**Setup block** — paste first:

```text
Painterly ink-and-gouache noir illustration of a rain-soaked surveillance city at night under an unnamed near-future regime with a retro dieselpunk edge: visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy paper; crisp, readable silhouettes; a world of worn oak, paper maps, manual typewriters, tin mugs, valve radio sets, string on corkboard, wax-sealed envelopes, tarnished brass, wet asphalt and rusted iron; two lights only, warm tungsten lamp amber inside the safehouse against the regime's cold sodium-orange streetlights and monitor-green glow outside; tense, conspiratorial and noir, never gory, never cartoonish, never glossy 3D, and never in the style of any published board game's box art. People appear only on the character cards, each one in-world figure, waist-up, never players at a table, no hands holding cards or tokens, nothing that shows a game being played. No text, no lettering, no numbers, no logos, no signature, no watermark. This batch is character cards of the Defector, Rogue, Reverser and Hunter modules, most of them in pairs: the same archetype once for the Resistance and once for the Spies. Every card is seen perfectly straight on, slightly rounded corners, a thin brass-coloured border (#c89b5e), the picture filling the upper two thirds and the lower third darker and even, because the game sets the name there. One figure, waist-up, three-quarter view, against a dim safehouse or rainy street background, lit warmly from the upper left with a cold rim of streetlight from behind. Allegiance shows only as a restrained accent on the figure: teal (#2f8f8a, light #7fd1c8) for the Resistance, crimson (#a3201c, dark #5e0f0d) for the Spies; a pair matches in everything else. One coherent set: the same border, the same framing, the same two lights. Transparent outside each card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark.
```

### `char-defector-resistance.png`

Used on: the Resistance Defector's character card.

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: a man in his early thirties with tousled dark hair and stubble, wearing a regime-issue grey uniform jacket unbuttoned and half shrugged off one shoulder over a civilian shirt, a teal armband (#2f8f8a) tied over the uniform's sleeve, waist-up, three-quarter view, looking back over his shoulder with resolve, caught between two lives. Behind him, a rain-streaked doorway between a cold street and a warm safehouse. The lower third of the card darker and even for the name. Hands at his sides; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-defector-spy.png`

Used on: the Spy Defector's character card.

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: the same man in his early thirties with tousled dark hair and stubble, the same grey uniform jacket half shrugged off one shoulder, the same pose looking back over his shoulder, but a crimson armband (#a3201c) tied over the sleeve and a colder, calculating look in his eyes. Behind him, the same rain-streaked doorway between a cold street and a warm safehouse. The lower third of the card darker and even for the name. Hands at his sides; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-rogue-resistance.png`

Used on: the Resistance Rogue's character card.

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: a wiry woman in her late twenties with wind-tangled auburn hair and a scar through one eyebrow, a battered leather flight jacket with motorcycle goggles pushed up on her forehead, a teal neckerchief (#2f8f8a), waist-up, three-quarter view, a wolfish half-grin, a lone operative who plays by her own rules. Behind her, a rooftop in the rain with water tanks and a distant searchlight. The lower third of the card darker and even for the name. Hands tucked in her jacket; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-rogue-spy.png`

Used on: the Spy Rogue's character card.

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: the same wiry woman in her late twenties with wind-tangled auburn hair, the scarred eyebrow, the battered leather flight jacket and goggles on her forehead, the same pose and rooftop in the rain, but a crimson neckerchief (#a3201c) and a narrower, more predatory grin. The lower third of the card darker and even for the name. Hands tucked in her jacket; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-reverser-resistance.png`

Used on: the Resistance Reverser's character card.

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: a stocky radio technician in his fifties with a grey walrus moustache and magnifying spectacles pushed up on his brow, oil-stained overalls with a tool roll across his chest, a teal rag (#2f8f8a) in his breast pocket, waist-up, three-quarter view, a sly, knowing look, the man who can turn any circuit around. Behind him, a workbench wall of valve radios and coiled wire under the warm lamp. The lower third of the card darker and even for the name. Arms folded; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-reverser-spy.png`

Used on: the Spy Reverser's character card.

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: the same stocky radio technician in his fifties with the grey walrus moustache, magnifying spectacles and oil-stained overalls with a tool roll, the same pose and workbench of valve radios behind him, but a crimson rag (#a3201c) in his breast pocket and a guarded, sidelong look. The lower third of the card darker and even for the name. Arms folded; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-chief-resistance.png`

Used on: the Resistance Chief's character card (Hunter module).

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: a dignified older man in his sixties with white swept-back hair and a neat white beard, a dark waistcoat with a brass pocket-watch chain under a worn tweed jacket, a small teal enamel star (#2f8f8a) on his lapel, waist-up, three-quarter view, grave and composed, the hidden head of the cell. Behind him, a book-lined back room under the warm lamp. The lower third of the card darker and even for the name. Hands clasped behind his back; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-chief-spy.png`

Used on: the Spy Chief's character card (Hunter module).

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: the same dignified older man in his sixties with white swept-back hair and white beard, the same waistcoat, watch chain and tweed jacket, the same pose and book-lined room, but a small crimson enamel star (#a3201c) on his lapel and a cold, appraising stare. The lower third of the card darker and even for the name. Hands clasped behind his back; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-hunter-resistance.png`

Used on: the Resistance Hunter's character card (Hunter module).

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: a lean woman in her forties with black hair pulled back tight and a hawkish face, a belted trench coat with field binoculars on a strap round her neck, a teal scarf (#2f8f8a) tucked into the collar, waist-up, three-quarter view, eyes narrowed as if tracking someone through a crowd. Behind her, a rainy street at night under sodium-orange streetlights (#e08a2e). Relentless and sharp. The lower third of the card darker and even for the name. Hands in her coat pockets; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

---

<a id="batch-11"></a>

## Batch 11 · Characters III and debrief (9)

**Setup block** — paste first:

```text
Painterly ink-and-gouache noir illustration of a rain-soaked surveillance city at night under an unnamed near-future regime with a retro dieselpunk edge: visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy paper; crisp, readable silhouettes; a world of worn oak, paper maps, manual typewriters, tin mugs, valve radio sets, string on corkboard, wax-sealed envelopes, tarnished brass, wet asphalt and rusted iron; two lights only, warm tungsten lamp amber inside the safehouse against the regime's cold sodium-orange streetlights and monitor-green glow outside; tense, conspiratorial and noir, never gory, never cartoonish, never glossy 3D, and never in the style of any published board game's box art. People appear only on the character cards, each one in-world figure, waist-up, never players at a table, no hands holding cards or tokens, nothing that shows a game being played; the debrief pieces show no people. No text, no lettering, no numbers, no logos, no signature, no watermark. This batch is the last character cards of the Hunter module and the parts of the game-over dossier. Character cards are seen perfectly straight on, slightly rounded corners, a thin brass-coloured border (#c89b5e), one figure, waist-up, three-quarter view, the lower third darker and even for the name, lit warmly from the upper left with a cold rim of streetlight; allegiance only as a restrained accent, teal (#2f8f8a) for the Resistance, crimson (#a3201c) for the Spies. The dossier pieces are a manila folder, rubber-stamp marks and a paperclipped photo frame, all blank where the game writes. One coherent set: the same border, the same light, the same paper. Transparent outside each card's rounded corners and around each piece unless the prompt says opaque, no cast shadow, no text, no lettering, no numbers, no watermark.
```

### `char-hunter-spy.png`

Used on: the Spy Hunter's character card (Hunter module).

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: the same lean woman in her forties with black hair pulled back tight and a hawkish face, the same belted trench coat and field binoculars, the same pose and rainy street under sodium-orange streetlights, but a crimson scarf (#a3201c) tucked into the collar and a colder, hungrier look. The lower third of the card darker and even for the name. Hands in her coat pockets; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-dummy-agent.png`

Used on: the Dummy Agent's character card (Resistance, Hunter module).

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: a nervous young man of about twenty with big ears and a hopeful face, swamped by a borrowed officer's greatcoat two sizes too big, a teal armband (#2f8f8a) slipping down one sleeve, waist-up, three-quarter view, trying hard to look important, a decoy drawing eyes away from the real chief. Behind him, the dim safehouse under the warm lamp. The lower third of the card darker and even for the name. Hands lost in the long sleeves; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-coordinator.png`

Used on: the Coordinator's character card (Resistance, Hunter module).

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: a brisk woman in her thirties with neat pinned-up brown hair and a pencil behind one ear, a bakelite headset with one earpiece over her head, a cardigan over a blouse with a teal ribbon (#2f8f8a) at the collar, waist-up, three-quarter view, alert and organised, the one who keeps the cell's lines open. Behind her, an old telephone switchboard with patch cords under the warm lamp. The lower third of the card darker and even for the name. Hands at rest out of frame; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-deep-agent.png`

Used on: the Deep Agent's character card (Spy, Hunter module).

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: a quiet, grandmotherly woman in her sixties with silver hair in a bun and half-moon reading glasses, a plain knitted shawl over a dark dress, a crimson ribbon bookmark (#a3201c) peeking from the book tucked under her arm, waist-up, three-quarter view, a kind face with eyes that miss nothing. Behind her, the shelves of a lending library at night with a monitor-green glow (#6fbf73) through a back-room door. Long embedded and patient. The lower third of the card darker and even for the name. Nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `char-pretender.png`

Used on: the Pretender's character card (Spy, Hunter module).

```text
A character card seen perfectly straight on, slightly rounded corners, a thin brass-coloured border: a woman in her thirties dressed almost exactly like the Coordinator, the same pinned-up brown hair, bakelite headset and cardigan, the same switchboard behind her, but a crimson ribbon (#a3201c) at her collar and her eyes sliding sideways toward the viewer, a borrowed role worn a little too well. The lower third of the card darker and even for the name. Hands at rest out of frame; nothing that shows a game. Transparent outside the card's rounded corners, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 2:3 aspect ratio.
```

### `stamp-classified.png`

Used on: a rubber-stamp mark on the game-over dossier (`GameOver`).

```text
A rubber-stamp impression seen perfectly flat and straight on: a wide rectangular double-ruled frame in faded brass-brown ink (#c89b5e darkened toward umber), with small stars at either end, slightly uneven where the stamp pressed harder on one side, the ink broken and grainy like a real stamp on paper, tilted a few degrees. The inside of the frame is completely empty, because the game sets the word there. Neither teal nor crimson. Isolated on a fully transparent background, no paper behind it, no cast shadow, no text, no lettering, no numbers, no watermark. Wide composition, 3:1 aspect ratio.
```

### `stamp-burned.png`

Used on: the stamp on an exposed spy's or a burned operative's entry on the dossier (`GameOver`).

```text
A rubber-stamp impression seen perfectly flat and straight on: a wide rectangular frame with heavy rounded corners in smudged black ink (#1d1a17), a small flame emblem at either end, scorched and slightly charred at one edge as if the paper had been held to a match, the ink broken and grainy, tilted a few degrees the other way. The inside of the frame is completely empty, because the game sets the word there. Neither teal nor crimson. Isolated on a fully transparent background, no paper behind it, no cast shadow, no text, no lettering, no numbers, no watermark. Wide composition, 3:1 aspect ratio.
```

### `folder-dossier.png`

Used on: the backing of the game-over poster (`GameOver`).

```text
An open manila dossier folder seen exactly from above, lying flat and filling the whole canvas edge to edge: two buff card leaves (#e9dcc0 toned toward tan) joined at a centre crease, worn soft at the edges, a coffee-ring stain in one corner, a brass paper fastener at the top of the right leaf, a strip of faded tab along the top edge, faint pencil ruling lines. Both leaves are plain, even and low in contrast, because the game lays the cell's roster, photos and stamps over them. Neither teal nor crimson. No people, no hands. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no stamps, no watermark. Landscape composition, 4:3 aspect ratio.
```

### `frame-evidence.png`

Used on: around a portrait on the game-over dossier (`GameOver`).

```text
An evidence photograph frame seen perfectly straight on: a white-bordered old photo print with a slightly wider bottom margin, its corners a little curled, held by a steel paperclip at the top edge that casts no shadow, a faint fold line across one corner. The whole picture area inside the white border is fully transparent, because the game puts a portrait there, and the bottom margin is plain, because the game writes the name there. Neither teal nor crimson. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Portrait composition, 4:5 aspect ratio.
```

---

<a id="batch-12"></a>

## Batch 12 · Operatives I (9)

The eighteen AI operatives keep their names game after game, so each gets a face. A seat shows the portrait while its loyalty is hidden. These are characters of the city, painted as portraits: head and shoulders only, no hands, nothing that shows a game being played, and nothing that marks anyone as Resistance or Spy.

**Setup block** — paste first:

```text
Painterly ink-and-gouache noir illustration of a rain-soaked surveillance city at night under an unnamed near-future regime with a retro dieselpunk edge: visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy paper; crisp, readable silhouettes; a world of worn oak, paper maps, manual typewriters, tin mugs, valve radio sets, string on corkboard, wax-sealed envelopes, tarnished brass, wet asphalt and rusted iron; two lights only, warm tungsten lamp amber inside the safehouse against the regime's cold sodium-orange streetlights and monitor-green glow outside; tense, conspiratorial and noir, never gory, never cartoonish, never glossy 3D, and never in the style of any published board game's box art. No text, no lettering, no numbers, no logos, no signature, no watermark. This batch is portraits of the cell's operatives, each painted inside a perfect circle as the face of a round seat token: one person, head and shoulders only, facing three-quarters toward the viewer, set against a dark, plain, softly lit background of night slate (#141820), lit warmly from the upper left by an unseen tungsten lamp with a thin cold rim of sodium-orange streetlight (#e08a2e) from behind. Each face has a distinct age, build, hairstyle, safehouse or street clothing of the same world and expression, and each gives away nothing about which side they are on: no teal, no crimson anywhere on them, guarded, intelligent eyes. No hands, no arms raised, no objects held, no cards, no tokens, no table, nothing that shows a game being played. One coherent set: the same circular crop, the same head size, the same background and light, as if all painted by one portrait painter. The circle fills about 96% of the canvas and everything outside it is fully transparent, no cast shadow, no text, no lettering, no numbers, no watermark.
```

### `operative-vera.png`

Used on: Vera's seat while her loyalty is hidden.

```text
A round portrait inside a perfect circle: Vera, a composed woman in her early forties with a sleek silver-streaked black bob and dark brows, a high-necked charcoal knit under a belted grey raincoat, a faint, measured half-smile — the one who always seems to have read the file already. Head and shoulders only, facing three-quarters to the left, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about her side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-milo.png`

Used on: Milo's seat while his loyalty is hidden.

```text
A round portrait inside a perfect circle: Milo, a gangly young man of about twenty-two with a mop of curly brown hair and a patchy first beard, a faded mustard corduroy jacket over a striped shirt, wide earnest eyes and a nervous grin — the eager new recruit who talks a little too fast. Head and shoulders only, facing three-quarters to the right, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about his side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-juno.png`

Used on: Juno's seat while her loyalty is hidden.

```text
A round portrait inside a perfect circle: Juno, a sharp-featured Black woman in her late twenties with a short natural afro and small brass hoop earrings, a dark green mechanic's jacket with the collar turned up, a level, sceptical stare — trusts nobody until the numbers add up. Head and shoulders only, facing three-quarters to the left, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about her side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-tomas.png`

Used on: Tomas's seat while his loyalty is hidden.

```text
A round portrait inside a perfect circle: Tomas, a heavy-set man in his fifties with a grey crew cut, a ruddy face and a thick moustache, a navy dock worker's pea coat over a roll-neck jumper, a gruff, weary frown — an old union man who has heard every promise before. Head and shoulders only, facing three-quarters to the right, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about his side. No hands, no pipe, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-ines.png`

Used on: Ines's seat while her loyalty is hidden.

```text
A round portrait inside a perfect circle: Ines, a slight woman in her mid-thirties with long dark hair in a low plait and olive skin, a cream blouse under a brown leather waistcoat, a pencil tucked behind her ear, thoughtful dark eyes and a small frown of concentration — a former schoolteacher who keeps meticulous notes. Head and shoulders only, facing three-quarters to the left, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about her side. No hands, no objects held, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-kasper.png`

Used on: Kasper's seat while his loyalty is hidden.

```text
A round portrait inside a perfect circle: Kasper, a tall pale man in his late thirties with slicked-back blond hair and a narrow, clean-shaven face, a dark double-breasted overcoat with the collar up over a grey scarf, cool grey eyes and an unreadable stillness — he says little and remembers everything. Head and shoulders only, facing three-quarters to the right, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about his side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-noor.png`

Used on: Noor's seat while her loyalty is hidden.

```text
A round portrait inside a perfect circle: Noor, a young South Asian woman of about twenty-five with a dark headscarf loosely draped and wire-rimmed glasses, a heavy oatmeal cardigan over a plain shirt, bright, quick eyes and a wry half-smile — the radio operator who catches every slip of the tongue. Head and shoulders only, facing three-quarters to the left, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about her side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-felix.png`

Used on: Felix's seat while his loyalty is hidden.

```text
A round portrait inside a perfect circle: Felix, a charming man in his early thirties with wavy chestnut hair falling over one eye and a dimpled grin, a loosened tie and an open-collared shirt under a rumpled tan trench coat, twinkling eyes — a smooth talker who makes friends in every room. Head and shoulders only, facing three-quarters to the right, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about his side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-lena.png`

Used on: Lena's seat while her loyalty is hidden.

```text
A round portrait inside a perfect circle: Lena, a weathered woman in her sixties with short white hair and deep laugh lines, a man's flat cap and a worn brown wool coat with a knitted scarf, shrewd pale-blue eyes and a dry, patient expression — the cell's oldest hand, who has outlasted two regimes. Head and shoulders only, facing three-quarters to the left, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about her side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-13"></a>

## Batch 13 · Operatives II (9)

**Setup block** — paste first:

```text
Painterly ink-and-gouache noir illustration of a rain-soaked surveillance city at night under an unnamed near-future regime with a retro dieselpunk edge: visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy paper; crisp, readable silhouettes; a world of worn oak, paper maps, manual typewriters, tin mugs, valve radio sets, string on corkboard, wax-sealed envelopes, tarnished brass, wet asphalt and rusted iron; two lights only, warm tungsten lamp amber inside the safehouse against the regime's cold sodium-orange streetlights and monitor-green glow outside; tense, conspiratorial and noir, never gory, never cartoonish, never glossy 3D, and never in the style of any published board game's box art. No text, no lettering, no numbers, no logos, no signature, no watermark. This batch is portraits of the cell's operatives, each painted inside a perfect circle as the face of a round seat token: one person, head and shoulders only, facing three-quarters toward the viewer, set against a dark, plain, softly lit background of night slate (#141820), lit warmly from the upper left by an unseen tungsten lamp with a thin cold rim of sodium-orange streetlight (#e08a2e) from behind. Each face has a distinct age, build, hairstyle, safehouse or street clothing of the same world and expression, and each gives away nothing about which side they are on: no teal, no crimson anywhere on them, guarded, intelligent eyes. No hands, no arms raised, no objects held, no cards, no tokens, no table, nothing that shows a game being played. One coherent set: the same circular crop, the same head size, the same background and light, as if all painted by one portrait painter. The circle fills about 96% of the canvas and everything outside it is fully transparent, no cast shadow, no text, no lettering, no numbers, no watermark.
```

### `operative-rafael.png`

Used on: Rafael's seat while his loyalty is hidden.

```text
A round portrait inside a perfect circle: Rafael, a broad Latino man in his forties with a shaved head, a short salt-and-pepper beard and a gold-capped tooth, a black work jacket over a grey hooded sweatshirt, a warm, booming laugh frozen into a grin — everyone's friend, the loudest voice in the room. Head and shoulders only, facing three-quarters to the right, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about his side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-odile.png`

Used on: Odile's seat while her loyalty is hidden.

```text
A round portrait inside a perfect circle: Odile, an elegant woman in her fifties with auburn hair in a chignon and fine lines at her eyes, a black turtleneck under a camel coat with a silk scarf in muted cream and brown, a cool, ironic raised eyebrow — a former actress who can play any part. Head and shoulders only, facing three-quarters to the left, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about her side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-bram.png`

Used on: Bram's seat while his loyalty is hidden.

```text
A round portrait inside a perfect circle: Bram, a big, bearded man in his thirties with a ginger beard, a knitted watch cap and a heavy oilskin fisherman's jacket, small steady blue eyes and a slow, considering expression — a dockhand who thinks twice and speaks once. Head and shoulders only, facing three-quarters to the right, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about his side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-zara.png`

Used on: Zara's seat while her loyalty is hidden.

```text
A round portrait inside a perfect circle: Zara, a fierce young woman of about twenty with an undercut and a long dark top-knot, a small silver ring in one nostril, a cropped black bomber jacket over a grey hoodie, a defiant jut of the chin — the street kid who paints the walls by night. Head and shoulders only, facing three-quarters to the left, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about her side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-emil.png`

Used on: Emil's seat while his loyalty is hidden.

```text
A round portrait inside a perfect circle: Emil, a slight, bespectacled man in his late forties with thinning sandy hair combed over and round horn-rimmed glasses, a tweed jacket with leather elbow patches over a buttoned cardigan, a mild, anxious, apologetic look — a ministry archivist who knows where every file is kept. Head and shoulders only, facing three-quarters to the right, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about his side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-sasha.png`

Used on: Sasha's seat while their loyalty is hidden.

```text
A round portrait inside a perfect circle: Sasha, an androgynous person in their late twenties with a choppy platinum crop and high cheekbones, a long dark military surplus coat with brass buttons over a black roll-neck, pale, unblinking eyes and a faint enigmatic smile — impossible to read, and they like it that way. Head and shoulders only, facing three-quarters to the left, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about their side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-hugo.png`

Used on: Hugo's seat while his loyalty is hidden.

```text
A round portrait inside a perfect circle: Hugo, a dapper older man in his seventies with a neat white moustache and swept silver hair, a dark homburg hat and a velvet-collared overcoat over a bow tie, bright amused eyes — a retired diplomat who treats every crisis as a fine game of manners. Head and shoulders only, facing three-quarters to the right, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about his side. No hands, no cane, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-mira.png`

Used on: Mira's seat while her loyalty is hidden.

```text
A round portrait inside a perfect circle: Mira, an East Asian woman in her early thirties with a sharp black fringe and a straight shoulder-length cut, a crisp white nurse's collar showing under a dark navy coat, calm, tired eyes and a steady mouth — a night-shift nurse who patches up the cell and never panics. Head and shoulders only, facing three-quarters to the left, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about her side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

### `operative-dario.png`

Used on: Dario's seat while his loyalty is hidden.

```text
A round portrait inside a perfect circle: Dario, a lean, restless man in his mid-twenties with dark wavy hair under a tweed newsboy cap, a few days' stubble, a scuffed brown leather jacket over a white vest, a cocky sidelong glance — a courier and motorbike rider who is always the first to volunteer. Head and shoulders only, facing three-quarters to the right, on a plain night-slate background lit warmly from the upper left with a cold streetlight rim. No teal, no crimson, giving nothing away about his side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

## Wiring (done 2026-12-19; rerun the script after replacing an image)

Once a batch's images are in `packages/web/art-src/the-resistance/<name>.png` (gitignored), run:

```bash
pnpm --filter @boardgames/web card-art --game=the-resistance
```

It writes `assets/art/<name>.webp` per `assets/art/manifest.json` (add each new file's entry there, by kind, as BotC's manifest does). The art is loaded only by this game, through `art.ts` (`artUrl`). Then:

- **`SafehouseTable`:**
  - `table-top` is the table under the seats; `backdrop-city` sits behind the whole board under a dark scrim.
  - `seat-rim` frames every seat; inside it an AI seat draws `operative-<name>`, anyone else `token-back` with their initial.
  - `glow-leader` / `glow-team` replace the CSS rings; `leader-badge` and `team-pin` replace the leader and team badges.
  - The vote flips: `vote-back` face down, turning to `vote-approve` / `vote-reject`.
  - `marker-speaking` on the seat that has the floor; module tokens (`token-watch`, `token-sergeant`, `token-inquisitor`, `token-investigator`) on their seats.
- **`MissionBoard` and `RejectTrack` (the table's centre):** `mission-board` with `round-marker` on the current mission and `result-success` / `result-fail` in finished slots; `reject-track` with `reject-marker`.
- **`MissionReveal`:** `card-back` for the played cards while they shuffle, flipping to `card-success` / `card-fail` and the module cards `card-rogue-success`, `card-reverse`, `card-chief-fail`.
- **`PhaseBanner`:** the `phase-*` medallion beside the title; `scene-*` behind a dark scrim, inside `frame-panel`.
- **`CharacterCard` / `RoleRail` (left rail, on `tex-dossier`):** `role-resistance` / `role-spy` (or `loyalty-back` before the deal) with `seal-*`; the module loyalty cards `loyalty-chief`, `loyalty-not-chief`, `switch-no-change`, `switch-change`; the character's `char-*` card; plot cards as `plot-*` faces and `plot-back`.
- **`Feed` + `FloorButton`:** the feed on `tex-corkboard`; `icon-hear` before the "Hear Vera" label; `marker-speaking` beside the speaker's line.
- **Setup screen tier cards:** `crest-recruit` / `crest-operative` / `crest-mastermind` on the AI-level cards.
- **`GameOver` dossier debrief:** `folder-dossier` as the poster's backing, `end-resistance` / `end-spies` as the header scene, each operative's portrait in `frame-evidence`, `stamp-classified` / `stamp-burned` over the roster, `seal-*` for the winner.

Every spot keeps its CSS fallback until its image exists, so the art can land batch by batch.
