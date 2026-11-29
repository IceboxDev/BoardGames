import type { WrappedStory } from "@boardgames/core/protocol";

/** Only the group's chapter (the shared part everyone sees). */
export function groupOnly(story: WrappedStory): WrappedStory {
  const slides = story.slides.filter((s) => s.chapter === "group");
  return { ...story, slides: slides.length ? slides : story.slides };
}

/** The verdict line the story closes on (the stub of the poster). */
export function verdictOf(story: WrappedStory): string | null {
  const v = story.slides.find((s) => s.kind === "verdict");
  return v?.kind === "verdict" ? v.text : null;
}
