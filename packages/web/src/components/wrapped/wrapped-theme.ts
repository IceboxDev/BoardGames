// Each Wrapped chapter (a "round") has its own pair of colours. On the table
// (scenes/stage.tsx, wrapped.css) the first tints the lamp's second glow;
// everything else on the table wears its fixed materials.

import type { WrappedChapter, WrappedSlide } from "@boardgames/core/protocol";
import type { CSSProperties } from "react";
import { wrappedArt } from "./wrapped-art.ts";

/** The painted card stock every printed piece (`.wr-stock`) is made of. */
const STOCK = wrappedArt("tex-card-stock");

const PAIRS: Record<WrappedChapter, readonly [string, string]> = {
  intro: ["--color-accent-400", "--color-neon-pink"],
  nights: ["--color-heat", "--color-heat-deep"],
  availability: ["--color-neon-cyan", "--color-domain-earth-space"],
  votes: ["--color-neon-purple", "--color-neon-pink"],
  played: ["--color-accent-400", "--color-domain-history"],
  performance: ["--color-warn-gold", "--color-heat"],
  online: ["--color-domain-technology", "--color-neon-cyan"],
  site: ["--color-domain-geography", "--color-neon-purple"],
  shelf: ["--color-domain-nature", "--color-ok-strong"],
  you: ["--color-neon-pink", "--color-neon-purple"],
  group: ["--color-accent-400", "--color-neon-cyan"],
  outro: ["--color-accent-400", "--color-neon-purple"],
};

/** The chapter's pair as `--wr-a` / `--wr-b`, plus the table's card stock. */
export function chapterVars(chapter: WrappedChapter): CSSProperties {
  const [a, b] = PAIRS[chapter];
  return {
    "--wr-a": `var(${a})`,
    "--wr-b": `var(${b})`,
    ...(STOCK ? { "--wr-stock-tex": `url("${STOCK}")` } : {}),
  } as CSSProperties;
}

/** How long a slide stays up before the story moves on, ms (null = waits). */
export function slideDuration(slide: WrappedSlide): number | null {
  const base = BASE_MS[slide.kind];
  if (base === null) return null;
  // Then time to read it: past a dozen words, about a quarter second a word.
  const words = slideText(slide).split(/\s+/).filter(Boolean).length;
  return base + Math.max(0, words - 12) * 250;
}

/** How long each kind holds before the words are counted in, in ms. */
const BASE_MS: Record<WrappedSlide["kind"], number | null> = {
  // Scenes play out first (a deal, a roll, a walk), then the words come.
  chapter: 5500,
  stat: 10000,
  game: 10000,
  person: 10000,
  award: 11000,
  versus: 11000,
  chart: 11000,
  verdict: 13000,
  ranking: 13000,
  archetype: 13000,
  "awards-board": 16000,
  summary: null,
};

/** The words a slide asks you to read: its headline and body, when it has them. */
function slideText(slide: WrappedSlide): string {
  const parts: string[] = [];
  if ("headline" in slide && typeof slide.headline === "string") parts.push(slide.headline);
  if ("body" in slide && typeof slide.body === "string") parts.push(slide.body);
  return parts.join(" ");
}

/**
 * Display type for the story's slides. A Wrapped slide is a poster, not a
 * page: its headline is the slide's one message and is set far larger than a
 * page title, so it doesn't use PageHeader's scale.
 */
export const WRAPPED_TYPE = {
  headline:
    "font-headline text-2xl leading-snug text-fg-strong text-balance short:text-xl sm:text-4xl",
  /** A question put to the member: a size down, so it runs across two easy lines. */
  headlineMd:
    "font-headline text-xl leading-snug text-fg-strong text-pretty short:text-lg sm:text-3xl",
  headlineXl:
    "font-headline text-4xl leading-tight text-fg-strong text-balance short:text-3xl sm:text-6xl",
  archetype: "font-headline text-5xl italic leading-tight text-fg-strong text-balance sm:text-7xl",
} as const;
