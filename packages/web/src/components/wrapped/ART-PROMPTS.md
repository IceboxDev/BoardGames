# Board Games Wrapped Art — "The Year in the Box"

Everything Wrapped paints. A member's year is a board game box, **"<Name> — 2026 Edition"**, opened and played on a lamplit table. Its facts arrive as game actions: a meeple advances along a score track, dice roll the numbers, cards are dealt and flipped, cubes stack into charts, awards pop out of a punchboard. The story ends on the box cover. These prompts paint the table, the box and every piece. The story sets every name, number and word itself, so the prompts generate **only pictures**.

Every file is a **PNG with a fully transparent background** unless its prompt says *opaque*. Drop the raw PNGs into `packages/web/art-src/wrapped/<name>.png`. That folder is gitignored; this file is the reproducible source. Convert them with `pnpm --filter @boardgames/web card-art --game=wrapped`, which writes `src/assets/wrapped/*.webp` per `src/assets/wrapped/manifest.json`. A spot whose image is missing draws a CSS fallback, so the batches can land in any order.

---

**Status (2026-12-17):** 98 prompts in 17 batches of at most 9 (the image model struggles with ten at once), all generated and converted (batches 1–16 on 2026-12-09; batch 17 — the new Psychologist token plus four redos — on 2026-12-17). A batch heading says `— pending` while its images are not yet in `src/assets/wrapped/`; remove the mark once the batch is converted. `art-prompts.test.ts` checks this file, the manifest and the webp files against each other.

**How to use.** Work one batch at a time, in a fresh image-generator conversation:

1. Paste the batch's **setup block** first. It is the base style directive followed by the batch's own direction, so everything in the batch shares one look.
2. Then paste each item prompt of that batch in turn, and save each result under the file name above it in `packages/web/art-src/wrapped/`.

If your generator does not remember the conversation, put the setup block in front of every item prompt instead. Every item prompt repeats its own crop, background and aspect ratio, so it also works alone.

## Why the set is built this way

