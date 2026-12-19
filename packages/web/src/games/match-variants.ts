// Per-game variant tags surfaced as the small italic subtitle under the game
// title in MatchCard. The user picks them in RecordMatchModal; the picked
// label gets persisted via `outcome.scenario` on every match-outcome kind.
//
// Two selection modes:
//   - "single": one of N (Codenames language, Wavelength mode).
//   - "multi":  any subset, joined with " + " when stored as a single string
//               (7 Wonders expansions, Exploding Kittens death/revival modes).
//
// A single-select may add a second single-select axis (`secondary`) — Trivial
// Pursuit's edition + language — and more after it (`more`: Durak's table
// rules). Every axis shares the one `scenario` string, joined with " · "
// ("Classic · German").

import { QUIZTOPIA_MODES } from "@boardgames/core/history/coop-challenge";
import { DUNGEON_MAYHEM_SET_LABELS } from "./dungeon-mayhem/characters";
import { PLANET_NINE_LOGBOOK, planetNineScenario } from "./the-crew-quest-for-planet-nine/logbook";
import { TRIVIAL_PURSUIT_EDITIONS } from "./trivial-pursuit/editions";
import {
  defaultBoxLabelForGame,
  VILLAINOUS_BASE_SLUG,
  VILLAINOUS_BOX_OPTIONS,
  VILLAINOUS_INTRO_SLUG,
} from "./villainous/villains";

export type VariantOption = {
  value: string;
  label: string;
  /** Optional leading glyph or short emoji (e.g. flag) shown before the label. */
  icon?: string;
};

export type GameVariantConfig = {
  /** Label for the picker section. */
  label: string;
  mode: "single" | "multi";
  options: readonly VariantOption[];
  /**
   * When true, the picker is hidden and the single option's value is shown as
   * the subtitle automatically. Used for games with only one ruleset where we
   * still want a non-empty subtitle row (e.g. Bandit → "Standard").
   */
  fixed?: boolean;
  /**
   * Pre-selected value for a fresh match — a default beats an empty subtitle.
   * Omitted on single-select configs means "first option" (see
   * {@link defaultVariantValue}). On multi-select configs the default is only
   * applied when set explicitly, because pre-checking an optional expansion
   * ("Imploding was in play") would assert something that may be false — the
   * one safe case is a base that's always present (7 Wonders → "Base").
   */
  default?: string;
  /**
   * A second single-select axis stored in the same `scenario` string (see
   * {@link composeAxes}). Only meaningful on `mode: "single"` configs. Its
   * default follows the same rule: declared, else the first option.
   */
  secondary?: VariantAxis;
  /** Further single-select axes after `secondary`, stored the same way. */
  more?: readonly VariantAxis[];
};

export type VariantAxis = {
  label: string;
  options: readonly VariantOption[];
  default?: string;
};

/**
 * Jaipur scenario value that collapses the best-of-three to a single
 * plain-scored round. Shared by the variant options below, JaipurForm's mode
 * switch, and the outcome validation in `history/outcome.ts`.
 */
export const JAIPUR_BEST_OF_ONE = "Best of 1";

const ENGLISH: VariantOption = { value: "English", label: "English", icon: "🇬🇧" };
const GERMAN: VariantOption = { value: "German", label: "German", icon: "🇩🇪" };

const WORD_LANGUAGE: GameVariantConfig = {
  label: "Language",
  mode: "single",
  options: [ENGLISH, GERMAN],
};

/**
 * Single-ruleset games still get a subtitle row (matches Bandit/Lovecraft
 * Letter): the picker stays hidden and every match — past ones included, since
 * the fixed path wins at render time — reads "Standard".
 */
const FIXED_STANDARD: GameVariantConfig = {
  label: "Ruleset",
  mode: "single",
  fixed: true,
  options: [{ value: "Standard", label: "Standard" }],
};

