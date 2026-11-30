import { MatchOutcomeSchema, SCENARIO_MAX } from "@boardgames/core/protocol";
import { describe, expect, it } from "vitest";
import {
  composeAxes,
  defaultVariantValue,
  joinMultiVariant,
  parseAxes,
  parseMultiVariant,
  variantAxes,
  variantConfigForSlug,
  variantSlugs,
} from "./match-variants";

describe("variantConfigForSlug", () => {
  it("returns null for null or unknown slug", () => {
    expect(variantConfigForSlug(null)).toBeNull();
    expect(variantConfigForSlug("not-a-real-game")).toBeNull();
  });

  it("returns the Codenames language config (single-select, English/German)", () => {
    const config = variantConfigForSlug("codenames");
    expect(config?.label).toBe("Language");
    expect(config?.mode).toBe("single");
    expect(config?.options.map((o) => o.value)).toEqual(["English", "German"]);
  });

  it("records Azul's wall side and Wingspan's goal-board side, book default first", () => {
    expect(variantConfigForSlug("azul")?.options.map((o) => o.value)).toEqual([
      "Standard",
      "Gray wall",
    ]);
    expect(defaultVariantValue("azul")).toBe("Standard");
    expect(variantConfigForSlug("wingspan")?.options.map((o) => o.value)).toEqual([
      "Green goals",
      "Blue goals",
    ]);
    expect(defaultVariantValue("wingspan")).toBe("Green goals");
  });

  it("returns the 7 Wonders edition config (multi-select)", () => {
    const config = variantConfigForSlug("7-wonders");
    expect(config?.mode).toBe("multi");
    expect(config?.default).toBe("Base");
    expect(config?.options.map((o) => o.value)).toEqual([
      "Base",
      "Leaders",
      "Cities",
      "Armada",
      "Edifice",
    ]);
  });

  it("lists Bomb Busters missions by number, #1 first, within the wire's scenario limit", () => {
    const config = variantConfigForSlug("bomb-busters");
    expect(config?.label).toBe("Mission");
    expect(config?.options).toHaveLength(19);
    expect(defaultVariantValue("bomb-busters")).toBe("#1 Training, Day 1");
    for (const o of config?.options ?? []) expect(o.value.length).toBeLessThanOrEqual(64);
  });

  it("offers Dobble Connect's two modes, Speed first", () => {
    const config = variantConfigForSlug("dobble-connect");
    expect(config?.options.map((o) => o.value)).toEqual(["Speed", "Standard"]);
    expect(defaultVariantValue("dobble-connect")).toBe("Speed");
  });

  // Publish or Perish: base game plus three expansion packs, recorded like
  // 7 Wonders — the base is pre-checked, expansions are opt-in.
  it("returns the Publish or Perish edition config (multi, Base pre-checked)", () => {
    const config = variantConfigForSlug("publish-or-perish");
    expect(config?.label).toBe("Edition");
    expect(config?.mode).toBe("multi");
    expect(config?.default).toBe("Base");
    expect(config?.options.map((o) => o.value)).toEqual([
      "Base",
      "Reviewer 2",
      "Academic Sh*tpost",
      "Midterm Grading",
    ]);
  });

  // The stored scenario is one string capped at SCENARIO_MAX characters on the wire
  // (`MatchOutcomeSchema`), so a multi-select must fit even when every option
  // is ticked — otherwise the record modal would reject a full selection.
  it("every multi-select's full selection fits the wire's scenario limit", () => {
    for (const slug of variantSlugs()) {
      const config = variantConfigForSlug(slug);
      if (config?.mode !== "multi") continue;
      const scenario = joinMultiVariant(
        config.options.map((o) => o.value),
        config.options,
      );
      const parsed = MatchOutcomeSchema.safeParse({
        kind: "free-for-all",
        players: [
          { userId: "u1", displayName: "A", score: 1 },
          { userId: "u2", displayName: "B", score: 0 },
        ],
        scenario,
      });
      expect(parsed.success, `${slug}: "${scenario}"`).toBe(true);
    }
  });

  it("returns the Unstable Unicorns boxes config (multi, Base pre-checked)", () => {
    const config = variantConfigForSlug("unstable-unicorns");
    expect(config?.mode).toBe("multi");
    expect(config?.default).toBe("Base");
    expect(config?.options.map((o) => o.value)).toEqual([
      "Base",
      "NSFW",
      "Dragons",
      "Apocalypse",
      "Sprinkles",
      "Chaos",
      "Legend",
    ]);
  });

  it("returns the Phase 10 ruleset config (single, five variants)", () => {
    const config = variantConfigForSlug("phase-10");
    expect(config?.mode).toBe("single");
    expect(config?.options.length).toBe(5);
  });

  // Villainous: each box is its own catalog game, but villains get mixed
  // across boxes, so both slugs share a "Boxes in play" multiselect that
  // pre-checks the slug's own box.
  it("returns the Villainous boxes config (multi, own box pre-checked)", () => {
    const base = variantConfigForSlug("villainous");
    expect(base?.label).toBe("Boxes in play");
    expect(base?.mode).toBe("multi");
    expect(base?.options.map((o) => o.value)).toEqual([
      "Introduction to Evil",
      "The Worst Takes It All",
    ]);
    expect(base?.default).toBe("The Worst Takes It All");
    expect(variantConfigForSlug("villainous-introduction-to-evil")?.default).toBe(
      "Introduction to Evil",
    );
  });

  it("returns the Intarsia side config (single, Standard/Pro)", () => {
    const config = variantConfigForSlug("intarsia");
    expect(config?.label).toBe("Side");
    expect(config?.mode).toBe("single");
    expect(config?.options.map((o) => o.value)).toEqual(["Standard", "Pro"]);
  });

  it("returns the Not Enough Mana alcohol config (multi, no default)", () => {
    const config = variantConfigForSlug("not-enough-mana");
    expect(config?.label).toBe("Alcohol in play");
    expect(config?.mode).toBe("multi");
    expect(config?.options.map((o) => o.value)).toEqual(["Limoncello", "Soju"]);
    expect(config?.default).toBeUndefined();
  });

  it("returns the Dungeon Mayhem sets config (multi-select, three sets)", () => {
    const config = variantConfigForSlug("dungeon-mayhem");
    expect(config?.label).toBe("Sets in play");
    expect(config?.mode).toBe("multi");
    expect(config?.options.map((o) => o.value)).toEqual([
      "Standard",
      "Battle for Baldur's Gate",
      "Monster Madness",
    ]);
  });

  it("returns the Lovecraft Letter edition config (fixed Standard)", () => {
    const config = variantConfigForSlug("lovecraft-letter");
    expect(config?.label).toBe("Edition");
    expect(config?.fixed).toBe(true);
    expect(config?.options.map((o) => o.value)).toEqual(["Standard"]);
  });

  it("returns the Just One mode config (single, Standard / Discardless)", () => {
    const config = variantConfigForSlug("just-one");
    expect(config?.label).toBe("Mode");
    expect(config?.mode).toBe("single");
    expect(config?.options.map((o) => o.value)).toEqual(["Standard", "Discardless"]);
  });

  it("returns the Captain Sonar mode config (single, Real-time / Turn-based)", () => {
    const config = variantConfigForSlug("captain-sonar");
    expect(config?.label).toBe("Mode");
    expect(config?.mode).toBe("single");
    expect(config?.options.map((o) => o.value)).toEqual(["Real-time", "Turn-based"]);
  });

  it("returns the Resistance edition config (single, Standard / The Plot Thickens)", () => {
    const config = variantConfigForSlug("the-resistance");
    expect(config?.label).toBe("Edition");
    expect(config?.mode).toBe("single");
    expect(config?.options.map((o) => o.value)).toEqual(["Standard", "The Plot Thickens"]);
  });

  it("records The Hunger's mode and Carnegie's project-tab sides, book default first", () => {
    expect(variantConfigForSlug("the-hunger")?.options.map((o) => o.value)).toEqual([
      "Elder Mode",
      "Rookie Mode",
    ]);
    expect(variantConfigForSlug("carnegie")?.options.map((o) => o.value)).toEqual([
      "Free choice",
      "A only",
    ]);
  });

  it("records FlipToons' and Questline's boxes (multi, base pre-checked)", () => {
    const flip = variantConfigForSlug("fliptoons");
    expect(flip?.mode).toBe("multi");
    expect(flip?.options.map((o) => o.value)).toEqual([
      "Season 1",
      "Season 2",
      "Big Button",
      "Big Button 2",
    ]);
    expect(defaultVariantValue("fliptoons")).toBe("Season 1");
    expect(variantConfigForSlug("questline")?.options.map((o) => o.value)).toEqual([
      "Base",
      "Solstice",
    ]);
    expect(defaultVariantValue("questline")).toBe("Base");
  });
});