- **Our own look, not Spotify's.** There are no gradient blobs, contour ripples or neon. The world is a real game table at night: wood, felt, cardboard, linen-finish card stock and brass, under one warm lamp. Every image is something you could put on that table.
- **Pieces, not painted slides.** The story places each piece at exact positions and animates it: it deals cards, rolls dice, hops meeples and drops cubes. So every piece is its own image, isolated, seen from one consistent angle and drawn blank.
- **Blank faces.** Dice faces, cards, tiles, stickers, plates and track spaces are all left empty. Numbers, names and labels are set in type by the story, so they stay sharp, correct and translatable.
- **One light.** Everything is lit from the upper left by a single warm table lamp (Ember gold #c89b5e), with soft, deep, cool-tinted shadows. Pieces cast no ground shadow in their PNG, because the story draws shadows under them itself.
- **Meeples are the characters.** There are no people and no hands anywhere. Where a picture needs a hero (the personality cards, some award tokens), a wooden meeple plays the part, dressed or propped like the role.
- **Surfaces stay quiet.** The felt, card stock and cardboard sit under text, so they are dark or even, low in contrast and without focal points.

## Base style directive

Every setup block starts with this, verbatim:

> Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark.

**Palette words** (they become the story's `--wr-*` material tokens):

| Role | Colour |
| --- | --- |
| Table felt | ink blue #141c2b, fading to near-black #0b1018 |
| Table rim and shelves | dark walnut #3b2618, highlight #5a3b24 |
| Card stock | cream #efe6d2, ink #2a2622 |
| Cardboard (punchboard, box insert) | warm grey-brown #8a7f70, core #6b6052 |
| Lamp light and gilt | Ember gold #c89b5e, bright #e6c48a |
| Natural wood | beech #d9b98a |
| Player red | #c0392b |
| Player blue | #2f6fb5 |
| Player green | #3f8f4f |
| Player yellow | #e0b23a |
| Player purple | #7b4fa0 |
| Dice | ivory #f1ece0 |

---

## Files

| File | Aspect ratio | Used on |
| --- | --- | --- |
| `table-felt.png` | 1:1 opaque, seamless | the table every slide sits on |
| `table-rim.png` | 8:1 opaque, seamless | the walnut edge framing the table at the top and bottom of the screen |
| `tex-card-stock.png` | 1:1 opaque, seamless | every printed card, the score sheet, the box back |
| `tex-punchboard.png` | 1:1 opaque, seamless | the awards punchboard sheet |
| `paper-scorepad.png` | 3:4 opaque | the score sheet the stat-on-stock fallback prints on |
| `round-table.png` | 1:1 | "Meeples at the Table" (table twin, the giant you beat) and the group chapter |
| `shelf-plank.png` | 8:1 | "Box Spotlight": the shelf the game box slides out of |
| `box-lid.png` | 4:3 | the closed box of the greeting and Box Open (title in type) |
| `box-base.png` | 4:3 | the open box that the intro's pieces fan out of |
| `box-cover.png` | 9:16 opaque | the front of your box: the closing poster and the share PNG |
| `icon-players.png`, `icon-time.png`, `icon-weight.png`, `icon-since.png` | 1:1 | the box back's player count, playing time, weight and member-since |
| `meeple-natural.png`, `meeple-red.png`, `meeple-blue.png`, `meeple-green.png`, `meeple-yellow.png`, `meeple-purple.png` | 1:1 | score tracks, table seats, the group table |
| `pawn-ivory.png`, `pawn-ebony.png` | 1:2 | the duel track: you and your nemesis or rival |
| `first-player-token.png` | 1:1 | "first to RSVP", "first in" |
| `round-marker.png` | 1:1 | the round track on each chapter opener |
| `cube-natural.png`, `cube-red.png`, `cube-blue.png`, `cube-green.png`, `cube-yellow.png`, `cube-purple.png` | 1:1 | cube towers (column charts), resource piles (splits), the percent bag |
| `die-face.png` | 1:1 | a settled die, face on; its digit is set in type |
| `die-tumble-1.png`, `die-tumble-2.png`, `die-tumble-3.png` | 1:1 | a die mid-roll, before it settles |
| `cloth-bag.png` | 1:1 | the percent bag |
| `hourglass-full.png`, `hourglass-empty.png` | 1:2 | the sand timer (speed, lead time, hours, breaks) |
| `streak-tile.png` | 1:1 | the streak chain |
| `price-sticker.png` | 1:1 | the value on a game box ("12 plays") |
| `wax-seal.png` | 1:1 | the scoring envelope and the box cover's personality seal |
| `envelope-sealed.png`, `envelope-open.png` | 3:2 | the verdict's "Final scoring" envelope |
| `cobweb.png` | 1:1 | the dust collector's box |
| `card-back.png`, `card-front.png` | 5:7 opaque | every dealt card: back, and blank face |
| `track-band.png` | 8:1 opaque, seamless | the score track the meeple advances along |
| `track-space.png` | 1:1 | one space on the score and round tracks |
| `duel-track.png` | 6:1 | the tug-of-war track between you and a rival |
| `place-venue.png`, `place-home.png`, `place-street.png` | 1:1 | place tiles in "your places" |
| `place-venue-moenania.png`, `place-venue-vandalia.png` | 1:1 | each club house's own tile (`place-venue-<name>` beats the generic club house) |
| `chapter-frame.png` | 1:1 | the empty token rim, drawn under a chapter or award token until its art exists |
| `chapter-intro.png` … `chapter-outro.png` (12) | 1:1 | the round token of each chapter opener |
| `award-<id>.png` (19) | 1:1 | punch-out award tokens: your awards and the group's board |
| `character-<id>.png` (14) | 3:4 opaque | the painting on your personality card and the box cover's seal |

## Batches

| # | Batch | Prompts |
| --- | --- | --- |
| 01 | [The table](#batch-01) | 7 |
| 02 | [The box](#batch-02) | 7 |
| 03 | [Meeples](#batch-03) | 6 |
| 04 | [Pawns and markers](#batch-04) | 4 |
| 05 | [Cubes](#batch-05) | 6 |
| 06 | [Dice](#batch-06) | 4 |
| 07 | [Props I](#batch-07) | 5 |
| 08 | [Props II](#batch-08) | 5 |
| 09 | [Cards, tracks and place tiles](#batch-09) | 8 |
| 10 | [Chapter tokens I](#batch-10) | 6 |
| 11 | [Chapter tokens II](#batch-11) | 6 |
| 12 | [Award tokens I](#batch-12) | 5 |
| 13 | [Award tokens II](#batch-13) | 5 |
| 14 | [Award tokens III](#batch-14) | 9 |
| 15 | [Personality cards I](#batch-15) | 7 |
| 16 | [Personality cards II](#batch-16) | 7 |
| | **Total** | **97** |

---

<a id="batch-01"></a>

## Batch 01 · The table (7)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is the surfaces of the game table and the paper the story prints on. Surfaces lie under text, so they are even, calm and low in contrast, without any focal point, object, stain or vignette, and the seamless ones tile with no visible seam.
```

**`table-felt.png`** — 1:1 opaque, seamless

```text
A flat, straight-down view of deep ink-blue game-table felt (#141c2b), filling the whole frame edge to edge: a fine, soft, slightly fuzzy woven nap with the faintest irregular variation in tone, evenly and dimly lit, with no lamp hotspot, no vignette, no objects, no folds, no stains and no pattern. Calm and dark enough for cream text to read on it. A perfectly seamless tile that repeats in both directions with no visible edge. Opaque, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`table-rim.png`** — 8:1 opaque, seamless

```text
A long, straight-down view of the edge of a dark walnut game table (#3b2618): a strip of oiled walnut with long horizontal grain running end to end, a softly rounded front edge catching a warm gold highlight (#c89b5e) along its top, deepening to near-black at its lower edge, with a few gentle wear marks. Even along its whole length, with no knots near the ends and no objects. A perfectly seamless tile horizontally, with no visible seam where the ends meet. Opaque, no text, no lettering, no numbers, no watermark. Wide composition, 8:1 aspect ratio.
```

**`tex-card-stock.png`** — 1:1 opaque, seamless

```text
A flat, straight-down view of cream linen-finish card stock (#efe6d2) filling the whole frame: the fine crosshatched linen embossing of a premium playing card, very faint warm paper fibres, even soft light, no stains, no edges, no printing, no pattern, no vignette. Calm and even enough for dark ink text to sit on it. A perfectly seamless tile that repeats in both directions. Opaque, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`tex-punchboard.png`** — 1:1 opaque, seamless

```text
A flat, straight-down view of the printed face of a board-game punchboard sheet filling the whole frame: thick, matte linen-finish cardboard printed in a deep, slightly warm charcoal-plum (#2a2230) with a faint fine linen texture and the softest mottling, evenly lit, with no punched holes, no tokens, no cut lines, no edges and no pattern. A perfectly seamless tile that repeats in both directions. Opaque, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`paper-scorepad.png`** — 3:4 opaque

```text
A single sheet torn from a board-game score pad, seen straight down and filling the whole frame: warm cream paper (#efe6d2) with a faint ruled grid of thin, pale gold lines (#c89b5e at low strength) in even rows, a slightly ragged perforated edge along the top, a soft fold shadow across the lower third and the faintest pencil-smudge texture; every row and every cell left completely empty. Evenly and softly lit. Opaque, no text, no lettering, no numbers, no handwriting, no watermark. Portrait composition, 3:4 aspect ratio.
```

**`round-table.png`** — 1:1, transparent

```text
A round dark walnut game table seen from directly above: a perfect circle of oiled walnut (#3b2618) with a wide inset circle of deep ink-blue felt (#141c2b) in its middle, a softly rounded edge catching a warm gold highlight (#c89b5e) on its upper-left rim, fine grain running across the wood. The table is completely empty: no pieces, no chairs, no cards, nothing on it. The circle centred and filling about 94% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`shelf-plank.png`** — 8:1, transparent

```text
The front edge of a sturdy dark walnut bookshelf plank, seen straight on at eye level: a long, thick board of oiled walnut (#3b2618) with long horizontal grain, a warm gold highlight (#c89b5e) along its top edge, the shadowed underside just visible below, and two small brass shelf brackets near the ends. Nothing stands on the plank. Centred and filling about 98% of the width. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Wide composition, 8:1 aspect ratio.
```

---

<a id="batch-02"></a>

## Batch 02 · The box (7)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is the member's own game box: the year presented as a premium board-game box, "your 2026 edition". The box is deep midnight ink-blue (#141c2b) with a thin gilt border (#c89b5e) and linen-finish card; its title is added later by the story, so every face of it is blank. The icons are small gilt plates like the player-count and playing-time icons on the back of a real game box.
```

**`box-lid.png`** — 4:3, transparent

```text
A closed, square premium board-game box seen from above at a gentle three-quarter angle, the lid facing the viewer: a deep midnight ink-blue lid (#141c2b) with a fine linen finish, a thin embossed gilt border (#c89b5e) inset around its top face, crisp lid edges with a slightly lighter blue side band, a warm highlight along the top-left edges from the lamp. The lid's whole face inside the border is completely empty and even, because the story prints the title there. Centred and filling about 90% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no logo, no watermark. Landscape composition, 4:3 aspect ratio.
```

**`box-base.png`** — 4:3, transparent

```text
The open bottom half of the same square premium board-game box seen from above at a gentle three-quarter angle, its lid removed: deep midnight ink-blue walls (#141c2b) with a thin gilt top edge (#c89b5e), and inside a neat cardboard insert of warm grey-brown card (#8a7f70) with a few shallow empty compartments of different sizes, a faint fresh-cardboard texture, the inside dimly lit with a soft shadow along the far wall. The compartments are all empty: no pieces, no cards. Centred and filling about 90% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no logo, no watermark. Landscape composition, 4:3 aspect ratio.
```

**`box-cover.png`** — 9:16 opaque

```text
The painted front cover of a premium board game about a year of game nights, in a tall 9:16 frame: a warm, celebratory scene of a game table at night seen from slightly above, a single brass table lamp glowing at the upper left throwing a pool of amber-gold light (#c89b5e), and along the bottom edge of the frame a gentle tumble of board-game pieces on ink-blue felt — wooden meeples in red, blue, green, yellow and purple standing and lying, ivory dice, coloured cubes, a fan of face-down cards, a few gold coins — while the top two thirds of the frame stay calm, dark and nearly empty: a deep ink-blue night (#0b1018) with only the soft lamp glow and a faint scatter of warm dust motes, because the title, a portrait and the numbers are printed there by the story. No people, no hands, no seated figures. Painterly, cinematic, cosy and grown-up. Opaque, no text, no lettering, no numbers, no logo, no watermark. Tall portrait composition, 9:16 aspect ratio.
```

**`icon-players.png`** — 1:1, transparent

```text
A small round gilt icon plate like the player-count icon on the back of a premium game box: a disc of brushed antique gold (#c89b5e) with a raised rim, and on it, in slightly darker embossed gold relief, the silhouettes of two wooden meeples standing side by side. Clean, simple and readable at a small size. Seen straight on, centred and filling about 90% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`icon-time.png`** — 1:1, transparent

```text
A small round gilt icon plate like the playing-time icon on the back of a premium game box: a disc of brushed antique gold (#c89b5e) with a raised rim, and on it, in slightly darker embossed gold relief, a simple hourglass. Clean, simple and readable at a small size. Seen straight on, centred and filling about 90% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`icon-weight.png`** — 1:1, transparent

```text
A small round gilt icon plate like the complexity-weight icon on the back of a premium game box: a disc of brushed antique gold (#c89b5e) with a raised rim, and on it, in slightly darker embossed gold relief, a simple old-fashioned balance scale with two pans. Clean, simple and readable at a small size. Seen straight on, centred and filling about 90% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`icon-since.png`** — 1:1, transparent

```text
A small round gilt icon plate in the same set as a game box's player-count icon: a disc of brushed antique gold (#c89b5e) with a raised rim, and on it, in slightly darker embossed gold relief, a simple house key with a small ribbon tied through its bow, meaning "member since". Clean, simple and readable at a small size. Seen straight on, centred and filling about 90% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-03"></a>

## Batch 03 · Meeples (6)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is six wooden meeples, one per colour. They are one matching set: the same classic meeple shape, the same size in frame, the same three-quarter front view from slightly above, the same lamp from the upper left, solid wood with the grain showing through the stain. Each meeple stands upright alone, isolated on a fully transparent background, with no ground shadow.
```

**`meeple-natural.png`** — 1:1, transparent

```text
One classic wooden meeple in natural unstained beech (#d9b98a), standing upright, seen from the front and slightly above at a gentle three-quarter angle, its rounded head and outstretched arms crisp, the wood grain clearly visible, a warm highlight on its upper-left edges and a soft cool shade on its right side. Centred, filling about 80% of the frame's height. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`meeple-red.png`** — 1:1, transparent

```text
One classic wooden meeple stained deep red (#c0392b), standing upright, seen from the front and slightly above at a gentle three-quarter angle, its rounded head and outstretched arms crisp, the wood grain showing through the stain, a warm highlight on its upper-left edges and a soft cool shade on its right side. Centred, filling about 80% of the frame's height. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`meeple-blue.png`** — 1:1, transparent

```text
One classic wooden meeple stained deep blue (#2f6fb5), standing upright, seen from the front and slightly above at a gentle three-quarter angle, its rounded head and outstretched arms crisp, the wood grain showing through the stain, a warm highlight on its upper-left edges and a soft cool shade on its right side. Centred, filling about 80% of the frame's height. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`meeple-green.png`** — 1:1, transparent

```text
One classic wooden meeple stained forest green (#3f8f4f), standing upright, seen from the front and slightly above at a gentle three-quarter angle, its rounded head and outstretched arms crisp, the wood grain showing through the stain, a warm highlight on its upper-left edges and a soft cool shade on its right side. Centred, filling about 80% of the frame's height. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`meeple-yellow.png`** — 1:1, transparent

```text
One classic wooden meeple stained warm yellow (#e0b23a), standing upright, seen from the front and slightly above at a gentle three-quarter angle, its rounded head and outstretched arms crisp, the wood grain showing through the stain, a warm highlight on its upper-left edges and a soft cool shade on its right side. Centred, filling about 80% of the frame's height. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`meeple-purple.png`** — 1:1, transparent

```text
One classic wooden meeple stained royal purple (#7b4fa0), standing upright, seen from the front and slightly above at a gentle three-quarter angle, its rounded head and outstretched arms crisp, the wood grain showing through the stain, a warm highlight on its upper-left edges and a soft cool shade on its right side. Centred, filling about 80% of the frame's height. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-04"></a>

## Batch 04 · Pawns and markers (4)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is the playing pieces that are not meeples: two wooden pawns (one ivory, one ebony, a matching pair), a brass first-player bell and a wooden round marker. They share the same three-quarter view from slightly above, the same lamp from the upper left and real materials with visible grain or brushed metal. Each piece is alone, isolated on a fully transparent background, with no ground shadow.
```

**`pawn-ivory.png`** — 1:2 tall, transparent

```text
One classic turned-wood game pawn painted warm ivory (#f1ece0): a round ball head on a slim neck, a flared skirt and a broad round base, standing upright, seen from the front and slightly above, smooth satin paint with the faintest wood grain beneath, a warm gold highlight on its upper-left side and a soft cool shade on its right. Centred, filling about 88% of the frame's height. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Tall portrait composition, 1:2 aspect ratio.
```

**`pawn-ebony.png`** — 1:2 tall, transparent

```text
One classic turned-wood game pawn painted deep ebony black (#1c1915): a round ball head on a slim neck, a flared skirt and a broad round base, standing upright, seen from the front and slightly above, smooth satin paint with the faintest wood grain beneath, a warm gold rim light on its upper-left side and a deep shade on its right. Centred, filling about 88% of the frame's height. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Tall portrait composition, 1:2 aspect ratio.
```

**`first-player-token.png`** — 1:1, transparent

```text
A chunky, oversized wooden first-player marker shaped like a classic game-night bell: a stout dome bell of polished brass (#c89b5e) with a turned walnut handle (#3b2618) on top, standing on its rim, seen from the front and slightly above at a gentle three-quarter angle, a warm reflection on its upper-left curve and a soft cool shade on its right. Centred, filling about 80% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`round-marker.png`** — 1:1, transparent

```text
A round-tracking marker from a board game: a thick round wooden disc stained deep red (#c0392b) with a softly bevelled edge and a small embossed gold star (#c89b5e) inlaid in its centre, lying flat and seen from above at a gentle three-quarter angle so its thickness shows, the wood grain visible through the stain, a warm highlight on its upper-left edge. Centred, filling about 80% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-05"></a>

## Batch 05 · Cubes (6)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is six wooden resource cubes, one per colour. They are one matching set: the same 10 mm wooden cube, the same isometric three-quarter view from above showing the top face and two sides, the same size in frame and the same lamp from the upper left. Each cube is isolated on a fully transparent background with no ground shadow.
```

**`cube-natural.png`** — 1:1, transparent

```text
One wooden board-game resource cube in natural unstained beech (#d9b98a), seen in a clean isometric three-quarter view from above so its top face and two side faces show, edges very slightly rounded, the end grain visible on one side, the top face brightest from the lamp at the upper left, the right face in soft cool shade. Centred, filling about 70% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`cube-red.png`** — 1:1, transparent

```text
One wooden board-game resource cube stained deep red (#c0392b), seen in a clean isometric three-quarter view from above so its top face and two side faces show, edges very slightly rounded, the grain showing through the stain, the top face brightest from the lamp at the upper left, the right face in soft cool shade. Centred, filling about 70% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`cube-blue.png`** — 1:1, transparent

```text
One wooden board-game resource cube stained deep blue (#2f6fb5), seen in a clean isometric three-quarter view from above so its top face and two side faces show, edges very slightly rounded, the grain showing through the stain, the top face brightest from the lamp at the upper left, the right face in soft cool shade. Centred, filling about 70% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`cube-green.png`** — 1:1, transparent

```text
One wooden board-game resource cube stained forest green (#3f8f4f), seen in a clean isometric three-quarter view from above so its top face and two side faces show, edges very slightly rounded, the grain showing through the stain, the top face brightest from the lamp at the upper left, the right face in soft cool shade. Centred, filling about 70% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`cube-yellow.png`** — 1:1, transparent

```text
One wooden board-game resource cube stained warm yellow (#e0b23a), seen in a clean isometric three-quarter view from above so its top face and two side faces show, edges very slightly rounded, the grain showing through the stain, the top face brightest from the lamp at the upper left, the right face in soft cool shade. Centred, filling about 70% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`cube-purple.png`** — 1:1, transparent

```text
One wooden board-game resource cube stained royal purple (#7b4fa0), seen in a clean isometric three-quarter view from above so its top face and two side faces show, edges very slightly rounded, the grain showing through the stain, the top face brightest from the lamp at the upper left, the right face in soft cool shade. Centred, filling about 70% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-06"></a>

## Batch 06 · Dice (4)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is one large ivory die with slightly rounded edges, painted four times: once resting and three times tumbling in mid-air. It is the same die in every image, the same size in frame and under the same lamp from the upper left. The die is BLANK on every face: no pips, no numbers and no marks at all, because the story sets the digit on it. Each die is isolated on a fully transparent background with no ground shadow.
```

**`die-face.png`** — 1:1, transparent

```text
One large ivory gaming die (#f1ece0) seen perfectly face-on, so only its front face shows as a square with generously rounded corners and softly bevelled edges, a faint warm sheen across its upper left from the lamp and a gentle shade along its lower right bevel. The face is completely BLANK: no pips, no dots, no numbers, no engraving, no marks of any kind. Centred, filling about 84% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`die-tumble-1.png`** — 1:1, transparent

```text
The same large ivory gaming die (#f1ece0) caught mid-roll, tipped onto one corner and turned about 30 degrees, three faces visible, generously rounded corners, every face completely BLANK: no pips, no dots, no numbers, no marks. A slight motion softness on its trailing edges, a warm sheen on its upper-left faces from the lamp, cool shade on the others. Centred, filling about 80% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`die-tumble-2.png`** — 1:1, transparent

```text
The same large ivory gaming die (#f1ece0) caught mid-roll on one edge, turned about 60 degrees the other way, two faces broadly visible and a third just showing, generously rounded corners, every face completely BLANK: no pips, no dots, no numbers, no marks. A slight motion softness on its trailing edges, a warm sheen on its upper-left faces from the lamp, cool shade on the others. Centred, filling about 80% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`die-tumble-3.png`** — 1:1, transparent

```text
The same large ivory gaming die (#f1ece0) caught at the end of its roll, almost settled, tipped only slightly so its front face shows broadly with a sliver of its top and side, generously rounded corners, every face completely BLANK: no pips, no dots, no numbers, no marks. A faint motion softness on one edge, a warm sheen on its upper-left faces from the lamp. Centred, filling about 82% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-07"></a>

## Batch 07 · Props I (5)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is the props that tell particular facts: a drawstring bag, a sand timer (full and run out), a streak tile and a price sticker. Each is a single object in the same three-quarter view from slightly above, under the same lamp, isolated on a fully transparent background with no ground shadow, and every flat face that the story writes on is left blank.
```

**`cloth-bag.png`** — 1:1, transparent

```text
A soft drawstring cloth bag for game pieces, made of dark ink-blue velvet (#141c2b) with a thin gold cord (#c89b5e) loosened at its neck, standing slumped and open with its mouth tipped a little toward the viewer, its inside in deep shadow, soft folds catching the warm lamp from the upper left. The bag is empty and nothing spills out. Seen from the front and slightly above, centred, filling about 80% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no logo, no watermark. Square composition, 1:1 aspect ratio.
```

**`hourglass-full.png`** — 1:2 tall, transparent

```text
A game sand timer standing upright: two clear glass bulbs held in a turned walnut frame (#3b2618) with three slim walnut posts and brass end caps (#c89b5e), all of the fine golden sand resting in the TOP bulb and the bottom bulb empty, a thin bright highlight down the glass from the lamp at the upper left. Seen straight on from the front at eye level, centred, filling about 88% of the frame's height. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Tall portrait composition, 1:2 aspect ratio.
```

**`hourglass-empty.png`** — 1:2 tall, transparent

```text
The same game sand timer standing upright: two clear glass bulbs held in a turned walnut frame (#3b2618) with three slim walnut posts and brass end caps (#c89b5e), now with all of the fine golden sand settled in a soft heap in the BOTTOM bulb and the top bulb empty, a thin bright highlight down the glass from the lamp at the upper left. Seen straight on from the front at eye level, exactly the same framing as the full timer, centred, filling about 88% of the frame's height. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Tall portrait composition, 1:2 aspect ratio.
```

**`streak-tile.png`** — 1:1, transparent

```text
One thick square cardboard game tile, seen from above at a gentle three-quarter angle so its thickness shows: its face printed in warm cream card stock (#efe6d2) with a thin gilt inner border (#c89b5e) and softly rounded corners, its edges showing the grey-brown cardboard core (#6b6052), the face completely blank inside the border. A warm highlight on its upper-left edge. Centred, filling about 80% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`price-sticker.png`** — 1:1, transparent

```text
A round gold-foil price sticker of the kind stuck on a board-game box in a game shop: a circle with a scalloped starburst edge, shiny embossed gold foil (#c89b5e to #e6c48a) catching the lamp from the upper left, its centre a smooth, slightly flatter blank disc for a value to be printed on, the faintest crinkle where it was pressed on. Seen straight on, centred, filling about 88% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-08"></a>

## Batch 08 · Props II (5)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is the props that tell particular facts: a wax seal, an envelope (sealed and open), a cobweb and the deck's card back. Each is a single object in the same three-quarter view from slightly above, under the same lamp, isolated on a fully transparent background with no ground shadow, and every flat face that the story writes on is left blank.
```

**`wax-seal.png`** — 1:1, transparent

```text
A round wax seal pressed onto nothing: a thick blob of deep oxblood-red sealing wax (#8e1f1c) with an irregular, softly rippled outer edge and a crisp round impression in its middle showing a single wooden meeple silhouette in relief, a glossy warm highlight on its upper left from the lamp. Seen straight on, centred, filling about 84% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`envelope-sealed.png`** — 3:2, transparent

```text
A heavy cream envelope (#efe6d2) of the kind a board game hides its final-scoring secrets in, lying flat and seen from above at a gentle three-quarter angle: its back facing the viewer with the pointed flap closed and held by a round oxblood-red wax seal (#8e1f1c) in the middle, linen-finish paper, a thin gilt edge (#c89b5e) along the flap, a soft warm highlight on its upper-left corner. The envelope is completely blank: no address, no writing, no stamp. Centred, filling about 90% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Landscape composition, 3:2 aspect ratio.
```

**`envelope-open.png`** — 3:2, transparent

```text
The same heavy cream envelope (#efe6d2) lying flat and seen from above at the same gentle three-quarter angle, now opened: its pointed flap folded up and back, the broken halves of the oxblood-red wax seal (#8e1f1c) still clinging to the flap and the body, the empty inside of the envelope showing in soft shadow, linen-finish paper, a thin gilt edge (#c89b5e). Nothing is inside it. Centred, filling about 90% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Landscape composition, 3:2 aspect ratio.
```

**`cobweb.png`** — 1:1, transparent

```text
A delicate dusty cobweb stretched across the top-left corner of the frame, as if across the corner of a long-untouched game box: fine silvery-grey threads catching a faint warm glint from the lamp, a few specks of dust caught in it, the web fanning out from the very top-left corner and fading out by the middle of the frame, the rest of the frame empty. Isolated on a fully transparent background, no spider, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`card-back.png`** — 5:7 opaque

```text
The back of a premium playing card for a board game about a year of game nights, seen perfectly straight on and filling the whole frame: deep midnight ink-blue card (#141c2b) with a fine linen finish, a thin gilt border (#c89b5e) inset a little from the edge, and in the centre a symmetrical gilt ornament made of a single wooden-meeple silhouette inside a small laurel ring, surrounded by a faint repeating pattern of tiny gold stars and dice-dot rosettes at low contrast. Elegant, calm, symmetrical. Opaque, no text, no lettering, no numbers, no logo, no watermark. Portrait composition, 5:7 aspect ratio.
```

---

<a id="batch-09"></a>

## Batch 09 · Cards, tracks and place tiles (8)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is printed cardboard: a blank card face, the scoring tracks a meeple walks along, and three small map tiles for the places the group played. The tracks and the card are seen perfectly straight on, with no perspective, so the story can lay pieces and numbers on them; every space and face is blank. The place tiles are thick square cardboard tiles with a painted illustration, like the tiles of a tile-laying game, all in the same three-quarter view.
```

**`card-front.png`** — 5:7 opaque

```text
The blank face of a premium playing card from the same deck, seen perfectly straight on and filling the whole frame: warm cream linen-finish card stock (#efe6d2), a thin gilt border (#c89b5e) inset a little from the edge with small rounded corner flourishes, and the whole area inside the border completely empty and evenly lit, because the story prints a picture, a title and a number on it. Opaque, no text, no lettering, no numbers, no logo, no watermark. Portrait composition, 5:7 aspect ratio.
```

**`track-band.png`** — 8:1 opaque, seamless

```text
A long strip of a board game's scoring track printed on linen-finish cardboard, seen perfectly straight on and filling the whole frame: a deep ink-blue band (#1b2538) with a thin gilt line (#c89b5e) along its top and bottom edges and a faint embossed linen texture, completely empty in between, with no spaces, no numbers, no symbols and no marks, because the story lays the spaces on it. A perfectly seamless tile horizontally, with no visible seam where the ends meet. Opaque, no text, no lettering, no numbers, no watermark. Wide composition, 8:1 aspect ratio.
```

**`track-space.png`** — 1:1, transparent

```text
One space of a printed scoring track: a round recessed disc printed on cardboard, a slightly darker ink-blue well (#101726) with a thin gilt ring (#c89b5e) around it and the faintest inner shadow at its upper left as if pressed in, seen perfectly straight on. The space is completely blank inside the ring. Centred, filling about 90% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`duel-track.png`** — 6:1 wide, transparent

```text
A tug-of-war track from a two-player board game, printed on a long strip of thick linen-finish cardboard and seen perfectly straight on: the left half tinted warm ivory (#e8e0cc), the right half tinted deep ebony (#1c1915), meeting at a single gilt notch (#c89b5e) in the exact centre, a thin gilt line along the top and bottom edges, softly rounded ends, and no spaces, numbers or marks anywhere else. Centred, filling about 96% of the width. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Wide composition, 6:1 aspect ratio.
```

**`place-venue.png`** — 1:1, transparent

```text
One thick square cardboard map tile from a tile-laying game, seen from above at a gentle three-quarter angle so its edge shows, with a painted illustration filling its face: the stately front of an old Munich student club house at night, a three-storey cream villa with tall lit windows, a pitched roof, a small stone stair to a heavy wooden door, a coloured fraternity flag hanging still above the entrance and a lantern by the door glowing gold (#c89b5e), against a deep ink-blue night sky. No people. Its cardboard edge in grey-brown (#6b6052). Centred, filling about 84% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no flags with letters, no watermark. Square composition, 1:1 aspect ratio.
```

**`place-venue-moenania.png`** — 1:1, transparent (supplied by the owner, 2026-12-11)

```text
One thick square cardboard map tile from a tile-laying game, seen from above at a gentle three-quarter angle so its edge shows, with a painted illustration filling its face: the cream three-storey front of an old Munich student club house at dusk, green shutters and warm gold-lit windows (#c89b5e), a four-stripe fraternity flag hanging from a pole above the entrance, a bare tree and white hydrangeas in the front garden behind a black iron fence, a small gabled porch with a lantern, an ink-blue sky. No people. Its cardboard edge in grey-brown (#6b6052). Centred, filling about 84% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`place-venue-vandalia.png`** — 1:1, transparent (supplied by the owner, 2026-12-11)

```text
One thick square cardboard map tile from a tile-laying game, seen from above at a gentle three-quarter angle so its edge shows, with a painted illustration filling its face: a cosy five-storey cream Munich apartment house at dusk, warm gold-lit windows (#c89b5e), small balconies with flower boxes, a dark mansard roof, and a tall weeping birch in the courtyard in front of it, hedges and white hydrangeas at its foot, against a deep ink-blue sky. No people. Its cardboard edge in grey-brown (#6b6052). Centred, filling about 84% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`place-home.png`** — 1:1, transparent

```text
One thick square cardboard map tile from the same tile-laying game, seen from above at the same gentle three-quarter angle, with a painted illustration filling its face: a cosy apartment window at night seen from the street, warm golden light (#c89b5e) spilling out, a little table just visible inside with a board game laid out on it and a lamp above, a flowerpot on the sill, the building's façade in soft cream around it, a deep ink-blue night beyond. No people. Its cardboard edge in grey-brown (#6b6052). Centred, filling about 84% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`place-street.png`** — 1:1, transparent

```text
One thick square cardboard map tile from the same tile-laying game, seen from above at the same gentle three-quarter angle, with a painted illustration filling its face: a quiet Munich street corner at night, cobbles glistening, an old wrought-iron street lamp glowing gold (#c89b5e), the corner of a pale apartment building with a few lit windows, a parked bicycle, a deep ink-blue sky. No people, no signs with letters. Its cardboard edge in grey-brown (#6b6052). Centred, filling about 84% of the frame. Isolated on a fully transparent background, no ground shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`chapter-frame.png`** — 1:1, transparent

```text
An empty round punch-out token from a board game, the frame the chapter and award tokens share: a thick disc of linen-finish cardboard seen straight on, a raised rim of brushed antique gold (#c89b5e) with a fine beaded edge, and the area inside the rim a calm, completely empty ink-blue (#141c2b) with the faintest linen texture, a thin sliver of the grey-brown cardboard edge (#6b6052) showing at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-10"></a>

## Batch 10 · Chapter tokens I (6)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is the round token of each chapter of the story. Every token is the same object: a thick round punch-out cardboard token seen straight on, a raised rim of brushed antique gold (#c89b5e) with a fine beaded edge, a thin sliver of grey-brown cardboard edge (#6b6052) at the lower right, and inside the rim a small painted vignette on an ink-blue ground (#141c2b) with one clear subject, readable at 64 pixels. Each token is centred and fills about 92% of the frame, isolated on a fully transparent background with no cast shadow.
```

**`chapter-intro.png`** — 1:1, transparent

```text
The chapter token for "your year begins": inside the gold-rimmed round cardboard token, a small square board-game box tied with a broad gold ribbon and bow, its lid lifting a little at one corner with a warm golden light spilling out. A thick round punch-out token seen straight on, raised antique-gold beaded rim, ink-blue ground, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`chapter-nights.png`** — 1:1, transparent

```text
The chapter token for "game nights": inside the gold-rimmed round cardboard token, a front door standing ajar at night with warm golden lamplight pouring out across a doormat, a small lantern glowing beside it. A thick round punch-out token seen straight on, raised antique-gold beaded rim, ink-blue ground, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`chapter-availability.png`** — 1:1, transparent

```text
The chapter token for "your calendar": inside the gold-rimmed round cardboard token, a small leather-bound wall calendar with blank pages, a few of its day squares ticked with tiny gold check marks, a pencil tucked behind its ring binding. No numbers or words on the calendar. A thick round punch-out token seen straight on, raised antique-gold beaded rim, ink-blue ground, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`chapter-votes.png`** — 1:1, transparent

```text
The chapter token for "your votes": inside the gold-rimmed round cardboard token, a small wooden ballot box with a slot in its lid and three blank cream voting cards fanned above it, one of them halfway into the slot. A thick round punch-out token seen straight on, raised antique-gold beaded rim, ink-blue ground, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`chapter-played.png`** — 1:1, transparent

```text
The chapter token for "what you played": inside the gold-rimmed round cardboard token, a slightly crooked stack of four board-game boxes in different jewel colours (red, blue, green, purple), their lids blank, a single wooden meeple sitting on top of the stack. A thick round punch-out token seen straight on, raised antique-gold beaded rim, ink-blue ground, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`chapter-performance.png`** — 1:1, transparent

```text
The chapter token for "wins and rivals": inside the gold-rimmed round cardboard token, a small three-step wooden winners' podium with a gold meeple standing on the top step, raising its little arms, and a short gold ribbon draped down the front of the podium. A thick round punch-out token seen straight on, raised antique-gold beaded rim, ink-blue ground, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-11"></a>

## Batch 11 · Chapter tokens II (6)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is the round token of each chapter of the story. Every token is the same object: a thick round punch-out cardboard token seen straight on, a raised rim of brushed antique gold (#c89b5e) with a fine beaded edge, a thin sliver of grey-brown cardboard edge (#6b6052) at the lower right, and inside the rim a small painted vignette on an ink-blue ground (#141c2b) with one clear subject, readable at 64 pixels. Each token is centred and fills about 92% of the frame, isolated on a fully transparent background with no cast shadow.
```

**`chapter-online.png`** — 1:1, transparent

```text
The chapter token for "online and trainers": inside the gold-rimmed round cardboard token, a small vintage brass radio set with a round speaker grille and a tall antenna, a few soft concentric rings of cool cyan light radiating from the antenna tip, a wooden chess knight standing beside the radio. A thick round punch-out token seen straight on, raised antique-gold beaded rim, ink-blue ground, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`chapter-site.png`** — 1:1, transparent

```text
The chapter token for "on the site": inside the gold-rimmed round cardboard token, an ornate brass key with a gold tassel hanging from its bow, crossed over a small open notebook with blank pages, a single tiny star glinting above them. A thick round punch-out token seen straight on, raised antique-gold beaded rim, ink-blue ground, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`chapter-shelf.png`** — 1:1, transparent

```text
The chapter token for "your shelf": inside the gold-rimmed round cardboard token, a small walnut bookshelf packed with board-game boxes standing on end, their spines in red, blue, green, yellow and purple and all blank, one box pulled a little forward, a tiny brass reading lamp on the top shelf. A thick round punch-out token seen straight on, raised antique-gold beaded rim, ink-blue ground, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`chapter-you.png`** — 1:1, transparent

```text
The chapter token for "who you are at the table": inside the gold-rimmed round cardboard token, a single wooden meeple standing in front of a small oval gilt hand mirror propped upright, the mirror showing the meeple's reflection, a few tiny gold sparkles around it. A thick round punch-out token seen straight on, raised antique-gold beaded rim, ink-blue ground, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`chapter-group.png`** — 1:1, transparent

```text
The chapter token for "the whole group": inside the gold-rimmed round cardboard token, a small round game table seen from above with eight wooden meeples in different colours standing around its edge, a few cards and dice in the middle, a warm pool of lamplight on it. A thick round punch-out token seen straight on, raised antique-gold beaded rim, ink-blue ground, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`chapter-outro.png`** — 1:1, transparent

```text
The chapter token for "the final scoring": inside the gold-rimmed round cardboard token, a small cream envelope sealed with a red wax seal, a gold quill feather crossed behind it and a few tiny gold stars above. No writing on the envelope. A thick round punch-out token seen straight on, raised antique-gold beaded rim, ink-blue ground, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-12"></a>

## Batch 12 · Award tokens I (5)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is the group's award tokens: thick round punch-out cardboard tokens, each a prize the story pops out of a punchboard. Every token is the same object: seen straight on, a raised rim of brushed antique gold (#c89b5e) with a laurel-leaf border, a thin sliver of grey-brown cardboard edge (#6b6052) at the lower right, and inside the rim a small painted vignette on a deep jewel-toned enamel ground — the colour given in each prompt — with one clear subject, usually a wooden meeple playing the part, readable at 64 pixels. Each token is centred and fills about 92% of the frame, isolated on a fully transparent background with no cast shadow.
```

**`award-iron-regular.png`** — 1:1, transparent

```text
The "Iron Regular" award token (came to more game nights than anyone): inside the laurel-rimmed gold round token, on a deep iron-grey enamel ground, a sturdy wooden meeple cast in dark polished iron standing firm with a small gold key hanging round its neck, in front of an open door glowing gold. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-champion.png`** — 1:1, transparent

```text
The "Champion" award token (won more games than anyone): inside the laurel-rimmed gold round token, on a deep crimson enamel ground, a gold meeple wearing a tiny crown, standing on a stack of three coloured victory-point coins, arms raised. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-host.png`** — 1:1, transparent

```text
The "Host of the Year" award token (opened their home to the table most often): inside the laurel-rimmed gold round token, on a warm amber enamel ground, a little gabled house with its door open and warm light pouring out, a wooden meeple in the doorway holding a tiny steaming teapot. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-speed-voter.png`** — 1:1, transparent

```text
The "Fastest Finger" award token (first to vote once a night opened): inside the laurel-rimmed gold round token, on an electric cobalt-blue enamel ground, a wooden meeple dashing forward with speed lines behind it, a blank cream voting card held up in one arm, a small gold lightning bolt above. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-giant-slayer.png`** — 1:1, transparent

```text
The "Giant Slayer" award token (won the game nobody gave them a chance in): inside the laurel-rimmed gold round token, on a deep ruby enamel ground, a small natural wooden meeple standing proudly on top of a toppled, much larger dark stone meeple lying on its side, a tiny slingshot at its feet. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-13"></a>

## Batch 13 · Award tokens II (5)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is the group's award tokens: thick round punch-out cardboard tokens, each a prize the story pops out of a punchboard. Every token is the same object: seen straight on, a raised rim of brushed antique gold (#c89b5e) with a laurel-leaf border, a thin sliver of grey-brown cardboard edge (#6b6052) at the lower right, and inside the rim a small painted vignette on a deep jewel-toned enamel ground — the colour given in each prompt — with one clear subject, usually a wooden meeple playing the part, readable at 64 pixels. Each token is centred and fills about 92% of the frame, isolated on a fully transparent background with no cast shadow.
```

**`award-explorer.png`** — 1:1, transparent

```text
The "Explorer" award token (learned the most new games): inside the laurel-rimmed gold round token, on a deep teal enamel ground, a wooden meeple wearing a tiny pith helmet, peering through a brass spyglass at a freshly opened game box whose lid floats beside it with golden light rising out. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-teacher.png`** — 1:1, transparent

```text
The "Teacher" award token (offered to teach more games than anyone): inside the laurel-rimmed gold round token, on a deep emerald enamel ground, a wooden meeple wearing tiny round spectacles standing beside a large open rulebook with blank pages, pointing at it with a slim wooden pointer. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-sharpshooter.png`** — 1:1, transparent

```text
The "Sharpshooter" award token (the best win rate at the table): inside the laurel-rimmed gold round token, on a deep forest-green enamel ground, a round archery target with a single gold-fletched arrow buried dead centre and a small wooden meeple standing beside it with a bow. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-kingmaker.png`** — 1:1, transparent

```text
The "Kingmaker" award token (their vote decided what got played): inside the laurel-rimmed gold round token, on a deep royal-purple enamel ground, a wooden meeple gently placing a small gold crown onto a board-game box with a blank lid. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-oracle.png`** — 1:1, transparent

```text
The "Oracle" award token (voted for what ended up on the table): inside the laurel-rimmed gold round token, on a deep midnight-violet enamel ground, a small crystal ball on a gold stand with the tiny silhouette of a game box glowing inside it, a wooden meeple in a little hooded robe beside it. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-14"></a>

## Batch 14 · Award tokens III (5)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is the group's award tokens: thick round punch-out cardboard tokens, each a prize the story pops out of a punchboard. Every token is the same object: seen straight on, a raised rim of brushed antique gold (#c89b5e) with a laurel-leaf border, a thin sliver of grey-brown cardboard edge (#6b6052) at the lower right, and inside the rim a small painted vignette on a deep jewel-toned enamel ground — the colour given in each prompt — with one clear subject, usually a wooden meeple playing the part, readable at 64 pixels. Each token is centred and fills about 92% of the frame, isolated on a fully transparent background with no cast shadow.
```

**`award-marathoner.png`** — 1:1, transparent

```text
The "Marathoner" award token (spent the most hours at the table): inside the laurel-rimmed gold round token, on a deep burnt-orange enamel ground, a wooden meeple with a tiny sweatband jogging past a tall brass hourglass whose sand has almost all run through. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-on-fire.png`** — 1:1, transparent

```text
The "On Fire" award token (the longest winning streak of the year): inside the laurel-rimmed gold round token, on a deep ember-red enamel ground, a wooden meeple standing at the end of a row of four small gold victory coins, a lively flame of warm orange and gold dancing above its head like a torch. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-social-butterfly.png`** — 1:1, transparent

```text
The "Social Butterfly" award token (shared a table with the most different people): inside the laurel-rimmed gold round token, on a deep rose-pink enamel ground, a wooden meeple with delicate gold-and-jewel butterfly wings, surrounded by a ring of six small meeples in different colours. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-scholar.png`** — 1:1, transparent

```text
The "Scholar" award token (answered the most trainer questions): inside the laurel-rimmed gold round token, on a deep oxford-blue enamel ground, a wooden meeple wearing a tiny square graduation cap, sitting on a neat stack of blank flash cards and holding one up. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-online-ace.png`** — 1:1, transparent

```text
The "Online Ace" award token (won the most games on the site): inside the laurel-rimmed gold round token, on a deep electric-cyan enamel ground, a wooden meeple wearing tiny aviator goggles and a scarf, riding a small vintage brass radio set like a plane, soft cyan rings radiating behind it. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

---

<a id="batch-15"></a>

## Batch 15 · Personality cards I (7)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is the painting on each player-personality card — the role card a member is dealt, like the character card of a board game. Each painting is a small heroic scene whose hero is one wooden meeple dressed or propped for the role, standing in a miniature world built from board-game pieces at the scale of the meeple. Composition: the hero in the middle third, the scene filling the frame edge to edge, a calmer, darker band along the bottom sixth where the story prints the name. Rich jewel colour per personality as given, always under the same warm lamp. Opaque, full-bleed painting, no border, no frame.
```

**`character-giant-slayer.png`** — 3:4 opaque

```text
The Giant Slayer's card painting: a small natural wooden meeple with a tiny red cape and a slingshot stands triumphant on the edge of a game board, while behind it a huge dark stone meeple has toppled over onto its back across the board, scattering dice and cubes; ruby-red and gold light, a sense of an underdog's victory. The scene fills the frame, the hero in the middle third, a calmer dark band along the bottom sixth. Opaque, full-bleed, no border, no text, no lettering, no numbers, no watermark. Portrait composition, 3:4 aspect ratio.
```

**`character-strategist.png`** — 3:4 opaque

```text
The Strategist's card painting: a wooden meeple wearing a tiny general's coat stands at the head of a large war-game map spread across the table, bending over it with a brass compass, rows of coloured cubes marching across the map in precise formations, a chess knight on a hill above them; deep navy and gold light, calm and calculating. The scene fills the frame, the hero in the middle third, a calmer dark band along the bottom sixth. Opaque, full-bleed, no border, no text, no lettering, no numbers, no watermark. Portrait composition, 3:4 aspect ratio.
```

**`character-teacher.png`** — 3:4 opaque

```text
The Teacher's card painting: a wooden meeple with tiny round spectacles stands at a little wooden lectern on which a huge open rulebook rests, its blank pages glowing, a row of small meeples in different colours sitting attentively in front of it on game-box benches; emerald and warm cream light, kind and patient. The scene fills the frame, the hero in the middle third, a calmer dark band along the bottom sixth. Opaque, full-bleed, no border, no text, no lettering, no numbers, no watermark. Portrait composition, 3:4 aspect ratio.
```

**`character-explorer.png`** — 3:4 opaque

```text
The Explorer's card painting: a wooden meeple in a tiny pith helmet and satchel stands on top of a freshly opened game box as if on a cliff, looking out over an unexplored landscape of unpunched cardboard tiles, unopened boxes in shrink-wrap and scattered new components stretching to the horizon; deep teal and gold light, wonder and discovery. The scene fills the frame, the hero in the middle third, a calmer dark band along the bottom sixth. Opaque, full-bleed, no border, no text, no lettering, no numbers, no watermark. Portrait composition, 3:4 aspect ratio.
```

**`character-host.png`** — 3:4 opaque

```text
The Host's card painting: a wooden meeple wearing a tiny apron stands at the open door of a cosy little house built from game boxes, warm light spilling across a doormat, inside a set table with a board game laid out, a steaming kettle and snacks; warm amber and honey light, welcoming. The scene fills the frame, the hero in the middle third, a calmer dark band along the bottom sixth. Opaque, full-bleed, no border, no text, no lettering, no numbers, no watermark. Portrait composition, 3:4 aspect ratio.
```

**`character-iron-regular.png`** — 3:4 opaque

```text
The Iron Regular's card painting: a sturdy wooden meeple cast in dark polished iron sits in its usual chair at a game table, the chair worn into its shape, a long line of game-night lanterns stretching behind it through the dark, one for every night it came, all lit; iron grey, gold and warm light, steadfast and loyal. The scene fills the frame, the hero in the middle third, a calmer dark band along the bottom sixth. Opaque, full-bleed, no border, no text, no lettering, no numbers, no watermark. Portrait composition, 3:4 aspect ratio.
```

**`character-loyalist.png`** — 3:4 opaque

```text
The Loyalist's card painting: a wooden meeple sits contentedly hugging one single, well-loved and slightly battered game box with a blank lid, its corners taped, surrounded by an untouched pile of other shiny new boxes it is ignoring; deep wine-red and gold light, fond and devoted. The scene fills the frame, the hero in the middle third, a calmer dark band along the bottom sixth. Opaque, full-bleed, no border, no text, no lettering, no numbers, no watermark. Portrait composition, 3:4 aspect ratio.
```

---

<a id="batch-16"></a>

## Batch 16 · Personality cards II (7)

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is the painting on each player-personality card — the role card a member is dealt, like the character card of a board game. Each painting is a small heroic scene whose hero is one wooden meeple dressed or propped for the role, standing in a miniature world built from board-game pieces at the scale of the meeple. Composition: the hero in the middle third, the scene filling the frame edge to edge, a calmer, darker band along the bottom sixth where the story prints the name. Rich jewel colour per personality as given, always under the same warm lamp. Opaque, full-bleed painting, no border, no frame.
```

**`character-scholar.png`** — 3:4 opaque

```text
The Scholar's card painting: a wooden meeple in a tiny square graduation cap sits at a miniature reading desk piled high with blank flash cards and an open notebook, a small brass lamp glowing, a globe and a stack of quiz cards beside it, a moon in the window behind; oxford blue and warm gold light, studious and quietly proud. The scene fills the frame, the hero in the middle third, a calmer dark band along the bottom sixth. Opaque, full-bleed, no border, no text, no lettering, no numbers, no watermark. Portrait composition, 3:4 aspect ratio.
```

**`character-night-owl.png`** — 3:4 opaque

```text
The Night Owl's card painting: a wooden meeple with a small brown owl perched on its head sits at a game table late at night under a single lamp, a calendar beside it half filled, the window behind showing a deep starry sky and a thin crescent moon, everything else in the house dark; midnight indigo and warm lamp gold, wide awake. The scene fills the frame, the hero in the middle third, a calmer dark band along the bottom sixth. Opaque, full-bleed, no border, no text, no lettering, no numbers, no watermark. Portrait composition, 3:4 aspect ratio.
```

**`character-social-butterfly.png`** — 3:4 opaque

```text
The Social Butterfly's card painting: a wooden meeple with delicate jewelled butterfly wings flutters above a long game table crowded with meeples of every colour, a garland of tiny lights strung overhead, cards and dice mid-play below; rose pink, gold and warm light, joyful and busy. The scene fills the frame, the hero in the middle third, a calmer dark band along the bottom sixth. Opaque, full-bleed, no border, no text, no lettering, no numbers, no watermark. Portrait composition, 3:4 aspect ratio.
```

**`character-co-op-hero.png`** — 3:4 opaque

```text
The Co-op Hero's card painting: four wooden meeples in different colours stand shoulder to shoulder on a game board, linked arm in arm, facing a looming storm cloud of dark cubes and danger cards rising over the board's edge, the meeple in the centre holding up a small glowing lantern; deep sapphire and gold light, brave and united. The scene fills the frame, the hero in the middle third, a calmer dark band along the bottom sixth. Opaque, full-bleed, no border, no text, no lettering, no numbers, no watermark. Portrait composition, 3:4 aspect ratio.
```

**`character-planner.png`** — 3:4 opaque

```text
The Planner's card painting: a wooden meeple with a tiny pencil tucked behind its head stands beside a big leather-bound desk calendar, its blank day squares neatly ticked in gold, a brass hourglass and a fountain pen on the desk, a tidy row of game boxes lined up behind; forest green and brass light, orderly and dependable. The scene fills the frame, the hero in the middle third, a calmer dark band along the bottom sixth. Opaque, full-bleed, no border, no text, no lettering, no numbers, no watermark. Portrait composition, 3:4 aspect ratio.
```

**`character-online-warrior.png`** — 3:4 opaque

```text
The Online Warrior's card painting: a wooden meeple wearing aviator goggles stands on top of a large vintage brass radio set as if on a ship's bridge, its antenna sending rings of cool cyan light out across a night sky full of tiny glowing chess pieces and cards drifting like constellations; electric cyan, deep navy and gold, adventurous. The scene fills the frame, the hero in the middle third, a calmer dark band along the bottom sixth. Opaque, full-bleed, no border, no text, no lettering, no numbers, no watermark. Portrait composition, 3:4 aspect ratio.
```

**`character-wildcard.png`** — 3:4 opaque

```text
The Wildcard's card painting: a wooden meeple wearing a tiny jester's hat juggles a die, a cube, a card and a coin in a bright arc above its head, standing on a game board whose squares are all different colours, a joker-like playing card floating face-down behind it; a playful mix of jewel colours under warm gold light, impossible to pin down. The scene fills the frame, the hero in the middle third, a calmer dark band along the bottom sixth. Opaque, full-bleed, no border, no text, no lettering, no numbers, no watermark. Portrait composition, 3:4 aspect ratio.
```

## Batch 17 · Award tokens IV — new + redo (5)

One ChatGPT session, so all five match the rest of the award set: the new Psychologist, the three Gemini stand-ins from 2026-12-09 (Curator, First In, Night Owl — busier and more realistic than the set, Curator showed books instead of game boxes) and Always Free (its meeple came out with a huge bent leg in front; the prompt now pins the pose). Paste the setup block (it adds one rule to batch 14's: meeples stay rigid), then the five prompts.

**Setup block** — paste first:

```text
Painterly still-life illustration of real board-game components on a game table at night: semi-realistic painted objects with soft, confident brushwork and crisp, readable silhouettes, like the cover art of a premium hobby board game; solid wooden meeples, cubes and pawns with visible grain and slightly rounded edges, ivory dice, thick linen-finish printed cardboard, cream card stock, dark walnut and deep ink-blue felt; one warm table lamp from the upper left (amber gold #c89b5e) with deep, soft, cool-tinted shadows; tactile, lightly worn and cosy, festive but grown-up, never cartoonish, never glossy plastic, never neon. No people, no hands, no faces of people. No text, no lettering, no numbers, no pips, no symbols on blank faces, no logos, no signature, no watermark. This batch is the group's award tokens: thick round punch-out cardboard tokens, each a prize the story pops out of a punchboard. Every token is the same object: seen straight on, a raised rim of brushed antique gold (#c89b5e) with a laurel-leaf border, a thin sliver of grey-brown cardboard edge (#6b6052) at the lower right, and inside the rim a small painted vignette on a deep jewel-toned enamel ground — the colour given in each prompt — with one clear subject, usually a wooden meeple playing the part, readable at 64 pixels. Each token is centred and fills about 92% of the frame, isolated on a fully transparent background with no cast shadow. Every meeple is the classic rigid, flat-cut wooden game piece of even thickness, with a round head, two short straight arms and two short straight legs side by side; it never bends, crosses or stretches a limb, and no limb is drawn larger or closer to the viewer than the rest of the piece.
```

**`award-psychologist.png`** — 1:1, transparent

```text
The "Psychologist" award token (the best record at a hidden-role game — Werewolf, The Resistance, Blood on the Clocktower): inside the laurel-rimmed gold round token, on a deep plum-violet enamel ground, a wooden meeple standing calmly beside a small velvet armchair with a tiny closed notebook propped against it, its round head turned towards a second wooden meeple across from it; the second meeple holds a little white mask up in front of its head with one short straight arm, and behind it falls a thin crescent of wolf-grey shadow. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-curator.png`** — 1:1, transparent

```text
The "Curator" award token (played the games on their own shelf the most): inside the laurel-rimmed gold round token, on a deep walnut-brown enamel ground, a small walnut shelf of board-game boxes with blank spines, a wooden meeple on a tiny library ladder sliding one box out, a little gold dust glinting. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-early-bird.png`** — 1:1, transparent

```text
The "First In" award token (first to say yes to a night, most often): inside the laurel-rimmed gold round token, on a soft dawn-gold enamel ground, a wooden meeple standing first in front of a closed door, a small brass bell in its arms, a little songbird perched on its head. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-night-owl.png`** — 1:1, transparent

```text
The "Night Owl" award token (most at home on the site after dark): inside the laurel-rimmed gold round token, on a deep midnight-indigo enamel ground with a thin crescent moon and a few stars, a small brown owl perched on the head of a wooden meeple, both looking out wide awake. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```

**`award-always-free.png`** — 1:1, transparent

```text
The "Always Free" award token (marked the most days available): inside the laurel-rimmed gold round token, on a deep sky-blue enamel ground, a small wall calendar with every one of its blank day squares ticked with a tiny gold check mark, and beside it a classic wooden meeple standing upright on both feet, its rounded head turned towards the calendar and one short arm resting on the calendar's edge. The meeple is one rigid flat-cut piece of wood of even thickness, like the real game piece: its two short stubby legs stay straight and side by side under its body, never bent, crossed, kicked forward or enlarged, and no part of it comes towards the viewer. No numbers or words on the calendar. A thick round punch-out token seen straight on, grey-brown cardboard edge at the lower right. Centred, filling about 92% of the frame. Isolated on a fully transparent background, no cast shadow, no text, no lettering, no numbers, no watermark. Square composition, 1:1 aspect ratio.
```
