import { TIME_CONTROL_PRESETS } from "@boardgames/core/games/chess/manifest";
import type { TimeControl } from "@boardgames/core/games/chess/schemas";

export const sameControl = (a: TimeControl | null, b: TimeControl | null) =>
  a === b ||
  (a !== null && b !== null && a.initialMs === b.initialMs && a.incrementMs === b.incrementMs);

/** A time control in a few words ("3+2 · Blitz", "Untimed"): its row on a phone. */
export function timeControlSummary(value: TimeControl | null): string {
  const preset = TIME_CONTROL_PRESETS.find((p) => sameControl(value, p.control));
  if (preset) return preset.control ? `${preset.label} · ${preset.category}` : "Untimed";
  return value ? `${value.initialMs / 60_000}+${value.incrementMs / 1000}` : "Untimed";
}
