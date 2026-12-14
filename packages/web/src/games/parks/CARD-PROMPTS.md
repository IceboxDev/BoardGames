# Parks Passion Card Art

10 passion cards — one per `PassionId` (`adventure`, `birdwatching`, `botany`, `collecting`, `forestry`, `kayaking`, `mountaineering`, `rock-climbing`, `swimming`, `wildlife`). At game start each player is dealt two passion options and chooses one in a full-screen overlay. The art is the entire card face — title, descriptive text, and selection chrome are composited by the UI on top of the image.

These illustrations should feel like a coherent set of national-park screenprint posters: each one a single, confident image of the activity (not a literal scene-painting, not a photo, not realism). They will be shown large in the overlay and small as a tag on the player's panel for the rest of the game, so the silhouette and palette must read at both sizes.

> **After generating:** save the PNG at the **File** path below, then run `pnpm --filter @boardgames/web game-images` (the board draws the webp it writes beside the PNG) and `pnpm assets push web` (the PNG is git-ignored; the assets bucket keeps it — docs/assets.md).

---

## Shared Card Art Style Directive

> Topographic screenprinted national-park poster. Bold carved-looking shape masses, engraved contour and stipple linework, heroic simplification with one or two dominant landforms or motifs sweeping across the frame. Limited harmonious earth-and-sky ink palette: dusty pine green, deep forest teal, warm ochre, sandstone orange, rust red, lake blue, glacier blue, sage, cream, muted mustard, soft clay pink. No black-heavy contrast — all darks read as deep teal, deep forest, or rust. Mid-century American park poster romanticism (think WPA / Anderson Design Group / Eyvind Earle hybrid) with modern tabletop graphic clarity. Reverent, calm, wholesome, celebratory mood. Gentle paper grain and subtle screenprint misregistration texture; no photorealism, no airbrush gradients, no harsh black outlines, no digital glow. Composition is wide cinematic landscape — horizon-respecting, layered foreground/midground/background bands, key motifs placed for landscape balance (rule-of-thirds, off-center heroes). No text, no numbers, no card borders, no UI elements. Landscape 16:9 aspect ratio, 1280×720 minimum.

---

## 1. Adventure

**File:** `packages/web/src/games/parks/assets/passions/adventure.png`

> A lone hiker silhouette with backpack and walking staff stands on a stylized rocky promontory in the lower-left third of a wide cinematic frame, gazing out across a sweeping panorama of overlapping ridge silhouettes that recede across the entire width into atmospheric haze on the right. Distant trails wind across the ridges like topographic contour lines made physical. A warm cream and ochre sky with a low sun on the right horizon casts long sage and rust shadows across the layered hills. A single soaring eagle wheels in the upper-right quadrant. Composition is heroic, panoramic, aspirational — the figure is small but anchored on the left against the immensity sweeping right. Topographic screenprinted national-park poster, bold carved shape masses, engraved contour linework, heroic simplification, dusty pine green and warm ochre and rust red and cream palette, no black-heavy contrast, mid-century park poster romanticism, gentle paper grain and screenprint misregistration. No text, no numbers, no card borders, no UI elements. Landscape 16:9 aspect ratio, 1280×720 minimum.

---

## 2. Birdwatching

**File:** `packages/web/src/games/parks/assets/passions/birdwatching.png`

> A stylized songbird — mountain bluebird or western tanager, painted in flat masses of glacier blue, sandstone orange, and cream — perches on a pine bough that arcs in from the upper-left corner across the frame. A pair of vintage brass binoculars rests at the bottom-right edge as a foreground prop, half-cropped, suggesting the unseen observer. Soft sage and pine green pine needles fan along the upper bough with carved contour linework. The right two-thirds of the frame opens onto distant deep-teal pine silhouettes stepping back across the width into a cream and pale-mustard dawn sky. Two or three smaller bird silhouettes wheel in the upper distance for depth. Composition feels patient, observed, and wide. Topographic screenprinted national-park poster, bold carved shape masses, engraved stipple and contour linework, heroic simplification, dusty pine green and glacier blue and sandstone orange and cream palette, no black-heavy contrast, mid-century park poster romanticism, gentle paper grain and screenprint misregistration. No text, no numbers, no card borders, no UI elements. Landscape 16:9 aspect ratio, 1280×720 minimum.

---

## 3. Botany

**File:** `packages/web/src/games/parks/assets/passions/botany.png`

