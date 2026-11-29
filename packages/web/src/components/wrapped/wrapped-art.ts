// Wrapped's generated art (root PROMPTS.md, "Board Games Wrapped"): the
// closing poster's backdrop and one emblem per player personality, run
// through `card-art --game=wrapped`. All optional — every slot has a drawn
// fallback, so the story stands before the art exists.

const art = import.meta.glob<string>("../../assets/wrapped/*.webp", {
  eager: true,
  import: "default",
});

function pick(name: string): string | undefined {
  return art[`../../assets/wrapped/${name}.webp`];
}

/** The closing poster's painted backdrop, when it has been generated. */
export function posterBackdrop(): string | undefined {
  return pick("summary-backdrop");
}

/** A player personality's emblem (`archetype-<id>`), when generated. */
export function archetypeEmblem(archetypeId: string | undefined): string | undefined {
  return archetypeId ? pick(`archetype-${archetypeId}`) : undefined;
}
