import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { hexToRgb, rgbToHsl } from "./ramp";
import {
  CALENDAR_EXTRA_VARS,
  calendarExtras,
  deriveSemanticTokens,
  inkForAccent,
  relativeLuminance,
  SEMANTIC_TOKENS,
  SEMANTIC_VAR_NAMES,
  strongInk,
} from "./semantic";

const REFERENCE_ACCENT = "#6366f1";
const REFERENCE_NEON_PURPLE = "#a855f7";

function hueOf(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHsl(r, g, b).h;
}

/** An `#rrggbb` at a given hue, for sweeping the wheel. */
function hslHex(h: number, sat: number, light: number): string {
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = light - c / 2;
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  const to2 = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${to2(r)}${to2(g)}${to2(b)}`;
}

/** Shortest distance between two hues, 0..180. */
function hueGap(a: string, b: string): number {
  const d = Math.abs(hueOf(a) - hueOf(b)) % 360;
  return d > 180 ? 360 - d : d;
}

// vitest runs with cwd = packages/web (same assumption as
// pages/theme-preview-fixtures.test.ts).
function readIndexCss(): string {
  return readFileSync(join(process.cwd(), "src", "index.css"), "utf8");
}

describe("semantic token derivation", () => {
  // THE load-bearing property. Every token shifts by the accent's DISTANCE
  // from the reference indigo, so the reference accent must be a fixed point
  // — otherwise shipping this module would have recolored Classic.
  it("returns the stock values untouched for the reference accent", () => {
    const derived = deriveSemanticTokens(REFERENCE_ACCENT);
    for (const [name, spec] of Object.entries(SEMANTIC_TOKENS)) {
      expect(derived[name], name).toBe(spec.stock);
    }
  });

  // The stock values only ARE the shipped look while index.css agrees with
  // them; a token edited in one file and not the other would make Classic
  // jump the moment any other theme was applied and then cleared.
  it("pins every stock value to the declaration in index.css", () => {
    const css = readIndexCss();
    let checked = 0;
    for (const [name, spec] of Object.entries(SEMANTIC_TOKENS)) {
      const declared = css.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]?.trim();
      expect(declared, `${name} should be declared in index.css`).toBe(spec.stock);
      checked += 1;
    }
    // Guard the guard: a broken regex must not silently check nothing.
    expect(checked).toBe(SEMANTIC_VAR_NAMES.length);
    expect(checked).toBeGreaterThan(10);
  });

  it("moves every token once the accent moves", () => {
    const derived = deriveSemanticTokens("#ec407a"); // a pink with no hand-tuned palette
    for (const [name, spec] of Object.entries(SEMANTIC_TOKENS)) {
      expect(derived[name], name).not.toBe(spec.stock);
    }
  });

  it("emits a valid hex for every token across wildly different accents", () => {
    for (const accent of ["#00ff88", "#e91e7a", "#f59e0b", "#5b8fd6", "#000000", "#ffffff"]) {
      const derived = deriveSemanticTokens(accent);
      for (const name of SEMANTIC_VAR_NAMES) {
        expect(derived[name], `${accent} ${name}`).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  // The admin coverage pie paints "can" (accent-400) and "maybe"
  // (--color-warn) as touching slices of one 14px disc. On an amber accent
  // those used to be the same yellow and the pie read as a solid blob.
  it("keeps the warn family clear of the accent hue on a warm accent", () => {
    for (const accent of ["#f59e0b", "#fbbf24", "#eab308", "#facc15"]) {
      const { "--color-warn": warn } = deriveSemanticTokens(accent);
      expect(hueGap(warn, accent), `warn vs ${accent}`).toBeGreaterThanOrEqual(29);
    }
  });

  it("keeps the ok family clear of the accent hue on a green accent", () => {
    for (const accent of ["#00ff88", "#10b981", "#34d399"]) {
      const { "--color-ok": ok } = deriveSemanticTokens(accent);
      expect(hueGap(ok, accent), `ok vs ${accent}`).toBeGreaterThanOrEqual(29);
    }
  });

  // A group rotates as one unit, so the nudge above can't split a family
  // across the wheel — "maybe" and its gold partner must stay neighbours.
  it("rotates a nudged group as a unit", () => {
    const stockGap = hueGap(
      SEMANTIC_TOKENS["--color-warn"].stock,
      SEMANTIC_TOKENS["--color-warn-gold"].stock,
    );
    const d = deriveSemanticTokens("#fbbf24");
    // Tolerance is 8-bit rounding, not slack: hue read back off a quantized
    // hex drifts a few tenths of a degree. A group that failed to rotate
    // together would be tens of degrees out.
    expect(hueGap(d["--color-warn"], d["--color-warn-gold"])).toBeCloseTo(stockGap, 0);
  });

  // ── The warm band ─────────────────────────────────────────────────────
  // An amber accent (hue 38) used to rotate the flame +56° into chartreuse
  // and paint the calendar vomit-green. Fire is physical: it may take the
  // theme's cast but never leaves red→orange→gold.
  const HEAT_TOKENS = Object.keys(SEMANTIC_TOKENS).filter((n) => n.startsWith("--color-heat"));

  function isWarm(hex: string): boolean {
    const h = hueOf(hex);
    // The heat band, 0°→62°.
    return h <= 63 || h >= 359;
  }

  const WARN_TOKENS = Object.keys(SEMANTIC_TOKENS).filter((n) => n.startsWith("--color-warn"));

  function isCaution(hex: string): boolean {
    const h = hueOf(hex);
    // The warn band, 8°→70°.
    return h >= 7 && h <= 71;
  }

  it("keeps every warn token in the caution band for every accent", () => {
    for (let hue = 0; hue < 360; hue += 5) {
      const accent = hslHex(hue, 0.8, 0.55);
      const derived = deriveSemanticTokens(accent);
      for (const name of WARN_TOKENS) {
        expect(isCaution(derived[name]), `${name} at accent hue ${hue} = ${derived[name]}`).toBe(
          true,
        );
      }
    }
  });

  it("never lets the caution mark collapse onto the accent", () => {
    for (let hue = 0; hue < 360; hue += 5) {
      const accent = hslHex(hue, 0.8, 0.55);
      const { "--color-warn": warn } = deriveSemanticTokens(accent);
      expect(hueGap(warn, accent), `warn vs accent hue ${hue}`).toBeGreaterThanOrEqual(25);
    }
  });

  it("keeps every heat token warm for every accent on the wheel", () => {
    for (let hue = 0; hue < 360; hue += 5) {
      const accent = hslHex(hue, 0.8, 0.55);
      const derived = deriveSemanticTokens(accent);
      for (const name of HEAT_TOKENS) {
        expect(isWarm(derived[name]), `${name} at accent hue ${hue} = ${derived[name]}`).toBe(true);
      }
    }
  });

  it("never lets the flame collapse onto the accent", () => {
    for (let hue = 0; hue < 360; hue += 5) {
      const accent = hslHex(hue, 0.8, 0.55);
      const { "--color-heat": heat } = deriveSemanticTokens(accent);
      expect(hueGap(heat, accent), `heat vs accent hue ${hue}`).toBeGreaterThanOrEqual(25);
    }
  });

  // The reported bug: `sealed` tracks the accent 1:1, so a WARM accent made
  // the locked-in night warm too — and the flame beside it was the same
  // yellow-green. The two states must stay tellable apart at every accent.
  it("keeps fire and sealed nights distinguishable at every accent", () => {
    for (let hue = 0; hue < 360; hue += 5) {
      const accent = hslHex(hue, 0.8, 0.55);
      const d = deriveSemanticTokens(accent);
      expect(
        hueGap(d["--color-heat"], d["--color-sealed-base"]),
        `heat vs sealed at accent hue ${hue}`,
      ).toBeGreaterThanOrEqual(25);
    }
  });

  // Sealed nights ARE the accent family in Classic (indigo/violet), so the
  // family's BASE tracks the accent 1:1 — a Sakura calendar must not keep an
  // indigo locked cell.
  it("tracks the accent 1:1 for the sealed-night base", () => {
    const accent = "#ec407a";
    const rotation = hueOf(accent) - hueOf(REFERENCE_ACCENT);
    const derived = deriveSemanticTokens(accent);
    const moved =
      hueOf(derived["--color-sealed-base"]) - hueOf(SEMANTIC_TOKENS["--color-sealed-base"].stock);
    expect(moved).toBeCloseTo(rotation, 0);
  });

  // …but the trio's 19° spread does NOT survive the trip. Rotated intact onto
  // a gold accent it put the middle stop in yellow-green while its neighbours
  // went gold — the puke-green locked-in cell. It must collapse onto one hue.
  it("collapses the sealed trio onto one hue as the accent travels", () => {
    const spreadFor = (accent: string) => {
      const d = deriveSemanticTokens(accent);
      return hueGap(d["--color-sealed-base"], d["--color-sealed-mid"]);
    };
    const stockSpread = hueGap(
      SEMANTIC_TOKENS["--color-sealed-base"].stock,
      SEMANTIC_TOKENS["--color-sealed-mid"].stock,
    );
    // Untouched at the reference accent…
    expect(spreadFor(REFERENCE_ACCENT)).toBeCloseTo(stockSpread, 0);
    // …and well under half of it on a gold accent, the reported case.
    expect(spreadFor("#c89b5e")).toBeLessThan(stockSpread / 2);
  });

  // "Darker gold, not puke green": on a far-travelled accent the sealed family
  // must end up deeper than stock, not merely re-hued.
  it("deepens the sealed family on a far-travelled accent", () => {
    const lightnessOf = (hex: string) => {
      const { r, g, b } = hexToRgb(hex);
      return rgbToHsl(r, g, b).l;
    };
    const d = deriveSemanticTokens("#c89b5e");
    for (const name of ["--color-sealed-base", "--color-sealed-mid", "--color-sealed-edge"]) {
      expect(lightnessOf(d[name]), name).toBeLessThan(lightnessOf(SEMANTIC_TOKENS[name].stock));
    }
  });

  // "Less attacking red, more ember": the flame gives up saturation the
  // further the palette travels from the stock indigo.
  it("banks the flame's saturation on a far-travelled accent", () => {
    const satOf = (hex: string) => {
      const { r, g, b } = hexToRgb(hex);
      return rgbToHsl(r, g, b).s;
    };
    const d = deriveSemanticTokens("#c89b5e");
    expect(satOf(d["--color-heat"])).toBeLessThan(satOf(SEMANTIC_TOKENS["--color-heat"].stock));
  });
});

describe("ink on an accent fill", () => {
  it("keeps white on the stock indigo", () => {
    expect(inkForAccent(REFERENCE_ACCENT, REFERENCE_NEON_PURPLE)).toBe("#ffffff");
  });

  // The reported case: Terminal's neon mint made white button text vanish.
  it("flips to dark ink on a bright accent", () => {
    expect(inkForAccent("#00ff88", "#00ff88")).toBe("#0b0d12");
    expect(inkForAccent("#facc15", "#fde047")).toBe("#0b0d12");
  });

  it("orders luminance the way the eye does", () => {
    expect(relativeLuminance("#ffffff")).toBeCloseTo(1, 5);
    expect(relativeLuminance("#000000")).toBeCloseTo(0, 5);
    expect(relativeLuminance("#00ff88")).toBeGreaterThan(relativeLuminance("#6366f1"));
  });
});

describe("strongest ink on the surface (--color-fg-strong)", () => {
  // Every shipped ramp is dark-on-light-ink, so `fg-strong` must be the exact
  // white the `text-white` headings used before the token existed — Classic
  // stays byte-identical.
  it("is pure white for the stock and every dark preset's primary ink", () => {
    for (const fgPrimary of ["#e2e6ee", "#f2ede4", "#d8dee9", "#c0f0d0"]) {
      expect(strongInk(fgPrimary), fgPrimary).toBe("#ffffff");
    }
  });

  it("flips to pure black for a light ramp's dark primary ink", () => {
    for (const fgPrimary of ["#1a1a1a", "#0b0d12", "#333333"]) {
      expect(strongInk(fgPrimary), fgPrimary).toBe("#000000");
    }
  });

  // index.css must ship the stock value the Classic path falls back to.
  it("matches the stock declaration in index.css", () => {
    const css = readIndexCss();
    const declared = css.match(/--color-fg-strong:\s*([^;]+);/)?.[1]?.trim();
    expect(declared).toBe(strongInk("#e2e6ee"));
  });
});

// Sakura's calendar is designed, not derived (2026-12-14): see HAND_TUNED.
describe("hand-tuned palettes", () => {
  const SAKURA = "#e91e7a";

  it("gives Sakura's accent its own value for every semantic token", () => {
    const tuned = deriveSemanticTokens(SAKURA);
    expect(Object.keys(tuned).sort()).toEqual([...SEMANTIC_VAR_NAMES].sort());
    for (const name of SEMANTIC_VAR_NAMES) expect(tuned[name], name).toMatch(/^#[0-9a-f]{6}$/);
    // The derived set clamps "maybe" to lime — the reason this palette exists.
    expect(tuned["--color-warn"]).toBe("#e9cf98");
    expect(deriveSemanticTokens(SAKURA.toUpperCase())).toEqual(tuned);
  });

  it("keeps maybe and connected clear of the pink accent", () => {
    const tuned = deriveSemanticTokens(SAKURA);
    for (const name of ["--color-warn", "--color-ok"]) {
      expect(hueGap(tuned[name], SAKURA), name).toBeGreaterThanOrEqual(30);
    }
  });

  it("paints the can-day wash only for a hand-tuned accent", () => {
    const extras = calendarExtras(SAKURA);
    expect(Object.keys(extras).sort()).toEqual([...CALENDAR_EXTRA_VARS].sort());
    for (const value of Object.values(extras)) expect(value).toMatch(/^linear-gradient\(/);
    expect(calendarExtras(REFERENCE_ACCENT)).toEqual({});
    expect(calendarExtras("#ec407a")).toEqual({});
  });
});