describe("defaultVariantValue", () => {
  it("returns undefined for a game with no variants", () => {
    expect(defaultVariantValue(null)).toBeUndefined();
    expect(defaultVariantValue("not-a-real-game")).toBeUndefined();
  });

  it("single-select games default to their first option", () => {
    expect(defaultVariantValue("the-resistance")).toBe("Standard");
    expect(defaultVariantValue("wavelength")).toBe("Standard");
    expect(defaultVariantValue("codenames")).toBe("English");
    expect(defaultVariantValue("just-one")).toBe("Standard");
    expect(defaultVariantValue("captain-sonar")).toBe("Real-time");
    expect(defaultVariantValue("intarsia")).toBe("Standard");
  });

  it("fixed single-option games default to that option", () => {
    expect(defaultVariantValue("bandit")).toBe("Standard");
    expect(defaultVariantValue("lovecraft-letter")).toBe("Standard");
  });

  it("multi-select games default only to a declared base, else undefined", () => {
    expect(defaultVariantValue("7-wonders")).toBe("Base");
    expect(defaultVariantValue("publish-or-perish")).toBe("Base");
    expect(defaultVariantValue("dungeon-mayhem")).toBe("Standard");
    expect(defaultVariantValue("exploding-kittens")).toBeUndefined();
    expect(defaultVariantValue("not-enough-mana")).toBeUndefined();
    expect(defaultVariantValue("villainous")).toBe("The Worst Takes It All");
    expect(defaultVariantValue("villainous-introduction-to-evil")).toBe("Introduction to Evil");
  });
});