const VARIANTS: Record<string, GameVariantConfig> = {
  codenames: WORD_LANGUAGE,
  "connect-4": FIXED_STANDARD,
  // Hot Pot Holic's rulebook ships one optional twist — the Advanced Setup
  // Variant (each player drafts their 2 plate cards from an 11-card hand
  // instead of random deals). Standard first so a fresh match defaults to it.
  "hot-pot-holic": {
    label: "Setup",
    mode: "single",
    options: [
      { value: "Standard", label: "Standard" },
      { value: "Advanced Setup", label: "Advanced Setup" },
    ],
  },
  set: FIXED_STANDARD,
  // Quiztopia's two rulesets: Standard (free discussion) vs Expert (answer
  // alone, tip cards). Expert additionally raises the rating engine's
  // challenge bias — see core/history/coop-challenge.ts.
  quiztopia: {
    label: "Mode",
    mode: "single",
    options: QUIZTOPIA_MODES.map((mode) => ({ value: mode, label: mode })),
  },
  "codenames-pictures": WORD_LANGUAGE,
  "codenames-duet": WORD_LANGUAGE,
  bandit: FIXED_STANDARD,
  // Scrabble: the English and German sets differ in tile counts and letter
  // values, so a score only compares within one language.
  scrabble: WORD_LANGUAGE,
  // Mikado: one ruleset (stick values vary by set, not by rules).
  mikado: FIXED_STANDARD,
  // Take 5 (6 nimmt!): the base game, or the rulebook's "Profivariante" for
  // 2–6 — only players × 10 + 4 cards in play, all known, and each player
  // drafts their 10 from the open table.
  "take-5": {
    label: "Ruleset",
    mode: "single",
    options: [
      { value: "Standard", label: "Standard" },
      { value: "Pro", label: "Pro (open draft)" },
    ],
  },
  wavelength: {
    label: "Mode",
    mode: "single",
    options: [
      { value: "Standard", label: "Standard" },
      { value: "Advanced", label: "Advanced" },
    ],
  },
  // The Resistance plays Resistance Operatives (good) vs Spies (evil), recorded
  // like Blood on the Clocktower. The only ruleset axis is the expansion.
  "the-resistance": {
    label: "Edition",
    mode: "single",
    options: [
      { value: "Standard", label: "Standard" },
      { value: "The Plot Thickens", label: "The Plot Thickens" },
    ],
  },
  // The group plays the 2nd edition and owns its Leaders, Cities, Armada and
  // Edifice expansions (all 2nd edition too, so the edition isn't spelled out). The
  // base game is always in play, so pre-check it; expansions stay opt-in.
  "7-wonders": {
    label: "Edition",
    mode: "multi",
    default: "Base",
    options: [
      { value: "Base", label: "Base game" },
      { value: "Leaders", label: "Leaders" },
      { value: "Cities", label: "Cities" },
      { value: "Armada", label: "Armada" },
      { value: "Edifice", label: "Edifice" },
    ],
  },
  // Publish or Perish's three expansion packs (the group owns the All-in
  // Bundle). Recorded like 7 Wonders: the base game is always in play, so it is
  // pre-checked; expansions stay opt-in. Values are kept short because the
  // joined scenario string is capped at 64 characters on the wire.
  "publish-or-perish": {
    label: "Edition",
    mode: "multi",
    default: "Base",
    options: [
      { value: "Base", label: "Base game" },
      { value: "Reviewer 2", label: "The Revenge of Reviewer 2" },
      { value: "Academic Sh*tpost", label: "Academic Sh*tpost" },
      { value: "Midterm Grading", label: "Midterm Grading Extravaganza" },
    ],
  },
  // El Grande Big Box: the base game plus every published expansion in one box
  // (King & Intrigant with its Players' Edition and special cards, Grand
  // Inquisitor & Colonies, Grandissimo, the Anniversary Extension). The base
  // is always in play, so it is pre-checked; expansions stay opt-in. Values
  // are one word each so the full selection fits the 64-character scenario.
  "el-grande-big-box": {
    label: "Expansions in play",
    mode: "multi",
    default: "Base",
    options: [
      { value: "Base", label: "Base game" },
      { value: "Intrigant", label: "King & Intrigant" },
      { value: "Inquisitor", label: "Grand Inquisitor & Colonies" },
      { value: "Grandissimo", label: "Grandissimo" },
      { value: "Anniversary", label: "Anniversary Extension" },
    ],
  },
  // The Adventures of Robin Hood: a co-op campaign of seven adventures played
  // in order from the story book — record which one. The first is the default.
  "the-adventures-of-robin-hood": {
    label: "Adventure",
    mode: "single",
    options: [1, 2, 3, 4, 5, 6, 7].map((n) => ({
      value: `Adventure ${n}`,
      label: `Adventure ${n}`,
    })),
  },
  // Unstable Unicorns: one base deck (the White / Black / GameStop / retail
  // boxes differ only in card backs) plus the expansion boxes shuffled in.
  // Recorded like 7 Wonders: the base is always in play, so it is pre-checked;
  // expansions stay opt-in. Values are one word each because the joined
  // scenario string is capped at 64 characters on the wire and the full
  // selection must fit (63). The 5-card Kickstarter promo pack is not a box
  // and is left out for the same reason.
  "unstable-unicorns": {
    label: "Boxes in play",
    mode: "multi",
    default: "Base",
    options: [
      { value: "Base", label: "Base game" },
      { value: "NSFW", label: "NSFW (Uncut Unicorns)" },
      { value: "Dragons", label: "Dragons" },
      { value: "Apocalypse", label: "Rainbow Apocalypse" },
      { value: "Sprinkles", label: "Rainbow Sprinkles" },
      { value: "Chaos", label: "Control and Chaos" },
      { value: "Legend", label: "Unicorns of Legend" },
    ],
  },
  // Villainous: the two boxes are separate catalog games (different party
  // sizes), but the group mixes villains across them, so either slug records
  // WHICH boxes were on the table (multi-select, like Dungeon Mayhem's sets).
  // The selection drives the villain roster in VillainousForm — see
  // `villainous/villains.ts`. Each slug pre-checks its own box.
  [VILLAINOUS_BASE_SLUG]: {
    label: "Boxes in play",
    mode: "multi",
    default: defaultBoxLabelForGame(VILLAINOUS_BASE_SLUG),
    options: VILLAINOUS_BOX_OPTIONS.map((b) => ({ value: b.label, label: b.label })),
  },
  [VILLAINOUS_INTRO_SLUG]: {
    label: "Boxes in play",
    mode: "multi",
    default: defaultBoxLabelForGame(VILLAINOUS_INTRO_SLUG),
    options: VILLAINOUS_BOX_OPTIONS.map((b) => ({ value: b.label, label: b.label })),
  },
  // Lovecraft Letter is a point-less free-for-all with a single ruleset, so the
  // version is a fixed "Standard" subtitle (like Bandit). HOW the winner won (the
  // win condition) is recorded on the winner's `role` in LovecraftLetterForm and
  // shown next to them in the history — it is NOT the scenario.
  "lovecraft-letter": {
    label: "Edition",
    mode: "single",
    fixed: true,
    options: [{ value: "Standard", label: "Standard" }],
  },
  // Just One: a cooperative game with two rulesets — Standard, or Discardless
  // (the easier variant: a wrong guess costs no extra card). Shown as the
  // MatchCard subtitle; the rating engine only compares scores within one.
  "just-one": {
    label: "Mode",
    mode: "single",
    options: [
      { value: "Standard", label: "Standard" },
      { value: "Discardless", label: "Discardless" },
    ],
  },
  // Bomb Busters: a co-op campaign of numbered missions that get harder as the
  // number rises — record which one. The number leads the stored value
  // ("#4 Training: First Day in the Field") so missions sort and stay
  // comparable once the rest of the 66 are added. Mission #1 is the default.
  "bomb-busters": {
    label: "Mission",
    mode: "single",
    options: [
      { value: "#1 Training, Day 1", label: "#1 Training, Day 1" },
      { value: "#2 Training, Day 2", label: "#2 Training, Day 2" },
      { value: "#3 Training, Day 3", label: "#3 Training, Day 3" },
      {
        value: "#4 Training: First Day in the Field",
        label: "#4 Training: First Day in the Field",
      },
      {
        value: "#5 Training: Second Day in the Field",
        label: "#5 Training: Second Day in the Field",
      },
      {
        value: "#6 Training: Third Day in the Field",
        label: "#6 Training: Third Day in the Field",
      },
      { value: "#7 Training: Last Day of Class", label: "#7 Training: Last Day of Class" },
      { value: "#8 Final Exam", label: "#8 Final Exam" },
      { value: "#9 A Sense of Priorities", label: "#9 A Sense of Priorities" },
      { value: "#10 A Rough Patch", label: "#10 A Rough Patch" },
      {
        value: "#11 Blue on Red, Looks Like We Are Dead",
        label: "#11 Blue on Red, Looks Like We Are Dead",
      },
      { value: "#12 Wrapped in Red Tape", label: "#12 Wrapped in Red Tape" },
      { value: "#13 Red Alert!", label: "#13 Red Alert!" },
      {
        value: "#14 High-Risk Bomb Disposal Expert (aka. NOOB)",
        label: "#14 High-Risk Bomb Disposal Expert (aka. NOOB)",
      },
      { value: "#15 Mission in НОВОСИБИРСК", label: "#15 Mission in НОВОСИБИРСК" },
      {
        value: "#16 Time to Reprioritize (Is this déjà vu?)",
        label: "#16 Time to Reprioritize (Is this déjà vu?)",
      },
      { value: "#17 Rhett Herrings", label: "#17 Rhett Herrings" },
      { value: "#18 BAT-Helping-Hand", label: "#18 BAT-Helping-Hand" },
      { value: "#19 In the Belly of the Beast", label: "#19 In the Belly of the Beast" },
      { value: "#20 The Big Bad Wolf", label: "#20 The Big Bad Wolf" },
      { value: "#21 Death by Haggis", label: "#21 Death by Haggis" },
      { value: "#22 Negative Impressions", label: "#22 Negative Impressions" },
      {
        value: "#23 Defusing in Fordwich (381 inhabitants, 64 miles from London)",
        label: "#23 Defusing in Fordwich (381 inhabitants, 64 miles from London)",
      },
      { value: "#24 Tally Ho!", label: "#24 Tally Ho!" },
      { value: "#25 The Better to Hear You with...", label: "#25 The Better to Hear You with..." },
      { value: "#26 Speaking of the Wolf...", label: "#26 Speaking of the Wolf..." },
      { value: "#27 Playing with Wire", label: "#27 Playing with Wire" },
      { value: "#28 Captain Careless", label: "#28 Captain Careless" },
      { value: "#29 Guessing Game", label: "#29 Guessing Game" },
      { value: "#30 Speed Mission!", label: "#30 Speed Mission!" },
    ],
  },
  // Dobble Connect: the rulebook game is played in teams (connect 4 cards of
  // your colour); the group also plays a free-for-all speed mode — spot the
  // matching symbol, every player for themselves, scored per player. The mode
  // picks the match kind too (`VARIANT_KIND` in match-kinds.ts). Speed first:
  // it's what the group usually plays.
  "dobble-connect": {
    label: "Mode",
    mode: "single",
    options: [
      { value: "Speed", label: "Speed (free-for-all)" },
      { value: "Standard", label: "Standard (teams)" },
    ],
  },
  // Medical Mysteries: each session solves one patient's case — record which.
  // Cases are usually played in order, so the first patient is the default for
  // a fresh match. Miami's cases go on its own slug once the box is opened.
  "medical-mysteries-nyc": {
    label: "Patient",
    mode: "single",
    options: [
      { value: "Shyla Patel", label: "Shyla Patel" },
      { value: "Adrian Alexopoulos", label: "Adrian Alexopoulos" },
      { value: "Gabriela Ferrera", label: "Gabriela Ferrera" },
      { value: "Pete Johnson", label: "Pete Johnson" },
    ],
  },
  // Dungeon Mayhem is recorded as an elimination match; the sets in play are
  // picked here (multi-select, like 7 Wonders expansions) and drive which heroes
  // the per-player picker offers — see `dungeon-mayhem/characters.ts`. Standard
  // is pre-checked as the common base; expansions stay opt-in.
  "dungeon-mayhem": {
    label: "Sets in play",
    mode: "multi",
    default: "Standard",
    options: DUNGEON_MAYHEM_SET_LABELS.map((s) => ({ value: s, label: s })),
  },
  // Jaipur is a best-of-three by the book — the round-by-round rupee record
  // drives the JaipurForm (per-player `roundScores`, winner = most seals).
  // "Best of 1" collapses it to a single plain-scored round for a quick game.
  // Standard first so a fresh match defaults to the full format.
  jaipur: {
    label: "Format",
    mode: "single",
    options: [
      { value: "Standard", label: "Standard (best of three)" },
      { value: JAIPUR_BEST_OF_ONE, label: JAIPUR_BEST_OF_ONE },
    ],
  },
  // Azul's player boards are double-sided (rulebook "Variant play"): the
  // colored wall is the standard game; the gray wall lets a tile go on any
  // space of its row, as long as no color repeats in a column. Standard first.
  azul: {
    label: "Wall",
    mode: "single",
    options: [
      { value: "Standard", label: "Standard (colored wall)" },
      { value: "Gray wall", label: "Gray wall" },
    ],
  },
  // Wingspan's one ruleset choice (rulebook setup step 4): the side of the
  // end-of-round goal board. Green — 1st/2nd/3rd place majorities — is the
  // book's default; Blue scores 1 point per targeted item (max 5), the
  // gentler side for new players.
  wingspan: {
    label: "Goal board",
    mode: "single",
    options: [
      { value: "Green goals", label: "Green · majority (competitive)" },
      { value: "Blue goals", label: "Blue · 1 point per item (friendly)" },
    ],
  },
  // Intarsia's player boards are double-sided — the Standard side and the
  // trickier Pro side. Standard is first so a fresh match defaults to it.
  intarsia: {
    label: "Side",
    mode: "single",
    options: [
      { value: "Standard", label: "Standard" },
      { value: "Pro", label: "Pro" },
    ],
  },
  // Not Enough Mana house rule: the drink on the table is part of the match.
  // Multi-select with no default — a dry game just leaves both unchecked.
  // Extend the list as new bottles show up.
  "not-enough-mana": {
    label: "Alcohol in play",
    mode: "multi",
    options: [
      { value: "Limoncello", label: "Limoncello" },
      { value: "Soju", label: "Soju" },
    ],
  },
  // The three most-played poker variants; Hold'em first so a fresh match
  // defaults to the game the night almost certainly was.
  poker: {
    label: "Variant",
    mode: "single",
    options: [
      { value: "Texas Hold'em", label: "Texas Hold'em" },
      { value: "Omaha", label: "Omaha" },
      { value: "Seven-Card Stud", label: "Seven-Card Stud" },
    ],
  },
  // Captain Sonar ships two rulesets: the signature simultaneous real-time
  // mode and the calmer turn-by-turn variant. Real-time is first so a fresh
  // match defaults to it.
  "captain-sonar": {
    label: "Mode",
    mode: "single",
    options: [
      { value: "Real-time", label: "Real-time" },
      { value: "Turn-based", label: "Turn-based" },
    ],
  },
  "exploding-kittens": {
    label: "Modes in play",
    mode: "multi",
    options: [
      { value: "Imploding", label: "Imploding" },
      { value: "Barking", label: "Barking" },
      { value: "Zombies", label: "Zombies" },
      { value: "God's Cat", label: "God's Cat" },
    ],
  },
  // Phase 10's rulebook ships three official variations alongside the
  // standard 10-phases-in-order rules. They're mutually exclusive — pick one
  // (or leave blank for the default ruleset).
  // Trivial Pursuit: which box (edition) and which language the cards were in.
  // Classic + English first, so a fresh match defaults to "Classic · English".
  // Durak's table rules: who may throw cards in on an attack, whether a
  // defender may pass the attack on with a card of the same rank (Perevodnoy)
  // or must beat or take (Podkidnoy), and the four throw-in rules the online
  // game offers too (attack limit, when throw-ins open, who goes first, after a
  // take). Stored as one scenario, "Everyone throws in · No passing · Hand
  // limit · Any time · Quickest first · Too late". The four new axes default to
  // the group's own table (the owner, 2026-11-30); Pagat's rules are the other
  // choice on each.
  durak: {
    label: "Throw-ins",
    mode: "single",
    options: [
      { value: "Everyone throws in", label: "Everyone can throw in" },
      { value: "Neighbours throw in", label: "Only the defender's neighbours" },
    ],
    secondary: {
      label: "Passing the attack",
      options: [
        { value: "No passing", label: "No passing (Podkidnoy)" },
        { value: "Passing", label: "Same rank passes it on (Perevodnoy)" },
      ],
    },
    more: [
      {
        label: "Attack limit",
        default: "Hand limit",
        options: [
          { value: "Six-card limit", label: "Six cards at most" },
          { value: "Hand limit", label: "As many as the defender holds" },
        ],
      },
      {
        label: "Throw-ins open",
        default: "Any time",
        options: [
          { value: "After a beat", label: "Once a card is beaten" },
          { value: "Any time", label: "Any time" },
          { value: "All beaten", label: "Once all are beaten" },
        ],
      },
      {
        label: "Who throws in first",
        default: "Quickest first",
        options: [
          { value: "In turn", label: "In turn (lead attacker first)" },
          { value: "Quickest first", label: "Whoever is quickest" },
        ],
      },
      {
        label: "After a take",
        default: "Too late",
        options: [
          { value: "Late adds", label: "Attackers may still add" },
          { value: "Too late", label: "Too late to add" },
        ],
      },
    ],
  },
  "trivial-pursuit": {
    label: "Edition",
    mode: "single",
    options: TRIVIAL_PURSUIT_EDITIONS,
    secondary: {
      label: "Language",
      options: [
        ENGLISH,
        GERMAN,
        { value: "French", label: "French", icon: "🇫🇷" },
        { value: "Spanish", label: "Spanish", icon: "🇪🇸" },
        { value: "Italian", label: "Italian", icon: "🇮🇹" },
        { value: "Dutch", label: "Dutch", icon: "🇳🇱" },
      ],
    },
  },
  "phase-10": {
    label: "Ruleset",
    mode: "single",
    options: [
      { value: "Standard", label: "Standard" },
      { value: "10-hand race", label: "10-hand race" },
      { value: "Short (5 phases)", label: "Short (5 phases)" },
      { value: "Short (7 phases)", label: "Short (7 phases)" },
      { value: "Even phases only", label: "Even phases only" },
    ],
  },
  // The Hunger's double-sided board picks the mode (rulebook "Rookie Mode" /
  // "Elder Mode"): Rookie (side A) also scores in the Mountains, Elder (side
  // B) is the book's standard game. Elder first, as the book's default.
  "the-hunger": {
    label: "Mode",
    mode: "single",
    options: [
      { value: "Elder Mode", label: "Elder Mode (side B)" },
      { value: "Rookie Mode", label: "Rookie Mode (side A)" },
    ],
  },
  // Carnegie's project tabs are double-sided and the rulebook lets each player
  // use either side of each tab; the group plays beginners on the A sides only.
  // The book's free choice first.
  carnegie: {
    label: "Project tabs",
    mode: "single",
    options: [
      { value: "Free choice", label: "Free choice (either side)" },
      { value: "A only", label: "A sides only (beginner)" },
    ],
  },
  // FlipToons: Season 2 is a standalone sequel that also combines with the
  // original (up to 8 players), and both Big Button promos work with either
  // season — so every box is a checkbox. The original is pre-checked as the
  // usual base; a Season 2-only game unchecks it.
  fliptoons: {
    label: "Boxes in play",
    mode: "multi",
    default: "Season 1",
    options: [
      { value: "Season 1", label: "Season 1" },
      { value: "Season 2", label: "Season 2" },
      { value: "Big Button", label: "Big Button" },
      { value: "Big Button 2", label: "Big Button 2" },
    ],
  },
  // The Crew: Quest for Planet Nine — the logbook's 50 numbered missions
  // (the-crew-quest-for-planet-nine/logbook.ts), stored "#12 Papers
  // Everywhere" like Bomb Busters so the campaign thread counts them.
  "the-crew-quest-for-planet-nine": {
    label: "Mission",
    mode: "single",
    options: PLANET_NINE_LOGBOOK.map((m) => {
      const value = planetNineScenario(m);
      return { value, label: value };
    }),
  },
  // Questline's one expansion, the Solstice mini-expansion (six more classes).
  // The base game is always in play, so it is pre-checked, like 7 Wonders.
  questline: {
    label: "Edition",
    mode: "multi",
    default: "Base",
    options: [
      { value: "Base", label: "Base game" },
      { value: "Solstice", label: "Solstice" },
    ],
  },
};

