import type { Edition } from "@boardgames/core/games/blood-on-the-clocktower/characters";
import {
  baseDistribution,
  MAX_PLAYERS,
  MIN_PLAYERS,
} from "@boardgames/core/games/blood-on-the-clocktower/setup";
import { cn } from "../../../../lib/cn";
import { TYPE_TEXT } from "../../companion/labels";
import { ArtImg } from "./Art";

// The setup sheet's row for a town of this size: how many of each kind of
// character are in play — the one count every player may know.

const KINDS = [
  { key: "townsfolk", type: "townsfolk", one: "Townsfolk", many: "Townsfolk" },
  { key: "outsiders", type: "outsider", one: "Outsider", many: "Outsiders" },
  { key: "minions", type: "minion", one: "Minion", many: "Minions" },
  { key: "demons", type: "demon", one: "Demon", many: "Demons" },
] as const;

/** What can change the split, by script (it is never shown which). */
const MODIFIER: Record<Edition, string> = {
  "trouble-brewing": "A Baron in play adds 2 Outsiders (in place of 2 Townsfolk).",
  "bad-moon-rising": "A Godfather in play adds or removes 1 Outsider.",
};

/** "5 Townsfolk · 1 Outsider · 1 Minion · 1 Demon" for `players` (Travellers not counted). */
export function RoleSplit({
  players,
  edition,
  modifier = true,
  className,
}: {
  players: number;
  edition: Edition;
  /** The line on what can change the split (off where space is tight). */
  modifier?: boolean;
  className?: string;
}) {
  if (players < MIN_PLAYERS || players > MAX_PLAYERS) return null;
  const split = baseDistribution(players);
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <p className="flex flex-wrap gap-x-2 gap-y-0.5 text-sm">
        {KINDS.map((k, i) => (
          <span key={k.key} className="inline-flex items-center gap-1 whitespace-nowrap">
            <ArtImg name={`crest-${k.type}`} className="size-5" />
            <span className={cn("font-bold tabular-nums", TYPE_TEXT[k.type])}>{split[k.key]}</span>{" "}
            <span className="text-fg-secondary">{split[k.key] === 1 ? k.one : k.many}</span>
            {i < KINDS.length - 1 && <span className="text-fg-disabled"> ·</span>}
          </span>
        ))}
      </p>
      {modifier && <p className="text-xs leading-snug text-fg-muted">{MODIFIER[edition]}</p>}
    </div>
  );
}