describe("parseMultiVariant", () => {
  it("returns [] for undefined or empty string", () => {
    expect(parseMultiVariant(undefined)).toEqual([]);
    expect(parseMultiVariant("")).toEqual([]);
  });

  it('splits on " + " and trims surrounding whitespace', () => {
    expect(parseMultiVariant("Base + Leaders + Cities")).toEqual(["Base", "Leaders", "Cities"]);
    expect(parseMultiVariant(" Base   +   Leaders ")).toEqual(["Base", "Leaders"]);
  });

  it("drops empty fragments from accidental double-joins", () => {
    expect(parseMultiVariant("Base +  + Cities")).toEqual(["Base", "Cities"]);
  });
});

describe("joinMultiVariant", () => {
  const options = variantConfigForSlug("7-wonders");
  if (!options) throw new Error("7-wonders config missing");
  const opts = options.options;

  it("returns undefined when nothing is selected", () => {
    expect(joinMultiVariant([], opts)).toBeUndefined();
  });

  it("emits selected values in catalog order regardless of input order", () => {
    expect(joinMultiVariant(["Cities", "Base", "Leaders"], opts)).toBe("Base + Leaders + Cities");
  });

  it("silently drops selected values that are not in the catalog", () => {
    expect(joinMultiVariant(["Base", "Made-Up-Expansion"], opts)).toBe("Base");
  });

  it("is the inverse of parseMultiVariant for catalog values", () => {
    const stored = joinMultiVariant(["Base", "Leaders"], opts);
    expect(stored).toBeDefined();
    expect(parseMultiVariant(stored)).toEqual(["Base", "Leaders"]);
  });
});

describe("two-axis variants (Trivial Pursuit edition + language)", () => {
  const config = variantConfigForSlug("trivial-pursuit");
  if (!config?.secondary) throw new Error("trivial-pursuit secondary axis missing");
  const secondary = config.secondary;

  it('defaults to "Classic · English"', () => {
    expect(defaultVariantValue("trivial-pursuit")).toBe("Classic · English");
  });

  it("composes and parses back both halves, or either alone", () => {
    expect(parseAxes(composeAxes(["Genus", "German"]), config)).toEqual(["Genus", "German"]);
    expect(parseAxes(composeAxes([undefined, "German"]), config)).toEqual([undefined, "German"]);
    expect(parseAxes(composeAxes(["Disney", undefined]), config)).toEqual(["Disney", undefined]);
    expect(composeAxes([undefined, undefined])).toBeUndefined();
  });

  it("every edition × language pair fits the wire's scenario limit", () => {
    for (const edition of config.options) {
      for (const language of secondary.options) {
        const scenario = composeAxes([edition.value, language.value]) ?? "";
        expect(scenario.length, scenario).toBeLessThanOrEqual(64);
      }
    }
  });
});

describe("Durak's table rules (six axes)", () => {
  const config = variantConfigForSlug("durak");
  if (!config) throw new Error("durak variants missing");

  it("defaults to the group's own table", () => {
    expect(defaultVariantValue("durak")).toBe(
      "Everyone throws in · No passing · Hand limit · Any time · Quickest first · Too late",
    );
  });

  it("reads a record made before the throw-in rules with those left unset", () => {
    expect(parseAxes("Everyone throws in · Passing", config)).toEqual([
      "Everyone throws in",
      "Passing",
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("every combination fits the wire's scenario limit", () => {
    const longest = variantAxes(config).map(
      (axis) => [...axis.options].sort((a, b) => b.value.length - a.value.length)[0].value,
    );
    const scenario = composeAxes(longest) ?? "";
    expect(scenario.length, scenario).toBeLessThanOrEqual(SCENARIO_MAX);
    expect(parseAxes(scenario, config)).toEqual(longest);
  });
});