/** Every slug with a variant config — for invariant tests over the whole table. */
export function variantSlugs(): string[] {
  return Object.keys(VARIANTS);
}

export function variantConfigForSlug(slug: string | null): GameVariantConfig | null {
  if (!slug) return null;
  return VARIANTS[slug] ?? null;
}

/**
 * The scenario value a fresh match of this game should start with. Single-select
 * games pre-select their first option (a sensible "standard" beats no value);
 * multi-select games only get a default when one is declared explicitly. Returns
 * undefined when the game has no variants, or for a multi-select with no
 * declared base. Used to seed `outcome.scenario` when the game is first picked.
 */
export function defaultVariantValue(slug: string | null): string | undefined {
  const config = variantConfigForSlug(slug);
  if (!config) return undefined;
  if (config.secondary) {
    return composeAxes(variantAxes(config).map((axis) => axis.default ?? axis.options[0]?.value));
  }
  if (config.default !== undefined) return config.default;
  if (config.mode === "single") return config.options[0]?.value;
  return undefined;
}

const AXIS_JOIN = " · ";

/** Every single-select axis of a composed config, in stored order (empty without `secondary`). */
export function variantAxes(config: GameVariantConfig): VariantAxis[] {
  if (!config.secondary) return [];
  return [
    { label: config.label, options: config.options, default: config.default },
    config.secondary,
    ...(config.more ?? []),
  ];
}

