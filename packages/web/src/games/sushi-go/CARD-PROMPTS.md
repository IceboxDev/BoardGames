# Sushi Go! Card Art

12 card illustrations (one per card type) used across the 108-card deck. Each card type shares a single illustration. The style matches the original Sushi Go! game by Gamewright — cute, kawaii-inspired cartoon food characters with personality, bold outlines, and cheerful saturated colors. Not realistic food photography.

The UI composites the card border, type label, scoring text, and maki/point indicators on top of these illustrations — the prompts generate **only the character art**.

> **After generating:** save the PNG at the **File** path below, then run `pnpm --filter @boardgames/web game-images` (the board draws the webp it writes beside the PNG) and `pnpm assets push web` (the PNG is git-ignored; the assets bucket keeps it — docs/assets.md).

---

## Shared Card Art Style Directive

> Kawaii-style cartoon illustration of a Japanese food character with a cute anthropomorphic face (small dot eyes, tiny smile, rosy cheeks). Bold clean outlines, flat color fills with soft cel-shading. The character is centered on a solid color background with a subtle radial gradient (lighter in the center, slightly darker at edges). The mood is cheerful and playful, like a children's card game. Inspired by the original Sushi Go! art style by Nan Rangsima — rounded, friendly shapes with exaggerated proportions. No text, no numbers, no card borders, no UI elements. Portrait 2:3 aspect ratio, 512×768 minimum.

---

## 1. Tempura

**File:** `packages/web/src/games/sushi-go/assets/cards/tempura.png`
**Background color:** warm amber `#f5a623`

> A pair of golden-battered shrimp tempura pieces standing upright, their tails curling cheerfully. The shrimp have cute kawaii faces — tiny dot eyes, small happy smiles, and rosy pink cheeks. The batter is crispy and golden with a warm glow. Light steam wisps curl upward. One shrimp leans playfully against the other. Warm amber background with a soft radial gradient. Kawaii-style cartoon illustration with bold clean outlines, flat color fills with soft cel-shading. Rounded, friendly shapes. No text, no numbers, no card borders, no UI elements. Portrait 2:3 aspect ratio, 512×768 minimum.

---

## 2. Sashimi

**File:** `packages/web/src/games/sushi-go/assets/cards/sashimi.png`
**Background color:** cool emerald `#2ecc71`

> A neat slice of fresh salmon sashimi with a cute kawaii face — tiny sparkling dot eyes, a small contented smile, and rosy cheeks. The fish slice is thick and glistening, showing the characteristic salmon-pink color with delicate white fat lines. It sits proudly on a tiny shiso leaf. A small decorative daikon radish garnish sits beside it. Cool emerald-green background with a soft radial gradient. Kawaii-style cartoon illustration with bold clean outlines, flat color fills with soft cel-shading. Rounded, friendly shapes. No text, no numbers, no card borders, no UI elements. Portrait 2:3 aspect ratio, 512×768 minimum.

---

## 3. Dumpling

**File:** `packages/web/src/games/sushi-go/assets/cards/dumpling.png`
**Background color:** soft yellow `#f7dc6f`

> A plump steamed gyoza dumpling with a cute kawaii face — tiny happy dot eyes, a small open-mouthed smile showing excitement, and rosy cheeks. The dumpling has characteristic pleated crimped edges along the top, its wrapper slightly translucent showing a hint of filling inside. Tiny puffs of steam rise from the top. It sits on a small bamboo steamer mat. Soft warm yellow background with a radial gradient. Kawaii-style cartoon illustration with bold clean outlines, flat color fills with soft cel-shading. Rounded, friendly shapes. No text, no numbers, no card borders, no UI elements. Portrait 2:3 aspect ratio, 512×768 minimum.

---

## 4. Maki Roll (x1)

**File:** `packages/web/src/games/sushi-go/assets/cards/maki-1.png`
**Background color:** bold red `#e74c3c`

> A single maki sushi roll piece seen from above, showing the nori seaweed wrap, white rice ring, and colorful filling in the center. The roll has a cute kawaii face on the top — tiny dot eyes, a small cheerful smile, and rosy cheeks. One small decorative maki roll symbol (a red circle) floats above its head like a thought bubble. Bold red background with a soft radial gradient. Kawaii-style cartoon illustration with bold clean outlines, flat color fills with soft cel-shading. Rounded, friendly shapes. No text, no numbers, no card borders, no UI elements. Portrait 2:3 aspect ratio, 512×768 minimum.

---

## 5. Maki Roll (x2)

**File:** `packages/web/src/games/sushi-go/assets/cards/maki-2.png`
**Background color:** bold red `#e74c3c`

> Two maki sushi roll pieces stacked playfully, seen from a slight angle showing the nori seaweed wrap, white rice ring, and salmon-pink filling. Both rolls have cute kawaii faces — tiny dot eyes, small cheerful smiles, and rosy cheeks. Two small decorative maki roll symbols (red circles) float above them. Bold red background with a soft radial gradient. Kawaii-style cartoon illustration with bold clean outlines, flat color fills with soft cel-shading. Rounded, friendly shapes. No text, no numbers, no card borders, no UI elements. Portrait 2:3 aspect ratio, 512×768 minimum.

---

## 6. Maki Roll (x3)

**File:** `packages/web/src/games/sushi-go/assets/cards/maki-3.png`
**Background color:** bold red `#e74c3c`