> A botanist figure with a wide-brimmed sun hat and field satchel kneels in the right third of a wide cinematic frame in a sun-drenched alpine wildflower meadow, leaning forward with a brass-edged magnifying glass to examine a stalk of mustard-yellow arrowleaf balsamroot. An open sketchbook with carved botanical-line drawings rests on the grass beside the figure. The meadow rolls across the full width — clusters of dusty-violet and clay-pink lupines on the left, sage and pine-green ferns in the midground, scattered wildflowers and seed pods throughout — each plant rendered as flat carved shape masses with engraved vein and stipple linework. A band of dusty pine green forest steps away across the middle distance, with a single deep-teal conical mountain anchoring the upper-left horizon. The cream sky carries a soft warm-ochre glow and a few flat butterfly silhouettes drifting between flowers. Composition is reverent and patient — a quiet observer at home in the field. Topographic screenprinted national-park poster, bold carved shape masses, engraved botanical contour linework, heroic simplification, sage and dusty pine green and muted mustard and clay pink and cream and warm ochre palette, no black-heavy contrast, mid-century park poster romanticism, gentle paper grain and screenprint misregistration. No text, no numbers, no card borders, no UI elements. Landscape 16:9 aspect ratio, 1280×720 minimum.

---

## 4. Collecting

**File:** `packages/web/src/games/parks/assets/passions/collecting.png`

> The warmly lit interior of a small park ranger cabin at dusk, viewed in a wide cinematic frame. A hiker figure in a rust-red wool jacket sits on the right side at a worn wooden desk by a square window, holding up a glacier-blue feather to inspect by the light of a brass oil lantern. The desk and shelves around them spill across the rest of the frame with carefully curated park souvenirs: a stack of fanned park-pass postcards and a folded topographic map with carved contour lines on the desk's left edge, a ribbon-tied bundle of pinecones and a pressed rust-red maple leaf pinned to the wall, a small brass pine-tree enamel pin and corked vial of golden sand on a shelf, a striped river pebble paperweight. Each object rendered as bold flat shape masses with engraved hatching. Through the cabin window on the right, a wide pine-green forest landscape and a single deep-teal mountain silhouette glow under a cream and clay-pink dusk sky. Warm lantern light pools across the desk, the rest of the cabin in deep teal shadow with carved plank linework. Composition is intimate, devoted, lovingly cluttered. Topographic screenprinted national-park poster, bold carved shape masses, engraved linework and stipple, heroic simplification, warm ochre and rust red and dusty pine green and deep forest teal and glacier blue and cream and muted mustard palette, no black-heavy contrast, mid-century park poster romanticism, gentle paper grain and screenprint misregistration. No text, no numbers, no card borders, no UI elements. Landscape 16:9 aspect ratio, 1280×720 minimum.

---

## 5. Forestry

**File:** `packages/web/src/games/parks/assets/passions/forestry.png`

> A wide cathedral of stylized old-growth conifers — three or four colossal tree trunks anchoring the left and right edges of the frame as bold deep-forest-teal vertical masses, their carved bark-grain hatching running down the sides, framing a luminous open clearing in the center. The canopy compresses the upper third with overlapping triangular sage and pine silhouettes stretched across the width. A small cabin-style ranger silhouette in cream and rust stands in the central clearing holding a young sapling in a burlap-wrapped root ball, dwarfed by the trees on either side. Soft mustard sun-rays angle down between trunks across the whole width. The forest floor is a carved pattern of moss, fallen needles, a curling fern, and a winding path leading into the clearing. Topographic screenprinted national-park poster, bold carved shape masses, engraved bark-grain and needle linework, heroic simplification, deep forest teal and dusty pine green and sage and warm ochre and cream palette, no black-heavy contrast, mid-century park poster romanticism, gentle paper grain and screenprint misregistration. No text, no numbers, no card borders, no UI elements. Landscape 16:9 aspect ratio, 1280×720 minimum.

---

## 6. Kayaking

**File:** `packages/web/src/games/parks/assets/passions/kayaking.png`

> A single kayaker in a sandstone-orange kayak glides across a glass-still alpine lake in the lower-left third of a wide cinematic frame, viewed from a slight elevated angle so concentric carved contour rings spread outward from the paddle across the water. The lake's surface is rendered in flat horizontal bands of lake blue and glacier blue with engraved water-line linework filling most of the frame. A perfect mirror reflection of a chain of two or three conical mountain peaks — deep teal above the waterline, glacier blue below — anchors the center and right of the composition. Distant pines line the far shore as a dusty pine green silhouette band stretching across the width. The sky is washed cream with a low warm-ochre sun on the right horizon. The kayaker is small, peaceful, off-center for landscape balance. Topographic screenprinted national-park poster, bold carved shape masses, engraved water and contour linework, heroic simplification, lake blue and glacier blue and deep forest teal and sandstone orange and cream palette, no black-heavy contrast, mid-century park poster romanticism, gentle paper grain and screenprint misregistration. No text, no numbers, no card borders, no UI elements. Landscape 16:9 aspect ratio, 1280×720 minimum.

---

## 7. Mountaineering

**File:** `packages/web/src/games/parks/assets/passions/mountaineering.png`

