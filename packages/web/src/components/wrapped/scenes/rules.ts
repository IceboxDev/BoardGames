// The plain data behind the Wrapped scenes: which scene tells which number,
// piece colours, glyphs for tokens without art, and small formatting helpers.
// (Kept apart from the components so their modules export components only.)

import type { WrappedSlide, WrappedStory } from "@boardgames/core/protocol";

export const EASE = [0.22, 1, 0.36, 1] as const;

export function formatValue(value: number, decimals = 0): string {
  return value.toLocaleString("en-GB", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function personName(story: WrappedStory, userId: string): string {
  return story.players[userId]?.name ?? "Someone";
}

export function firstName(story: WrappedStory, userId: string): string {
  return personName(story, userId).split(" ")[0] ?? "";
}

export const PIECE_COLORS = ["red", "blue", "green", "yellow", "purple", "natural"] as const;

export type PieceColor = (typeof PIECE_COLORS)[number];

/** Stops a tap on an interactive piece from turning the story's page. */
/** The `short:` variant's media query (index.css), for scenes that change shape on it. */
export const SHORT_SCREEN_QUERY = "(max-height: 620px)";

/**
 * Screens too low for the box opening or the verdict letter at full size
 * (both need ~760 px open): there they frame just the closed piece and pull
 * back as it opens.
 */
export const LOW_STAGE_QUERY = "(max-height: 760px)";

/** Phones too narrow for the score track's eleven spaces: it keeps only the six labelled ones. */
export const NARROW_TRACK_QUERY = "(max-width: 380px)";

export const INTERACTIVE = { "data-wr-interactive": "" } as const;

/** The track's end: a round number past the value (100 for a percentage). */
export function trackMax(value: number, unit?: string, whole = false): number {
  if (unit === "%" || unit?.startsWith("/ 100")) return 100;
  const target = Math.max(1, value * 1.12);
  // A count (games, wins, nights) gets a track of whole spaces: its ten
  // spaces each a whole number, so never 0.5 wins.
  if (whole && target <= 10) return 10;
  const pow = 10 ** Math.floor(Math.log10(target));
  const steps = whole ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
  for (const step of steps) if (step * pow >= target) return step * pow;
  return 10 * pow;
}

/** Whether a number can be rolled: a whole number of at most three digits. */
export function rollable(slide: Stat): boolean {
  return Number.isInteger(slide.value) && slide.value >= 0 && slide.value < 1000;
}

/** A glyph per award, for its token until the painted one exists. */
export const AWARD_GLYPH: Record<string, string> = {
  "iron-regular": "⚓",
  champion: "♛",
  host: "⌂",
  "speed-voter": "⚡",
  "giant-slayer": "⚔",
  explorer: "✦",
  teacher: "✎",
  sharpshooter: "◎",
  kingmaker: "♚",
  oracle: "◉",
  "always-free": "☀",
  marathoner: "∞",
  "on-fire": "♨",
  "social-butterfly": "❦",
  scholar: "✒",
  "online-ace": "⌘",
  curator: "❖",
  "early-bird": "☼",
  "night-owl": "☾",
  psychologist: "◐",
};

/** A glyph per chapter, for its token until the painted one exists. */
export const CHAPTER_GLYPH: Record<string, string> = {
  intro: "✦",
  nights: "☾",
  availability: "▦",
  votes: "✓",
  played: "♟",
  performance: "♛",
  online: "⌘",
  site: "⌂",
  shelf: "▥",
  you: "☺",
  group: "❦",
  outro: "✉",
};

type Stat = Extract<WrappedSlide, { kind: "stat" }>;

export type StatSceneId = "track" | "guess" | "dice" | "streak" | "timer" | "bag" | "box-open";

/** What a guess slide asks, by fact id: the question the meeple answers. */
export const GUESS_QUESTIONS: Readonly<Record<string, string>> = {
  "nights-attended": "What share of this year's game nights did you make it to?",
  "played-matches": "How many different games did you play this year?",
};

/** The number facts with a scene of their own (the rest land on a plate). */
export const STAT_SCENES: Readonly<Record<string, StatSceneId>> = {
  "intro-headline": "box-open",
  "nights-attended": "guess",
  "played-matches": "guess",
  "performance-wins": "track",
  "site-days": "track",
  "availability-days": "track",
  "online-games": "track",
  "shelf-plays": "track",
  "group-nights": "track",
  "nights-tablemates": "dice",
  "nights-first-rsvp": "dice",
  "nights-hosted": "dice",
  "nights-private": "dice",
  "votes-variety": "dice",
  "votes-lone-wolf": "dice",
  "votes-kingmaker": "dice",
  "online-rooms": "dice",
  "online-duet": "dice",
  "online-storyteller": "dice",
  "votes-purchase": "dice",
  "nights-streak": "streak",
  "performance-streak": "streak",
  "site-streak": "streak",
  "online-trainer-streak": "streak",
  "votes-speed": "timer",
  "availability-lead": "timer",
  "played-hours": "timer",
  "availability-break": "timer",
  "site-absence": "timer",
  "nights-reliable": "bag",
  "votes-hit-rate": "bag",
  "performance-coop": "bag",
  "availability-planned-around": "dice",
  "online-trainer": "track",
};

/** The scene a number fact gets, after checking it fits (dice need ≤ 3 digits…). */
export function statScene(slide: Stat): StatSceneId | "plate" {
  const scene = STAT_SCENES[slide.id];
  if (!scene) return "plate";
  if (scene === "dice" && !rollable(slide)) return "track";
  // A share drawn as cubes needs a percentage; anything else counts up on the track.
  if (scene === "bag" && slide.unit !== "%") return "plate";
  return scene;
}