/** Join every axis's pick into the stored scenario; undefined when none is set. */
export function composeAxes(values: readonly (string | undefined)[]): string | undefined {
  const parts = values.filter((p): p is string => !!p);
  return parts.length === 0 ? undefined : parts.join(AXIS_JOIN);
}

/**
 * Split a stored scenario back into one pick per axis: each part goes to the
 * first unfilled axis that offers it, so a record made before an axis existed
 * ("Everyone throws in · Passing") leaves the new axes unset.
 */
export function parseAxes(
  stored: string | undefined,
  config: GameVariantConfig,
): (string | undefined)[] {
  const axes = variantAxes(config);
  const out: (string | undefined)[] = axes.map(() => undefined);
  if (!stored) return out;
  const parts = stored.split(AXIS_JOIN).map((s) => s.trim());
  const leftover: string[] = [];
  for (const part of parts) {
    const at = axes.findIndex(
      (axis, i) => out[i] === undefined && axis.options.some((o) => o.value === part),
    );
    if (at >= 0) out[at] = part;
    else leftover.push(part);
  }
  for (const part of leftover) {
    const at = out.indexOf(undefined);
    if (at >= 0) out[at] = part;
  }
  return out;
}

const JOIN = " + ";

/** Split a stored scenario string back into its parts for the multi-select. */
export function parseMultiVariant(stored: string | undefined): string[] {
  if (!stored) return [];
  return stored
    .split(JOIN)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Re-join a selected set back into the stored string, in catalog order. */
export function joinMultiVariant(
  selected: ReadonlyArray<string>,
  options: ReadonlyArray<VariantOption>,
): string | undefined {
  const set = new Set(selected);
  const ordered = options.filter((o) => set.has(o.value)).map((o) => o.value);
  return ordered.length === 0 ? undefined : ordered.join(JOIN);
}
