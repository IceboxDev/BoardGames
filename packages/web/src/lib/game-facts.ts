import type { BggGame } from "@boardgames/core/bgg";

/** "2–8 players · 15 min" from a game's BGG entry: whatever parts it has, else undefined. */
export function gameFactsLine(bgg: BggGame | undefined): string | undefined {
  if (!bgg) return undefined;
  const lo = Number(bgg.minPlayers ?? 0);
  const open = String(bgg.maxPlayers) === "infinity";
  const hi = open ? lo : Number(bgg.maxPlayers ?? 0);
  const time = Number(bgg.playingTime ?? 0);
  const count = open ? `${lo}+` : lo === hi ? `${lo}` : `${lo}–${hi}`;
  const players = lo > 0 && hi > 0 ? `${count} player${!open && hi === 1 ? "" : "s"}` : null;
  return [players, time > 0 ? `${time} min` : null].filter(Boolean).join(" · ") || undefined;
}