> A wide panoramic mountain ridgeline fills the frame — a chain of overlapping snow-capped peaks rendered as confident shape masses, with the dominant colossal summit on the right two-thirds: glacier blue snowfields up top, deep teal exposed rock walls, rust-red sun-warmed faces catching dawn light, sandstone-orange ridgeline. Carved engraved contour lines wrap the slopes like a topographic map across the whole range. A tiny rope-team of three climber silhouettes traverses a high ridge near the dominant summit, dwarfed by the mountain. Foreground is a stylized cornice of cream snow stretched across the lower-left with engraved wind-ripple texture. The sky is a soft mustard-to-clay-pink dawn gradient sweeping across the entire width with no harsh contrast. Composition is reverent, panoramic, monumental. Topographic screenprinted national-park poster, bold carved shape masses, engraved contour linework as map-like topo rings, heroic simplification, glacier blue and deep forest teal and sandstone orange and rust red and cream and muted mustard palette, no black-heavy contrast, mid-century park poster romanticism, gentle paper grain and screenprint misregistration. No text, no numbers, no card borders, no UI elements. Landscape 16:9 aspect ratio, 1280×720 minimum.

---

## 8. Rock Climbing

**File:** `packages/web/src/games/parks/assets/passions/rock-climbing.png`

> A vast sandstone cliff face fills the frame, rendered as massive confident shape masses in warm ochre, sandstone orange, and rust red with carved horizontal strata lines and engraved fracture patterns running across the rock from edge to edge. A single climber silhouette in cream and deep teal clings mid-route on the left third of the frame, one hand reaching for a hold, rope arcing down to a small belayer figure at the bottom-left edge. The cliff dominates the right two-thirds in unbroken stone — a thin band of cream and dusty clay pink sky rides along the top. Two or three stylized swallows wheel near the cliff top on the right. Composition is heroic and wide, emphasizing the horizontal sweep of stone with the climber as the focal anchor. Topographic screenprinted national-park poster, bold carved shape masses, engraved strata and fracture linework, heroic simplification, warm ochre and sandstone orange and rust red and dusty clay pink and deep forest teal palette, no black-heavy contrast, mid-century park poster romanticism, gentle paper grain and screenprint misregistration. No text, no numbers, no card borders, no UI elements. Landscape 16:9 aspect ratio, 1280×720 minimum.

---

## 9. Swimming

**File:** `packages/web/src/games/parks/assets/passions/swimming.png`

> A swimmer's head, shoulders, and one mid-stroke arm rise from the surface of a clear alpine lake in the left third of a wide cinematic frame, viewed from a low water-level angle. The figure is rendered in cream and warm ochre against an immense expanse of layered lake blue and glacier blue water filling the rest of the frame. Carved concentric ripple rings spread outward from the swimmer like topographic contour lines made of water, sweeping across the width. Behind the swimmer along the upper third, a band of dusty pine green forested shore steps away across the lake horizon, with a single stylized conical mountain in deep teal anchoring the right side. Sun glints rendered as flat scattered cream-and-mustard shape marks dance across the water surface. Sky is a warm cream wash above. Composition feels weightless, refreshing, and wide-open. Topographic screenprinted national-park poster, bold carved shape masses, engraved water-ripple and contour linework, heroic simplification, lake blue and glacier blue and dusty pine green and warm ochre and cream and muted mustard palette, no black-heavy contrast, mid-century park poster romanticism, gentle paper grain and screenprint misregistration. No text, no numbers, no card borders, no UI elements. Landscape 16:9 aspect ratio, 1280×720 minimum.

---

## 10. Wildlife

**File:** `packages/web/src/games/parks/assets/passions/wildlife.png`

> A magnificent stylized bull elk stands in profile in the foreground meadow on the right third of a wide cinematic frame, head raised, antlers carved as bold rust-red and ochre shape masses with engraved tine detail. The elk's body is rendered in warm ochre and sandstone orange flat masses with carved muscle and fur-grain linework. A meadow of sage and dusty pine green grasses with stipple texture rolls back across the full width to a band of teal forest along the far horizon. A small stylized red fox sits half-hidden at the meadow's edge in the center, and two distant deer silhouettes graze in the middle-left ground — a quiet menagerie observed at dawn, spread across the panorama. The sky is a warm cream and clay-pink wash with a single soaring hawk in the upper-left. Composition reverent, the elk monumental on the right, balanced by the smaller animals across the width. Topographic screenprinted national-park poster, bold carved shape masses, engraved fur-grain and meadow stipple linework, heroic simplification, warm ochre and sandstone orange and rust red and dusty pine green and sage and clay pink and cream palette, no black-heavy contrast, mid-century park poster romanticism, gentle paper grain and screenprint misregistration. No text, no numbers, no card borders, no UI elements. Landscape 16:9 aspect ratio, 1280×720 minimum.