> Three maki sushi roll pieces arranged in a cheerful pyramid — two on the bottom, one balanced on top. Each shows the nori seaweed wrap, white rice, and colorful filling. All three rolls have cute kawaii faces — tiny dot eyes, small excited smiles, and rosy cheeks. Three small decorative maki roll symbols (red circles) float above the pyramid. Bold red background with a soft radial gradient. Kawaii-style cartoon illustration with bold clean outlines, flat color fills with soft cel-shading. Rounded, friendly shapes. No text, no numbers, no card borders, no UI elements. Portrait 2:3 aspect ratio, 512×768 minimum.

---

## 7. Salmon Nigiri

**File:** `packages/web/src/games/sushi-go/assets/cards/salmon-nigiri.png`
**Background color:** warm rose `#f1948a`

> A piece of salmon nigiri sushi — a thick, glistening salmon-pink fish slice draped over a mound of white rice. The salmon has a cute kawaii face on its surface — tiny dot eyes, a small relaxed smile, and rosy cheeks. The fish hangs slightly over the edges of the rice in a cozy, contented pose. A thin nori belt wraps around the middle. Warm rose-pink background with a soft radial gradient. Kawaii-style cartoon illustration with bold clean outlines, flat color fills with soft cel-shading. Rounded, friendly shapes. No text, no numbers, no card borders, no UI elements. Portrait 2:3 aspect ratio, 512×768 minimum.

---

## 8. Squid Nigiri

**File:** `packages/web/src/games/sushi-go/assets/cards/squid-nigiri.png`
**Background color:** soft purple `#bb8fce`

> A piece of squid nigiri sushi — a glossy, pale purple-white squid slice draped elegantly over a mound of white rice. The squid has a cute kawaii face — tiny dot eyes with a slightly mischievous expression, a small smirk-smile, and rosy cheeks. The squid slice has characteristic cross-hatch scoring marks. A thin nori belt wraps around the middle. Soft purple background with a radial gradient. Kawaii-style cartoon illustration with bold clean outlines, flat color fills with soft cel-shading. Rounded, friendly shapes. No text, no numbers, no card borders, no UI elements. Portrait 2:3 aspect ratio, 512×768 minimum.

---

## 9. Egg Nigiri

**File:** `packages/web/src/games/sushi-go/assets/cards/egg-nigiri.png`
**Background color:** warm golden `#f9e79f`

> A piece of egg nigiri sushi — a bright golden-yellow tamagoyaki (sweet egg omelette) rectangle sitting on a mound of white rice, held in place by a dark nori seaweed belt. The egg has a cute kawaii face — tiny dot eyes, a sweet sleepy smile, and rosy cheeks. The tamagoyaki has subtle layered texture showing the rolled omelette layers. Warm golden-yellow background with a soft radial gradient. Kawaii-style cartoon illustration with bold clean outlines, flat color fills with soft cel-shading. Rounded, friendly shapes. No text, no numbers, no card borders, no UI elements. Portrait 2:3 aspect ratio, 512×768 minimum.

---

## 10. Pudding

**File:** `packages/web/src/games/sushi-go/assets/cards/pudding.png`
**Background color:** soft pink `#f5b7b1`

> A wobbly Japanese custard pudding (purin) on a small white plate — a golden caramel-topped dome of cream-colored custard with rich brown caramel sauce dripping down the sides. The pudding has a cute kawaii face — tiny dot eyes with a dreamy expression, a small blissful smile, and rosy cheeks. The pudding jiggles slightly, its shape pleasantly rounded and wobbly. A small cherry sits on top. Soft pink background with a radial gradient. Kawaii-style cartoon illustration with bold clean outlines, flat color fills with soft cel-shading. Rounded, friendly shapes. No text, no numbers, no card borders, no UI elements. Portrait 2:3 aspect ratio, 512×768 minimum.

---

## 11. Wasabi

**File:** `packages/web/src/games/sushi-go/assets/cards/wasabi.png`
**Background color:** vivid green `#58d68d`

> A small mound of bright green wasabi paste on a tiny leaf-shaped ceramic dish. The wasabi mound has a cute kawaii face — tiny dot eyes squinting with intensity, a small determined grin, and flushed red cheeks suggesting spiciness. A few tiny sparkle marks and heat-wave lines radiate from the mound to suggest its fiery nature. Vivid green background with a soft radial gradient. Kawaii-style cartoon illustration with bold clean outlines, flat color fills with soft cel-shading. Rounded, friendly shapes. No text, no numbers, no card borders, no UI elements. Portrait 2:3 aspect ratio, 512×768 minimum.

---

## 12. Chopsticks

**File:** `packages/web/src/games/sushi-go/assets/cards/chopsticks.png`
**Background color:** cool grey-blue `#aeb6bf`

> A pair of wooden chopsticks crossed in an X shape, resting on a small ceramic chopstick rest. The chopsticks have cute kawaii faces near their tips — tiny dot eyes and small friendly smiles, as if they are a cheerful duo. The wood grain has a warm natural tone. A few small decorative sparkle marks suggest they are ready for action. The chopstick rest is a simple ceramic pillow shape. Cool grey-blue background with a soft radial gradient. Kawaii-style cartoon illustration with bold clean outlines, flat color fills with soft cel-shading. Rounded, friendly shapes. No text, no numbers, no card borders, no UI elements. Portrait 2:3 aspect ratio, 512×768 minimum.
