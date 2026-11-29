// Each Wrapped chapter has its own pair of colours — a wash behind the slide
// — spelled in theme tokens so a member's theme recolours the story too.

import type { WrappedChapter, WrappedSlide } from "@boardgames/core/protocol";
import type { CSSProperties } from "react";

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

/** CSS variables a slide's surfaces read: `--wr-a` / `--wr-b` (the pair). */
export function chapterVars(chapter: WrappedChapter): CSSProperties {
  const [a, b] = PAIRS[chapter];
  return { "--wr-a": `var(${a})`, "--wr-b": `var(${b})` } as CSSProperties;
}

/** The wash behind a slide: two soft glows over the darkest surface. */
export const WASH: CSSProperties = {
  backgroundImage: [
    "radial-gradient(120% 80% at 15% 5%, color-mix(in srgb, var(--wr-a) 55%, transparent), transparent 62%)",
    "radial-gradient(110% 75% at 95% 100%, color-mix(in srgb, var(--wr-b) 50%, transparent), transparent 60%)",
  ].join(", "),
};

/** How long a slide stays up before the story moves on, ms (null = waits). */
export function slideDuration(slide: WrappedSlide): number | null {
  switch (slide.kind) {
    case "chapter":
      return 3500;
    case "stat":
    case "game":
    case "person":
    case "award":
      return 6500;
    case "versus":
    case "chart":
      return 7500;
    case "ranking":
    case "archetype":
    case "verdict":
      return 8500;
    case "awards-board":
      return 12000;
    case "summary":
      return null;
  }
}

/**
 * Display type for the story's slides. A Wrapped slide is a poster, not a
 * page: its headline is the slide's one message and is set far larger than a
 * page title, so it doesn't use PageHeader's scale.
 */
export const WRAPPED_TYPE = {
  headline: "font-headline text-2xl leading-snug text-fg-strong text-balance sm:text-4xl",
  headlineXl: "font-headline text-4xl leading-tight text-fg-strong text-balance sm:text-6xl",
  archetype: "font-headline text-5xl italic leading-tight text-fg-strong text-balance sm:text-7xl",
} as const;
