// Wrapped's painted pieces ("The Year in the Box", ART-PROMPTS.md beside this
// file), converted by `card-art --game=wrapped` into `assets/wrapped/*.webp`.
// Every image is optional: a spot whose file is missing draws its CSS
// fallback, so the story stands before the art exists and improves as each
// batch lands.

import manifest from "../../assets/wrapped/manifest.json" with { type: "json" };

const files = import.meta.glob<string>("../../assets/wrapped/*.webp", {
  eager: true,
  import: "default",
});

/** Every image the art sheet prompts (whether generated yet or not). */
export type WrappedArtName = keyof typeof manifest;

/** The image's URL, or undefined until it has been generated. */
export function wrappedArt(name: WrappedArtName | (string & {})): string | undefined {
  return files[`../../assets/wrapped/${name}.webp`];
}

/** The front of the member's box: the closing poster's painting. */
export function posterBackdrop(): string | undefined {
  return wrappedArt("box-cover");
}

/** A player personality's card painting (`character-<id>`), when generated. */
export function archetypeEmblem(archetypeId: string | undefined): string | undefined {
  return archetypeId ? wrappedArt(`character-${archetypeId}`) : undefined;
}

/**
 * What to keep in view of a painting, as fractions of its height (top,
 * bottom): `scene` — the whole picture's story, shown whenever the frame has
 * room for it — and `core` — the one figure that must never be cut, kept when
 * the frame is too short for the scene. Measured on a 10 % grid over the
 * paintings; a new painting needs its entry here.
 */
export type Subject = { scene: readonly [number, number]; core: readonly [number, number] };

const SUBJECT: Record<string, Subject> = {
  "co-op-hero": { scene: [0.2, 0.65], core: [0.42, 0.64] },
  explorer: { scene: [0.18, 0.5], core: [0.18, 0.5] },
  "giant-slayer": { scene: [0.14, 0.62], core: [0.3, 0.62] },
  host: { scene: [0.12, 0.72], core: [0.38, 0.7] },
  "iron-regular": { scene: [0.25, 0.65], core: [0.27, 0.6] },
  loyalist: { scene: [0.15, 0.75], core: [0.33, 0.62] },
  "night-owl": { scene: [0.2, 0.72], core: [0.22, 0.6] },
  "online-warrior": { scene: [0.12, 0.72], core: [0.3, 0.6] },
  planner: { scene: [0.25, 0.7], core: [0.3, 0.62] },
  scholar: { scene: [0.26, 0.7], core: [0.28, 0.6] },
  "social-butterfly": { scene: [0.22, 0.62], core: [0.24, 0.55] },
  strategist: { scene: [0.15, 0.68], core: [0.38, 0.64] },
  teacher: { scene: [0.22, 0.7], core: [0.27, 0.6] },
  wildcard: { scene: [0.18, 0.7], core: [0.28, 0.6] },
};

/** A painting's subject (scene and core bands). */
export function archetypeSubject(archetypeId: string | undefined): Subject {
  return (archetypeId && SUBJECT[archetypeId]) || { scene: [0.2, 0.7], core: [0.3, 0.6] };
}

/**
 * The CSS object-position that crops a covering image (`imageAspect`, w/h)
 * to a box of `boxAspect` (w/h) around `subject`, whatever the box's shape:
 * the scene centred when it fits; else as much of the scene as fits while the
 * core stays whole (the scene's top favoured — heads before table); else the
 * core's top.
 */
export function focusPosition(subject: Subject, imageAspect: number, boxAspect: number): string {
  // The box is as tall as or taller than the image's shape: the crop is at the sides.
  if (boxAspect <= imageAspect) return "50% 50%";
  const visible = imageAspect / boxAspect; // the share of the image's height on show
  const [sTop, sBottom] = subject.scene;
  const [cTop, cBottom] = subject.core;
  let start: number;
  if (sBottom - sTop <= visible) start = (sTop + sBottom) / 2 - visible / 2;
  else if (cBottom - cTop <= visible) {
    const preferred = sTop + (sBottom - sTop - visible) * 0.15;
    start = Math.min(Math.max(preferred, cBottom - visible), cTop);
  } else start = cTop + (cBottom - cTop - visible) * 0.15;
  const clamped = Math.min(Math.max(start, 0), 1 - visible);
  return `50% ${Math.round((clamped / (1 - visible)) * 1000) / 10}%`;
}

/** An award's punch-out token (`award-<id>`), when generated. */
export function awardToken(awardId: string): string | undefined {
  return wrappedArt(`award-${awardId}`);
}

/** A chapter's round token (`chapter-<chapter>`), when generated. */
export function chapterToken(chapter: string): string | undefined {
  return wrappedArt(`chapter-${chapter}`);
}
