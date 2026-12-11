# Blood on the Clocktower Art

Everything the online game paints that isn't a character icon. That covers:

- the town square and its seat tokens;
- the death shroud and the ghost vote;
- the vote's clock hand and hand tokens;
- the phase medallions on the track and the announcement cards;
- the announcement and game-over scenes;
- the character-type and alignment crests;
- the AI-level crests;
- the Storyteller's note cards and the rail textures;
- a portrait for each of the twenty AI residents.

Together they replace every emoji the screens still draw:

| Emoji | Shown on | Replaced by |
| --- | --- | --- |
| 🌙 ☀️ ☝️ 🌆 | phase track, centre of the square | the phase medallions |
| 🎭 🌅 🩸 ⚖️ 🕊️ 🪦 ✋ | phase banner | medallions, icons and scenes |
| ☠ 👻 ✋ 💬 | seat tokens | the shroud, ghost vote, hand tokens and quill |
| 🔒 | town feed's whispers | `icon-whisper` |
| 📘 | Storyteller's seat | `token-storyteller` |

The **character icons stay** as they are: the 57 red/blue inked tokens in `assets/icons/`. This art is the table they sit on.

**Reminder tokens are not painted.** As in the box, a reminder is the character's own icon on a dark disc with the reminder word under it (Red Herring = the Fortune Teller's icon, Poisoned = the Poisoner's). The board builds them from `assets/icons/` in code, so every reminder of every script is covered and matches its character. Every token here is a frame or a plate the board lays an icon, a name or a count on.

The prompts generate **only pictures**: no names, numbers or rules text. The board sets every word in type.

Every file is a **PNG with a fully transparent background** unless its prompt says *opaque*. Drop the raw PNGs into `packages/web/art-src/blood-on-the-clocktower/<name>.png` (gitignored; this file is the reproducible source). They are converted to `assets/art/*.webp` with `pnpm --filter @boardgames/web card-art --game=blood-on-the-clocktower` per `assets/art/manifest.json`.

---

**Status (2026-12-02):** 67 prompts in 8 batches of at most 10, all generated and wired in. Until a file exists in `assets/art/`, its spot keeps today's emoji or CSS. A batch heading says `— pending` while its images are not yet in `assets/art/`.

**How to use.** Work one batch at a time, in a fresh image-generator conversation:

1. Paste the batch's **setup block** first. It is the base style directive followed by the batch's own direction, so everything in the batch shares one look.
2. Then paste each item prompt of that batch in turn and save the result under the file name above it, in `packages/web/art-src/blood-on-the-clocktower/`.

If your generator does not remember the conversation, put the setup block in front of every item prompt instead. Every item prompt repeats its own crop, background and aspect ratio, so it also works alone.

## Why the set is built this way

- **Parts, not a painted board.** The square is laid out by code: 5–21 seats on a circle, sized to the screen, a phone in portrait included. A painted whole table would put seats where the generator happens to draw them. So the plaza is one round painting with nothing on its ring, and each token, rim, shroud and marker is its own image that the board places exactly.
- **Blank faces.** Every token face, card, banner and frame is left empty. Names, counts, YES/NO and character icons are set by the board, so they stay sharp, translatable and correct.
- **Two lights, one village.** Everything belongs to one small gas-lamp village on a moor, and two lights carry the whole game:
  - by day, warm overcast candle-and-lamp amber;
  - by night, cold violet moonlight with amber lamp glow in the windows.

  The day and night versions of the square crossfade, so they share one composition.
- **Good is blue, evil is red, the Storyteller is brass.** This matches the character icons' blue Townsfolk/Outsiders and red Minions/Demons. Nothing else in the set uses saturated blue or red, so those two colours keep their meaning.
- **Quiet under type.** The plaza's centre, the scenes and the note cards carry text on top. They are dark or even, low in contrast, with their focal points pushed to the edges.
- **Never gory.** Death is a shroud, a snuffed candle, a black ribbon or a crow, never blood on a body. The game is a bluffing game in a spooky town, not a horror game.
- **People only as portraits.** The only figures in the set are the residents' head-and-shoulder portraits (batches 07–08), in-world characters on their tokens. Every other prompt shows only the town and its objects.

## Base style directive

Every setup block starts with this, verbatim. The portrait batches change only its last sentences (people allowed as head-and-shoulders portraits):

> Painterly gothic folk-tale illustration of a small Victorian-era village on a misty moor: gouache and ink with visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy watercolour paper; crisp, readable silhouettes; a world of wet cobblestone, wrought iron, weathered oak, tarnished brass, tallow candles, red sealing wax, cream parchment and black velvet; two lights only, warm candle-and-lamp amber against cold violet moonlight; eerie, conspiratorial and storybook-dark, never gory, never cartoonish, never glossy 3D. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no signature, no watermark.

