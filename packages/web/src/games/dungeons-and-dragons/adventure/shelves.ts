import type { Campaign } from "../../../components/setup";
import { adventureCover } from "../campaign-art";
import type { useAdventures } from "./api";

type Adventure = NonNullable<ReturnType<typeof useAdventures>["data"]>["adventures"][number];

/**
 * The shelves the adventures stand on: the rulebook's four tiers of play.
 * An adventure stands on the tier of the level it starts at, so a party
 * looks in one place for what it can play now (The Portal Prison, levels
 * 8–20, is a tier-2 adventure that keeps going).
 */
export const ADVENTURE_TIERS = [
  { id: "tier-1", label: "Levels 1–4", note: "Local heroes", upTo: 4 },
  { id: "tier-2", label: "Levels 5–10", note: "Heroes of the realm", upTo: 10 },
  { id: "tier-3", label: "Levels 11–16", note: "Masters of the realm", upTo: 16 },
  { id: "tier-4", label: "Levels 17–20", note: "Masters of the world", upTo: 20 },
] as const;

export function tierOf(startLevel: number): string {
  return (ADVENTURE_TIERS.find((t) => startLevel <= t.upTo) ?? ADVENTURE_TIERS[3]).id;
}

/** Adventures as gallery tiles, on their tiers, lowest start level first. */
export function adventureTiles(
  list: readonly Adventure[],
  extra: (a: Adventure) => Partial<Campaign> = () => ({}),
): Campaign[] {
  return [...list]
    .sort(
      (a, b) =>
        a.levelRange.min - b.levelRange.min ||
        a.levelRange.max - b.levelRange.max ||
        a.title.localeCompare(b.title),
    )
    .map((a) => ({
      id: a.id,
      title: a.title,
      kicker: `${a.kind === "one-shot" ? "One-shot" : "Campaign"} · levels ${a.levelRange.min}–${a.levelRange.max}`,
      blurb: a.tagline,
      art: adventureCover(a.id) ?? a.art,
      group: tierOf(a.levelRange.min),
      ...extra(a),
    }));
}