**Palette words** (they become the board's `--botc-*` tokens):

| Role | Colour |
| --- | --- |
| Night sky, night square | deep violet #2a1840, near-black violet #120a1d |
| Moonlight | pale moon blue #9db4d8 |
| Lamp and candle glow | amber #e8a33a, ember #c26a1f |
| Day stone, cobbles | weathered limestone #c9b48a, wet slate #4a4640 |
| Good (Townsfolk, Outsiders) | icon blue #2f6fb5, light #7fb2e5 |
| Evil (Minions, Demons) | crimson #a3201c, dark blood-red #5e0f0d |
| Travellers | dusty plum #7a4f8a |
| Brass (the Storyteller, frames) | brass #b8893f, tarnish #6e5226 |
| Parchment | cream #e9dcc0, ink #231b16 |
| Wax seals | sealing red #8e1f1c |
| Grave, the dead | cold slate #3a3f45, shroud black #141218 |
| Theme accent (gold) | #c89b5e |

---

## Files

| File | Aspect ratio | Used on |
| --- | --- | --- |
| `square-day.png`, `square-night.png` | 1:1, round | the town square's plaza (`TownSquare`), crossfaded at nightfall and dawn |
| `token-rim.png` | 1:1, ring | the frame of every seat token; the character icon or portrait sits inside |
| `token-back.png` | 1:1 | a seat whose character this screen may not show and who has no portrait |
| `token-storyteller.png` | 1:1 | the Storyteller's seat (now 📘) |
| `shroud.png` | 1:1 | laid over a dead player's token (now ☠ + greyscale) |
| `glow-awake.png`, `glow-nominee.png` | 1:1, ring | an awake seat; the nominee on the block (now CSS rings) |
| `clock-hand.png` | 1:6 tall | the vote's clock hand, rotated by the board (now an SVG line) |
| `pointer-nomination.png` | 6:1 wide | the line from nominator to nominee (now an SVG arrow), stretched on its middle |
| `ghost-vote.png` | 1:1 | the dead player's one ghost vote (now 👻) |
| `vote-hand.png`, `vote-hand-locked.png` | 1:1 | a raised hand in the vote; one the clock has passed (now ✋) |
| `marker-quill.png` | 1:1 | a bot with the floor, writing its line (now 💬) |
| `icon-whisper.png`, `icon-hear.png` | 1:1 | whispers in the town feed (now 🔒); the "Hear Ada" button |
| `icon-scales.png`, `icon-spared.png`, `icon-executed.png` | 1:1 | the vote result ⚖️ / 🕊️ and the execution 🪦 |
| `phase-night.png`, `phase-day.png`, `phase-nominations.png`, `phase-dusk.png` | 1:1 | the phase track's four steps and the centre of the square |
| `phase-reveal.png`, `end-good.png`, `end-evil.png` | 1:1 | the deal 🎭; good wins 🌅; evil wins 🩸 |
| `scene-night.png`, `scene-day.png`, `scene-vote.png`, `scene-grave.png`, `scene-good.png`, `scene-evil.png` | 3:1 opaque | behind the announcement card (`PhaseBanner`) and the game-over header |
| `crest-townsfolk.png`, `crest-outsider.png`, `crest-minion.png`, `crest-demon.png`, `crest-traveller.png` | 1:1 | the role split (`RoleSplit`), the script list, the bag |
| `seal-good.png`, `seal-evil.png` | 1:1 | your alignment, the evil team's reveal, the winner |
| `crest-novice.png`, `crest-regular.png`, `crest-veteran.png` | 1:1 | the AI-level cards on the setup screen |
| `card-note.png`, `card-note-evil.png` | 3:4 opaque | behind what the Storyteller shows you (`InfoCard`); the evil team's letter |
| `frame-banner.png` | 3:1, frame | the wrought-iron frame around the announcement card |
| `tex-parchment.png`, `tex-leather.png` | 1:1 opaque, seamless | the player's rail; the Storyteller's Grimoire rail |
| `resident-ada.png` … `resident-tess.png` (20) | 1:1, round | an AI resident's seat token while their character is hidden |

## Batches

| # | Batch | Prompts |
| --- | --- | --- |
| 01 | [The square and its tokens](#batch-01) | 10 |
| 02 | [Votes and markers](#batch-02) | 9 |
| 03 | [Phase medallions](#batch-03) | 7 |
| 04 | [Announcement scenes](#batch-04) | 6 |
| 05 | [Crests and seals](#batch-05) | 10 |
| 06 | [The Grimoire's notes and leather](#batch-06) | 5 |
| 07 | [Residents I](#batch-07) | 10 |
| 08 | [Residents II](#batch-08) | 10 |
| | **Total** | **67** |

---

<a id="batch-01"></a>

## Batch 01 · The square and its tokens (10)

**Setup block** — paste first:

```text
Painterly gothic folk-tale illustration of a small Victorian-era village on a misty moor: gouache and ink with visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy watercolour paper; crisp, readable silhouettes; a world of wet cobblestone, wrought iron, weathered oak, tarnished brass, tallow candles, red sealing wax, cream parchment and black velvet; two lights only, warm candle-and-lamp amber against cold violet moonlight; eerie, conspiratorial and storybook-dark, never gory, never cartoonish, never glossy 3D. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no signature, no watermark. This batch is the town square the game is played on and the round tokens that stand for each seat. The game lays out 5 to 21 seats on a circle by code, so the plaza is painted with nothing standing on it, and each token part is drawn alone, seen exactly from above, perfectly circular and centred. One coherent set: the same top-down view, the same light, the same crisp outline. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark.
```

**`square-day.png`** — 1:1, transparent outside the circle

```text
A round cobbled village plaza seen exactly from above, as a perfect circle that fills about 96% of a square canvas, everything outside the circle fully transparent. Weathered limestone cobbles (#c9b48a) laid in concentric rings around a centre, damp from a recent rain, with darker wet slate (#4a4640) in the joints and a few puddles reflecting an overcast sky. A ring of slightly larger, flatter paving stones runs around the plaza at about four fifths of its radius, completely bare, because the game sets its seat tokens there. The centre is a wide, worn, plain circular flagstone, even and low in contrast, where the game writes text; a faint inlaid brass compass rose is just visible in it, very subtle. At the outer edge, a thin border of moss, fallen leaves and the iron grates of drains. Soft, even, warm overcast daylight. Nothing stands on the plaza: no tokens, no objects, no figures. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. Fully transparent background outside the circle, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`square-night.png`** — 1:1, transparent outside the circle

```text
The same round cobbled village plaza seen exactly from above, with exactly the same composition as by day: a perfect circle filling about 96% of a square canvas, cobbles laid in concentric rings, a bare ring of flatter paving stones at about four fifths of the radius where the game sets its seat tokens, and a wide plain circular flagstone in the centre with a very faint inlaid brass compass rose. Now it is night: the cobbles are deep violet (#2a1840) fading to near-black violet (#120a1d) toward the edge, cold pale moonlight (#9db4d8) glints on the wet stones and puddles, and a thin mist drifts low across the plaza. Warm amber lamp glow (#e8a33a) spills onto the outer edge from four unseen gas lamps, at the four corners of the canvas just outside the circle. The centre stays dark, even and low in contrast, because the game writes text there. Nothing stands on the plaza: no tokens, no objects, no figures. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. Fully transparent background outside the circle, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`token-rim.png`** — 1:1, a ring, transparent centre

```text
The rim of a round seat token seen exactly from above: a perfectly circular ring of dark weathered oak with an inner bevel of tarnished brass (#b8893f), the oak showing fine grain and a few nicks, the brass catching a soft warm highlight at the upper left. The ring is about one eighth of the token's width thick. The whole inside of the ring is fully transparent, because the game puts the character icon or portrait there. The ring centred and filling about 96% of the canvas. No markings, no numbers, no engraving on the ring. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`token-back.png`** — 1:1, transparent

```text
The back of a round character token, seen exactly from above: a perfectly circular disc of thick cream parchment (#e9dcc0) stained darker at the edges, printed in faded dark ink (#231b16) with a simple, symmetrical engraving of a gothic clock-tower clock face whose hands are missing, framed by a thin ring of tiny engraved stars. The design is muted and low in contrast, because the game may write a resident's initial over its centre. The disc centred and filling about 86% of the canvas, so it sits inside the token rim. No numbers on the clock face. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`token-storyteller.png`** — 1:1, transparent

```text
The Storyteller's token, seen exactly from above: a perfectly circular disc of deep black velvet on which lies a small, closed, leather-bound book of secrets: oxblood leather, tarnished brass corners and a brass clasp shaped like a clock face with no numbers, a ribbon bookmark trailing out, a short tallow candle stub beside it with a warm amber flame (#e8a33a) lighting the book from the upper left. The disc centred and filling about 86% of the canvas, so it sits inside the token rim. No people, players, hands, or seated figures. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`shroud.png`** — 1:1, transparent

```text
A death shroud for a round token, seen exactly from above: a perfectly circular drape of thin, semi-sheer black crepe cloth (#141218) gathered at the centre with a small knot of black ribbon, the cloth folding in soft radial creases toward a slightly frayed edge, about two thirds opaque so whatever lies beneath shows faintly through it. A single sprig of dry grey rosemary rests across the knot. Cold slate (#3a3f45) highlights on the folds, no bright colour. The shroud centred and filling about 86% of the canvas. Never gory: no blood, no skull, no bones. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`glow-awake.png`** — 1:1, a ring, transparent centre

```text
A soft ring of warm candlelight seen exactly from above: a perfectly circular halo of glowing amber light (#e8a33a fading to transparent ember #c26a1f), brightest just outside a token's edge and fading smoothly outward, with a few tiny floating sparks and a faint wisp of candle smoke at the top. The inner circle, about 70% of the canvas wide, is fully transparent, because a token sits there. The glow centred and filling the canvas. No hard edges, no objects. Isolated on a fully transparent background, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`glow-nominee.png`** — 1:1, a ring, transparent centre

```text
A ring of accusation around a token seen exactly from above: a perfectly circular band of coarse crimson rope (#a3201c) knotted once at the bottom, with a cold red glow (#5e0f0d fading to transparent) around it, as if a lantern with red glass shone on the accused. The inner circle, about 70% of the canvas wide, is fully transparent, because a token sits there. The ring centred and filling about 92% of the canvas. No noose, nothing hanging, never gory. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`clock-hand.png`** — 1:6 tall, transparent

```text
A single ornate clock hand from a gothic clock tower, seen perfectly flat and straight on, pointing straight up: wrought black iron with a pierced, spade-shaped tip of tracery, a slender shaft with one small scroll midway, and a round pivot boss of tarnished brass (#b8893f) at the very bottom, the iron catching a thin warm highlight down its left edge. The pivot boss sits exactly at the bottom centre of the canvas, because the game turns the hand around it. The hand centred and filling about 96% of the height. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Tall narrow composition, 1:6 aspect ratio.
```

**`pointer-nomination.png`** — 6:1 wide, transparent

```text
A long accusing pointer seen perfectly flat, pointing to the right: a length of wrought black iron rod with a cold blue-grey sheen, a plain straight middle section that can be stretched without showing, a small decorative iron collar near the left end, and on the right a sharp arrowhead of forged iron with a pierced tracery pattern, a thin warm highlight along its upper edge. The rod's thickness is about one eighth of the canvas height and it runs from about 2% to 98% of the width, vertically centred. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Wide composition, 6:1 aspect ratio.
```

---

<a id="batch-02"></a>

## Batch 02 · Votes and markers (9)

**Setup block** — paste first:

```text
Painterly gothic folk-tale illustration of a small Victorian-era village on a misty moor: gouache and ink with visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy watercolour paper; crisp, readable silhouettes; a world of wet cobblestone, wrought iron, weathered oak, tarnished brass, tallow candles, red sealing wax, cream parchment and black velvet; two lights only, warm candle-and-lamp amber against cold violet moonlight; eerie, conspiratorial and storybook-dark, never gory, never cartoonish, never glossy 3D. No people, players or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no signature, no watermark. This batch is the small markers the game pins to a seat token or a line of the town's chat: the vote, the ghost vote, a resident about to speak, a whisper, a verdict. Each is a single small object or game piece shown as a bold, simple emblem that still reads at a tiny size, seen straight on with a slight three-quarter tilt, lit from the upper left. One coherent set: the same view, the same light, the same thick dark outline around each silhouette. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark.
```

**`vote-hand.png`** — 1:1, transparent

```text
A carved wooden game piece in the outline of a raised open palm, plainly a flat token cut from pale oak about a finger thick, not a real hand: five rounded fingers spread upward, the wood grain running vertically, edges softly worn, a small brass rivet in the palm, lit warm amber (#e8a33a) from the upper left with a thick dark outline. It reads at a glance as "a raised hand, a vote". The token centred and filling about 86% of the canvas. No people, no real hands, no arm, no wrist. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`vote-hand-locked.png`** — 1:1, transparent

```text
The same carved wooden raised-palm token of pale oak, plainly a flat game piece and not a real hand, now sealed: a round blob of red sealing wax (#8e1f1c) pressed onto the palm with a blank circular seal impression, a short loop of black ribbon caught under the wax, lit warm amber from the upper left with a thick dark outline. It reads at a glance as "a vote that is final". The token centred and filling about 86% of the canvas. No people, no real hands, no arm, no wrist. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`ghost-vote.png`** — 1:1, transparent

```text
A small round ghostly token: a disc of pale, frosted moonstone glowing faintly from within with cold moonlight (#9db4d8), a wisp of pale mist curling up from it like a candle that has just been blown out, its rim of tarnished pewter. Calm and a little sad, never frightening. The token centred and filling about 82% of the canvas, slightly tilted toward the viewer. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`marker-quill.png`** — 1:1, transparent

```text
A dark grey goose-feather quill dipped in a small squat inkwell of black glass with a tarnished brass collar, a single glistening drop of black ink about to fall from the nib, a few freshly written curls of ink on a scrap of cream parchment (#e9dcc0) under the inkwell, lit warm amber from the upper left with a thick dark outline. It reads at a glance as "someone is writing a line". The group centred and filling about 86% of the canvas. No people, no hands. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`icon-whisper.png`** — 1:1, transparent

```text
A small folded letter of cream parchment (#e9dcc0) closed with a round blob of red sealing wax (#8e1f1c) bearing a blank seal impression, a thin black ribbon wrapped once around it, its edges slightly crumpled from being passed in secret, lit warm amber from the upper left with a thick dark outline. It reads at a glance as "a private message". The letter centred and filling about 86% of the canvas, at a slight angle. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`icon-hear.png`** — 1:1, transparent

```text
A town crier's brass hand bell with a turned dark-oak handle, swung slightly to one side as if just rung, its brass (#b8893f) catching a bright warm highlight at the upper left, three short curved strokes of sound radiating from its mouth drawn as simple ink lines. It reads at a glance as "hear the next speaker". The bell centred and filling about 86% of the canvas. No people, no hands. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`icon-scales.png`** — 1:1, transparent

```text
A pair of old brass balance scales standing upright, its two shallow pans hanging from fine chains, the beam tilted slightly to the left where a few small wooden raised-palm tokens lie in the pan, the right pan empty, the brass (#b8893f) tarnished at the joints and lit warm amber from the upper left with a thick dark outline. It reads at a glance as "the votes are weighed". The scales centred and filling about 86% of the canvas. No people, no real hands. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`icon-spared.png`** — 1:1, transparent

```text
A single white dove in flight, wings raised, a sprig of green olive in its beak, flying up and to the right out of a loop of loosened rope that falls away beneath it, the dove's feathers catching warm morning light from the upper left, a thick dark outline. It reads at a glance as "spared". The dove centred and filling about 86% of the canvas. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`icon-executed.png`** — 1:1, transparent

```text
A weathered wooden gallows silhouette standing empty on a small mound of grass, its beam bare, nothing hanging from it, a single black crow perched on the end of the beam, a fresh mound of earth with a small plain wooden grave marker in front of it, lit by cold moonlight (#9db4d8) from the upper left with a thick dark outline. Solemn, never gory: no rope, no body. It reads at a glance as "executed today". The group centred and filling about 86% of the canvas. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-03"></a>

## Batch 03 · Phase medallions (7)

**Setup block** — paste first:

```text
Painterly gothic folk-tale illustration of a small Victorian-era village on a misty moor: gouache and ink with visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy watercolour paper; crisp, readable silhouettes; a world of wet cobblestone, wrought iron, weathered oak, tarnished brass, tallow candles, red sealing wax, cream parchment and black velvet; two lights only, warm candle-and-lamp amber against cold violet moonlight; eerie, conspiratorial and storybook-dark, never gory, never cartoonish, never glossy 3D. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no signature, no watermark. This batch is the set of round medallions that name each part of the game: night, day, nominations, dusk, the deal, and the two endings. Each is a small round painted vignette set into a thin ring of tarnished brass (#b8893f), seen straight on, like a pocket-watch face or a stained-glass roundel; the vignette must still read at a small size, with one clear subject and a strong silhouette. One coherent set: the same round brass ring, the same thickness, the same composition with the village's skyline low in the frame. Isolated on a fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark.
```

**`phase-night.png`** — 1:1, transparent

```text
A round medallion in a thin ring of tarnished brass: inside, a deep violet night sky (#2a1840) with a large pale crescent moon (#9db4d8) high on the left, a scattering of small stars, and at the bottom the dark silhouette of the village's rooftops and a slender clock tower, two or three windows glowing warm amber (#e8a33a), wisps of mist between the houses. Quiet and watchful. The medallion centred and filling about 94% of the canvas. No people. Fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`phase-day.png`** — 1:1, transparent

```text
A round medallion in a thin ring of tarnished brass: inside, a pale overcast morning sky warming to soft gold, a low sun breaking through the clouds on the right with gentle rays, and at the bottom the same village rooftops and slender clock tower now in daylight, limestone walls (#c9b48a), a weathervane on the tower, a few birds in the sky. Calm but uneasy. The medallion centred and filling about 94% of the canvas. No people. Fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`phase-nominations.png`** — 1:1, transparent

```text
A round medallion in a thin ring of tarnished brass: inside, the village's wooden notice board standing on the cobbled square in daylight, a single cream parchment notice (#e9dcc0) nailed to it with a blank red wax seal (#8e1f1c) at its foot and a dark quill pinned beside it, the notice itself blank, the clock tower rising soft in the background. It reads as "a name is put forward". The medallion centred and filling about 94% of the canvas. No people, no hands. Fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`phase-dusk.png`** — 1:1, transparent

```text
A round medallion in a thin ring of tarnished brass: inside, a dusk sky banded from ember orange (#c26a1f) low on the horizon up to violet (#2a1840) at the top, the sun just gone behind the village's rooftops and slender clock tower, now dark silhouettes, the first lamp being lit in a window with a warm amber glow (#e8a33a), a few crows flying home. Melancholy, the day ending. The medallion centred and filling about 94% of the canvas. No people. Fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`phase-reveal.png`** — 1:1, transparent

```text
A round medallion in a thin ring of tarnished brass: inside, a fold of black velvet on which lies a blank theatrical half-mask of cream porcelain (#e9dcc0) with empty eyes, and fanned beside it three round face-down tokens of cream parchment with tiny engraved clock faces, lit by one warm candle from the upper left. It reads as "everyone learns who they are, in secret". The medallion centred and filling about 94% of the canvas. No people, no faces other than the empty mask, no hands. Fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`end-good.png`** — 1:1, transparent

```text
A round medallion in a thin ring of tarnished brass: inside, a clear dawn breaking over the village, the sky warming from soft rose to gold, the sun rising behind the slender clock tower, its bell swinging as if ringing out, white doves rising from the rooftops, a few blue banners (#2f6fb5) hanging from the windows. Relief and triumph. The medallion centred and filling about 94% of the canvas. No people. Fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`end-evil.png`** — 1:1, transparent

```text
A round medallion in a thin ring of tarnished brass: inside, a huge blood-red moon (#a3201c) hanging low over the dark village, the slender clock tower a black silhouette against it with its clock face cracked, every window dark, ravens wheeling, red mist (#5e0f0d) rolling through the streets. Dread, the town has fallen. Never gory: no blood, no bodies. The medallion centred and filling about 94% of the canvas. No people. Fully transparent background outside the ring, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-04"></a>

## Batch 04 · Announcement scenes (6)

**Setup block** — paste first:

```text
Painterly gothic folk-tale illustration of a small Victorian-era village on a misty moor: gouache and ink with visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy watercolour paper; crisp, readable silhouettes; a world of wet cobblestone, wrought iron, weathered oak, tarnished brass, tallow candles, red sealing wax, cream parchment and black velvet; two lights only, warm candle-and-lamp amber against cold violet moonlight; eerie, conspiratorial and storybook-dark, never gory, never cartoonish, never glossy 3D. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no signature, no watermark. This batch is six wide, opaque establishing views of the village, used as the backdrop of the card that announces each part of the game and as the game-over header. The game sets a big title and a line of text across the middle of each one, so every scene keeps its middle third quiet, dark and even, low in contrast, with the interest at the left and right ends and along the skyline. One coherent set: the same village, the same streets and the same slender clock tower seen from the same low viewpoint across the cobbled square, only the light and the details changing. Full-bleed and opaque to every edge.
```

**`scene-night.png`** — 3:1 opaque

```text
A wide, low view across the empty cobbled village square at night toward the row of crooked timber houses and the slender clock tower at the far right, a pale crescent moon (#9db4d8) high on the left, deep violet sky (#2a1840), mist lying low over the wet cobbles, a few windows glowing warm amber (#e8a33a), every door shut. The middle third of the picture is dark, quiet sky and mist, even and low in contrast, for a title. No people, no figures in the windows. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no watermark. Wide composition, 3:1 aspect ratio.
```

**`scene-day.png`** — 3:1 opaque

```text
The same wide, low view across the cobbled village square by day, the crooked timber houses and slender clock tower at the far right now in soft, overcast morning light, limestone (#c9b48a) and wet slate (#4a4640), shutters open, a market cart standing unattended at the left, laundry on a line between two upper windows, pigeons on the cobbles. Uneasy calm. The middle third of the picture is a soft, even, pale sky, low in contrast, for a title. No people, no figures in the windows. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no watermark. Wide composition, 3:1 aspect ratio.
```

**`scene-vote.png`** — 3:1 opaque

```text
The same wide, low view across the cobbled village square in late afternoon, the light turning amber, the slender clock tower at the far right with its clock face lit from within, a raised wooden platform with a lectern at the left draped in dark cloth, rows of empty wooden benches facing it, a single brass hand bell on the lectern. Tension, a decision about to be made. The middle third of the picture is a quiet, even, amber-grey sky, low in contrast, for a title. No people, no figures. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no watermark. Wide composition, 3:1 aspect ratio.
```

**`scene-grave.png`** — 3:1 opaque

```text
The same wide view, turned toward the small churchyard at the edge of the square at dusk, a low stone wall, leaning headstones and a fresh mound of earth with a plain wooden marker at the left, a black iron gate, a single crow on the gate, the slender clock tower at the far right a dark silhouette against a cold slate sky (#3a3f45), a thin mist. Solemn, never gory. The middle third of the picture is quiet, even grey sky and mist, low in contrast, for a title. No people, no figures. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no watermark. Wide composition, 3:1 aspect ratio.
```

**`scene-good.png`** — 3:1 opaque

```text
The same wide, low view across the cobbled village square at a clear sunrise, rose-gold light flooding the crooked timber houses, blue banners and bunting (#2f6fb5) strung between the windows, every shutter thrown open, the slender clock tower at the far right ringing its bell, white doves rising over the rooftops, the last mist burning off the cobbles. Relief and celebration. The middle third of the picture is a soft, even, glowing sky, low in contrast, for a title. No people, no figures in the windows. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no watermark. Wide composition, 3:1 aspect ratio.
```

**`scene-evil.png`** — 3:1 opaque

```text
The same wide, low view across the cobbled village square under a huge blood-red moon (#a3201c), red mist (#5e0f0d) pouring through the streets, every window dark, doors hanging open, a toppled market cart at the left, the slender clock tower at the far right with its clock face cracked and its hands fallen still, ravens wheeling overhead. Dread, the town has fallen; never gory, no blood, no bodies. The middle third of the picture is dark red sky and mist, even and low in contrast, for a title. No people, no figures. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no watermark. Wide composition, 3:1 aspect ratio.
```

---

<a id="batch-05"></a>

## Batch 05 · Crests and seals (10)

**Setup block** — paste first:

```text
Painterly gothic folk-tale illustration of a small Victorian-era village on a misty moor: gouache and ink with visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy watercolour paper; crisp, readable silhouettes; a world of wet cobblestone, wrought iron, weathered oak, tarnished brass, tallow candles, red sealing wax, cream parchment and black velvet; two lights only, warm candle-and-lamp amber against cold violet moonlight; eerie, conspiratorial and storybook-dark, never gory, never cartoonish, never glossy 3D. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no signature, no watermark. This batch is a set of small heraldic crests: the five kinds of character, the two sides, and the three skill levels of the AI residents. Each is a single bold emblem on a small shield or roundel, seen straight on, flat and symmetrical, with a thick dark outline, so it reads at a tiny size beside a number. The colour of each crest carries its meaning: good is icon blue (#2f6fb5), evil is crimson (#a3201c), Travellers dusty plum (#7a4f8a), the AI levels tarnished brass (#b8893f) — and that colour dominates the crest, not just an accent. One coherent set: the same shield and roundel shapes, the same outline weight, the same light from the upper left. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark.
```

**`crest-townsfolk.png`** — 1:1, transparent

```text
A small heater shield painted in icon blue (#2f6fb5) with a lighter blue border (#7fb2e5), bearing a single emblem in cream: the gabled front of a little timber house with a lit window and a smoking chimney. It reads as "the ordinary townsfolk". Flat, symmetrical, thick dark outline. The shield centred and filling about 86% of the canvas. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`crest-outsider.png`** — 1:1, transparent

```text
A small heater shield painted in a paler, greyer blue (#7fb2e5 muted toward slate) with an icon-blue border (#2f6fb5), bearing a single emblem in cream: a lone crooked lantern on a post standing apart, with a short broken stretch of fence beside it. It reads as "good, but an outsider who doesn't fit in". Flat, symmetrical, thick dark outline. The shield centred and filling about 86% of the canvas. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`crest-minion.png`** — 1:1, transparent

```text
A small heater shield painted in crimson (#a3201c) with a dark blood-red border (#5e0f0d), bearing a single emblem in cream: a sly black-hooded cloak shape with nothing inside the hood, a thin dagger held across it on its own. It reads as "the Demon's evil helpers". Flat, symmetrical, thick dark outline; sinister, never gory. The shield centred and filling about 86% of the canvas. No people, no faces, no hands. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`crest-demon.png`** — 1:1, transparent

```text
A small heater shield painted in dark blood-red (#5e0f0d) with a bright crimson border (#a3201c), bearing a single emblem in cream: a pair of curled ram-like horns above a burning ember-orange eye (#c26a1f) set in a crescent moon. It reads as "the Demon, the one evil at the heart of the town". Flat, symmetrical, thick dark outline; menacing, never gory. The shield centred and filling about 86% of the canvas. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`crest-traveller.png`** — 1:1, transparent

```text
A small heater shield painted in dusty plum (#7a4f8a), divided down the middle with the left half edged in icon blue (#2f6fb5) and the right half edged in crimson (#a3201c), bearing a single emblem in cream across both halves: a wanderer's walking staff crossed with a road lantern above a winding road. It reads as "a traveller passing through, who could be either side". Flat, symmetrical, thick dark outline. The shield centred and filling about 86% of the canvas. No people. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`seal-good.png`** — 1:1, transparent

```text
A round wax seal pressed in deep icon-blue wax (#2f6fb5) with a lighter blue sheen (#7fb2e5), its edge irregular where the wax spread, the impression showing a radiant rising sun over a little gabled roofline, slightly embossed and catching a warm highlight at the upper left. It reads as "the good side". The seal centred and filling about 86% of the canvas, seen straight on. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`seal-evil.png`** — 1:1, transparent

```text
A round wax seal pressed in crimson sealing wax (#a3201c) darkening to blood-red (#5e0f0d) at the edge, its edge irregular where the wax spread, the impression showing a pair of curled horns around a crescent moon, slightly embossed and catching a warm highlight at the upper left. It reads as "the evil side". The seal centred and filling about 86% of the canvas, seen straight on. Never gory. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`crest-novice.png`** — 1:1, transparent

```text
A small round roundel of tarnished brass (#b8893f) with a simple plain rim, bearing a single emblem in dark ink: one short tallow candle in a plain holder with a small, steady flame. It reads as "the first, simplest skill level". Flat, symmetrical, thick dark outline, the plainest of the three roundels. The roundel centred and filling about 86% of the canvas. No people. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`crest-regular.png`** — 1:1, transparent

```text
A small round roundel of tarnished brass (#b8893f) with a rim of small engraved beads, bearing a single emblem in dark ink: a night watchman's lantern with an iron frame and a bright flame, hanging from a short hook. It reads as "the middle skill level, a steady hand". Flat, symmetrical, thick dark outline, a little richer than the first roundel. The roundel centred and filling about 86% of the canvas. No people. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`crest-veteran.png`** — 1:1, transparent

```text
A small round roundel of tarnished brass (#b8893f) with an ornate rim of engraved laurel and tiny stars, bearing a single emblem in dark ink: a raven perched on top of a clock face with no numbers, one eye catching a glint of light. It reads as "the highest skill level, sharp and watchful". Flat, symmetrical, thick dark outline, the richest of the three roundels. The roundel centred and filling about 86% of the canvas. No people. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-06"></a>

## Batch 06 · The Grimoire's notes and leather (5)

**Setup block** — paste first:

```text
Painterly gothic folk-tale illustration of a small Victorian-era village on a misty moor: gouache and ink with visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy watercolour paper; crisp, readable silhouettes; a world of wet cobblestone, wrought iron, weathered oak, tarnished brass, tallow candles, red sealing wax, cream parchment and black velvet; two lights only, warm candle-and-lamp amber against cold violet moonlight; eerie, conspiratorial and storybook-dark, never gory, never cartoonish, never glossy 3D. No people, players, hands, or seated figures anywhere in the scene — only the game, its components, and the setting. No text, no lettering, no numbers, no signature, no watermark. This batch is the Storyteller's book of secrets: the note cards the Storyteller passes to a player, the wrought-iron frame of the announcement card, and the leather and parchment the book is made of. Each is a plain surface or frame that the game writes on, so every one stays even and low in contrast where text sits. One coherent set: the same parchment, the same iron, the same light from the upper left. Isolated on a fully transparent background unless the prompt says opaque, no cast shadow, no text, no lettering, no numbers, no watermark.
```

**`card-note.png`** — 3:4 opaque

```text
A single card-sized sheet of thick cream parchment (#e9dcc0), seen exactly straight on and filling the whole frame edge to edge, its paper texture soft and even, slightly darker and foxed toward the edges, a thin hand-ruled double border in faded brown ink inset from the edge, a small blank red wax seal (#8e1f1c) at the bottom centre and a faint watermark of a clock face with no numbers in the middle, very subtle. The whole middle of the sheet is plain and low in contrast, because the game writes the Storyteller's message, a number or a character on it. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no watermark text. Portrait composition, 3:4 aspect ratio.
```

**`card-note-evil.png`** — 3:4 opaque

```text
The same card-sized sheet of parchment seen exactly straight on and filling the whole frame edge to edge, but darker and stained: aged parchment toned toward deep red-brown, a hand-ruled double border in crimson ink (#a3201c), scorch marks curling in from two corners, a large blank seal of black-red wax (#5e0f0d) at the bottom centre, and a faint watermark of curled horns around a crescent moon in the middle, very subtle. The whole middle of the sheet is plain and low in contrast, because the game writes the names of the evil team on it. Sinister, never gory. Full-bleed and opaque to every edge, no text, no lettering, no numbers, no watermark text. Portrait composition, 3:4 aspect ratio.
```

**`frame-banner.png`** — 3:1, a frame, transparent centre

```text
A wide ornamental frame of black wrought iron seen perfectly straight on: a thin rectangular border of twisted iron rods with tracery scrolls at the four corners and a small round boss at the middle of the top and bottom edges, the iron catching a thin warm highlight along its upper edges. The whole inside of the frame is fully transparent, because the game shows a scene and a title there. The frame filling about 98% of the canvas, its border about one twentieth of the height thick. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Wide composition, 3:1 aspect ratio.
```

**`tex-parchment.png`** — 1:1 opaque, seamless

```text
A seamless, tileable texture of old cream parchment (#e9dcc0) seen flat and straight on: soft, even paper fibres, very faint foxing and a few pale water stains, gentle tonal variation, no edges, no border, no focal point and nothing that would repeat visibly when tiled, low in contrast because text sits on top of it. Darkened overall to a dim, muted tone for use behind light text on a dark screen. Full-bleed and opaque, seamless on all four edges, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`tex-leather.png`** — 1:1 opaque, seamless

```text
A seamless, tileable texture of the oxblood leather cover of an old book, seen flat and straight on: deep red-brown leather (#3d1512 into #5e0f0d), fine pebbled grain, a few soft scuffs and worn paler patches, very subtle blind-tooled lines, no edges, no border, no focal point and nothing that would repeat visibly when tiled, dark and low in contrast because light text sits on top of it. Full-bleed and opaque, seamless on all four edges, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-07"></a>

## Batch 07 · Residents I (10)

The twenty AI residents keep their names game after game (`BOT_NAMES` in `core/.../online/bots.ts`), so each gets a face. A resident's token shows the portrait while their character is hidden, and the character icon once it's shown. These are characters of the town, painted as portraits. They are not players at a table: head and shoulders only, no hands, nothing that shows a game being played.

**Setup block** — paste first:

```text
Painterly gothic folk-tale illustration of a small Victorian-era village on a misty moor: gouache and ink with visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy watercolour paper; crisp, readable silhouettes; a world of wet cobblestone, wrought iron, weathered oak, tarnished brass, tallow candles, red sealing wax, cream parchment and black velvet; two lights only, warm candle-and-lamp amber against cold violet moonlight; eerie, conspiratorial and storybook-dark, never gory, never cartoonish, never glossy 3D. No text, no lettering, no numbers, no signature, no watermark. This batch is portraits of the village's residents, each painted inside a perfect circle as the face of a round token: one person, head and shoulders only, facing three-quarters toward the viewer, set against a dark, plain, softly lit background of deep violet (#2a1840), lit warmly from the upper left by an unseen candle. Each face has a distinct age, build, hairstyle, period clothing and expression, and each gives away nothing about whether they are good or evil: guarded, a little secretive, intelligent eyes. No hands, no arms raised, no objects held, no cards, no tokens, no table, nothing that shows a game being played. One coherent set: the same circular crop, the same head size, the same background and light, as if all painted by one portrait painter. The circle fills about 96% of the canvas and everything outside it is fully transparent, no cast shadow, no text, no lettering, no numbers, no watermark.
```

**`resident-ada.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Ada, a sharp-eyed woman in her late twenties with dark auburn hair pinned up under a small black hat, a high-collared bottle-green dress with a cameo brooch, a faint knowing half-smile, head and shoulders only, facing three-quarters to the left, on a plain deep violet background lit warmly from the upper left. Guarded and clever, giving nothing away about her side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-basil.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Basil, a stout, balding man in his fifties with grey mutton-chop whiskers and round wire spectacles, a brown tweed waistcoat over a collarless shirt, a pencil tucked behind one ear like a shopkeeper, a wary, appraising look, head and shoulders only, facing three-quarters to the right, on a plain deep violet background lit warmly from the upper left. Giving nothing away about his side. No hands, no objects held, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-clara.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Clara, a young woman of about twenty with a round, freckled face, honey-blonde hair in a loose braid over one shoulder, a plain blue linen work dress with a white apron collar, wide earnest eyes with a hint of worry, head and shoulders only, facing three-quarters to the left, on a plain deep violet background lit warmly from the upper left. Giving nothing away about her side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-dorian.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Dorian, a tall, pale man in his thirties with slicked-back black hair, a thin moustache and hollow cheeks, a black frock coat with a burgundy silk cravat and a silver pin, heavy-lidded eyes and an unreadable expression, head and shoulders only, facing three-quarters to the right, on a plain deep violet background lit warmly from the upper left. Elegant and suspicious-looking but giving nothing away about his side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-edith.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Edith, an elderly woman in her seventies with silver hair in a neat bun under a lace cap, deep laugh lines, a black mourning dress with a high lace collar and a jet brooch, sharp grey eyes that have seen everything, head and shoulders only, facing three-quarters to the left, on a plain deep violet background lit warmly from the upper left. Shrewd and composed, giving nothing away about her side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-felix.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Felix, a lanky young man of about twenty-five with untidy chestnut curls and a scruffy beginning of a beard, a patched brown corduroy jacket over a striped shirt with a loosened neckerchief, a cheeky, restless grin, head and shoulders only, facing three-quarters to the right, on a plain deep violet background lit warmly from the upper left. Charming and a little shifty, giving nothing away about his side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-greta.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Greta, a broad-shouldered woman in her forties with ruddy cheeks and thick blonde plaits wound around her head, a dark woollen shawl over a rust-red bodice like a baker or innkeeper, a firm mouth and a direct, no-nonsense stare, head and shoulders only, facing three-quarters to the left, on a plain deep violet background lit warmly from the upper left. Strong and blunt, giving nothing away about her side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-hugo.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Hugo, a weathered man in his sixties with a full white beard and bushy eyebrows, a dark navy pea coat and a knitted fisherman's cap, deep crow's feet and narrowed, thoughtful eyes like an old sailor, head and shoulders only, facing three-quarters to the right, on a plain deep violet background lit warmly from the upper left. Gruff and patient, giving nothing away about his side. No hands, no pipe, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-iris.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Iris, a slender woman in her early thirties with straight jet-black hair cut in a blunt fringe, dark eyes lined with kohl, a deep plum velvet gown with a silver crescent pendant, a cool, mysterious gaze like a fortune teller, head and shoulders only, facing three-quarters to the left, on a plain deep violet background lit warmly from the upper left. Enigmatic, giving nothing away about her side. No hands, no crystal ball, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-jasper.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Jasper, a dapper man in his forties with neatly combed sandy hair going grey at the temples, a trimmed goatee, a mustard-yellow waistcoat with a gold watch chain under a dark green tailcoat, a confident salesman's smile that doesn't reach his eyes, head and shoulders only, facing three-quarters to the right, on a plain deep violet background lit warmly from the upper left. Smooth and persuasive, giving nothing away about his side. No hands, no objects held, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-08"></a>

## Batch 08 · Residents II (10)

**Setup block** — paste first:

```text
Painterly gothic folk-tale illustration of a small Victorian-era village on a misty moor: gouache and ink with visible confident brushwork, fine pen hatching in the deepest shadows and the faint grain of heavy watercolour paper; crisp, readable silhouettes; a world of wet cobblestone, wrought iron, weathered oak, tarnished brass, tallow candles, red sealing wax, cream parchment and black velvet; two lights only, warm candle-and-lamp amber against cold violet moonlight; eerie, conspiratorial and storybook-dark, never gory, never cartoonish, never glossy 3D. No text, no lettering, no numbers, no signature, no watermark. This batch is portraits of the village's residents, each painted inside a perfect circle as the face of a round token: one person, head and shoulders only, facing three-quarters toward the viewer, set against a dark, plain, softly lit background of deep violet (#2a1840), lit warmly from the upper left by an unseen candle. Each face has a distinct age, build, hairstyle, period clothing and expression, and each gives away nothing about whether they are good or evil: guarded, a little secretive, intelligent eyes. No hands, no arms raised, no objects held, no cards, no tokens, no table, nothing that shows a game being played. One coherent set: the same circular crop, the same head size, the same background and light, as if all painted by one portrait painter. The circle fills about 96% of the canvas and everything outside it is fully transparent, no cast shadow, no text, no lettering, no numbers, no watermark.
```

**`resident-kit.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Kit, a wiry teenager of about sixteen with a mop of ginger hair under a battered flat cap, a smudge of soot on one cheek, a too-big grey jacket with turned-up collar like a chimney sweep's or a newsboy's, quick darting eyes and a lopsided grin, head and shoulders only, facing three-quarters to the left, on a plain deep violet background lit warmly from the upper left. Streetwise, giving nothing away about their side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-lena.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Lena, a calm woman in her late thirties with dark brown hair under a starched white nurse's cap, a grey dress with a crisp white collar, gentle but tired eyes and a steady, watchful expression, head and shoulders only, facing three-quarters to the right, on a plain deep violet background lit warmly from the upper left. Kind-seeming and careful, giving nothing away about her side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-milo.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Milo, a soft-faced young man of about twenty-two with tousled black hair and round tortoiseshell glasses, an ink-stained high white collar under a shabby black clerk's coat, a nervous, studious look like a schoolteacher or a clerk, head and shoulders only, facing three-quarters to the left, on a plain deep violet background lit warmly from the upper left. Timid and bookish, giving nothing away about his side. No hands, no books, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-nell.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Nell, a plump, rosy woman in her fifties with greying brown curls escaping a kerchief, a faded floral dress under a knitted cardigan, warm crinkled eyes and a gossip's raised eyebrow, head and shoulders only, facing three-quarters to the right, on a plain deep violet background lit warmly from the upper left. Friendly and nosy, giving nothing away about her side. No hands, no teacup, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-otto.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Otto, a massive, bald man in his forties with a thick neck, a broken nose and a dark brush moustache, a leather blacksmith's apron strap over a sweat-dark collarless shirt with rolled sleeves cut off below the shoulders, a heavy, unreadable stare, head and shoulders only, facing three-quarters to the left, on a plain deep violet background lit warmly from the upper left. Intimidating and quiet, giving nothing away about his side. No hands, no hammer, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-pip.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Pip, a small, bright-eyed young person of about eighteen with a short, choppy dark bob and a gap-toothed smile, a moss-green hooded cloak over a cream shirt with a red neckerchief, mischievous and curious, head and shoulders only, facing three-quarters to the right, on a plain deep violet background lit warmly from the upper left. Playful and hard to read, giving nothing away about their side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-quinn.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Quinn, an androgynous person in their thirties with close-cropped silver-blond hair and high cheekbones, a long charcoal greatcoat with the collar turned up and a pewter clasp at the throat, pale cool eyes and a level, calculating gaze, head and shoulders only, facing three-quarters to the left, on a plain deep violet background lit warmly from the upper left. Cool and composed, giving nothing away about their side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-rosa.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Rosa, a striking woman in her forties with thick black curls streaked with one silver lock, gold hoop earrings, a crimson-and-black embroidered shawl over a dark blouse, a warm but challenging smile, head and shoulders only, facing three-quarters to the right, on a plain deep violet background lit warmly from the upper left. Bold and charismatic, giving nothing away about her side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-silas.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Silas, a gaunt old man in his seventies with long thin white hair, a hooked nose and deep-set eyes under heavy brows, a threadbare black clergyman's coat with a white band collar, a stern, sorrowful expression like an undertaker or a preacher, head and shoulders only, facing three-quarters to the left, on a plain deep violet background lit warmly from the upper left. Grave and severe, giving nothing away about his side. No hands, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`resident-tess.png`** — 1:1, round, transparent outside the circle

```text
A round portrait inside a perfect circle: Tess, a lively young woman of about twenty-four with wavy copper hair tied back with a green ribbon, a scattering of freckles, a mustard-yellow shawl over a cornflower-blue dress like a flower seller's, bright eyes and a quick, quizzical half-smile, head and shoulders only, facing three-quarters to the right, on a plain deep violet background lit warmly from the upper left. Sunny but sharp, giving nothing away about her side. No hands, no flowers, no objects, nothing that shows a game. The circle fills about 96% of the canvas, everything outside it fully transparent, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

## Wiring (after generation)

Once a batch's images are in `art-src/blood-on-the-clocktower/`, run the `card-art` command above. It writes `assets/art/<name>.webp` per `assets/art/manifest.json` and checks the 6 MB budget. The art is loaded only by this game. Then:

- **`TownSquare`:**
  - The plaza replaces the two SVG circles, as `<image>` layers crossfaded on `night`.
  - `token-rim` frames every `Token`; `shroud` replaces the ☠ overlay and the greyscale.
  - `ghost-vote`, `vote-hand(-locked)` and `marker-quill` replace their emoji badges.
  - `glow-awake` / `glow-nominee` replace `TONE_RING`.
  - `clock-hand` and `pointer-nomination` replace the SVG line and arrow.
  - A bot seat with no character shown draws `resident-<name>` (by `BOT_NAMES`; anyone else gets `token-back` with their initial). The Storyteller's seat draws `token-storyteller`.
- **`PhaseTrack` and the centre of the square:** `STEP_ICON` → the `phase-*` medallions.
- **`PhaseBanner` and the game-over header:**
  - `Announcement.icon` becomes an art id: the `phase-*` / `end-*` medallions, `icon-scales` / `icon-spared` / `icon-executed`, `vote-hand`.
  - `TONE` → the `scene-*` backdrop behind a dark scrim, inside `frame-banner`.
- **`ChatRail`:** 🔒 → `icon-whisper`. **`FloorButton`:** `icon-hear` before the label.
- **`InfoCard` / `InfoDialog`:** `card-note` behind the card, `card-note-evil` for the evil team. `seal-good` / `seal-evil` on "You are" and the evil team.
- **`RoleSplit`, the script list and the bag:** the `crest-*` beside each count. The setup's AI cards: `crest-novice/regular/veteran`.
- **Grimoire (Storyteller screen, companion, the Spy's info):** reminder tokens built in code from the character icons (the icon on a dark disc, the word under it), beside each seat in place of today's text notes.
- **Rails:** `tex-parchment` under the player's rail, `tex-leather` under the Storyteller's, both dimmed under a token scrim so text keeps its contrast.

Until an image exists its spot keeps today's emoji or CSS, so the art can land batch by batch.
