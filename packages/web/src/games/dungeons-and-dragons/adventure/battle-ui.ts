import type { BattleCommand } from "@boardgames/core/games/dungeons-and-dragons/engine/commands";
import { feetBetween, type Point } from "@boardgames/core/games/dungeons-and-dragons/engine/grid";
import type { Size } from "@boardgames/core/games/dungeons-and-dragons/engine/types";
import type { PartyUnitView, RunView } from "@boardgames/core/protocol";
import { useState } from "react";

/** What a click on the board does right now. */
export type BoardMode =
  | { kind: "move" }
  | { kind: "attack"; actionId: string; name: string; smite?: number }
  | { kind: "cast"; spellId: string; slot: number; name: string; area: boolean }
  | {
      kind: "feature";
      feature: "lay-on-hands" | "bardic-inspiration" | "martial-arts" | "flurry-of-blows";
      name: string;
      ally: boolean;
    }
  | { kind: "help"; name: string };

export interface BattleUi {
  readonly mode: BoardMode;
  readonly setMode: (m: BoardMode) => void;
  readonly hero: PartyUnitView | null;
  readonly myTurn: boolean;
  readonly send: (cmd: BattleCommand) => void;
}

export function sizeOf(s: string): Size {
  return (
    ["tiny", "small", "medium", "large", "huge", "gargantuan"].includes(s) ? s : "medium"
  ) as Size;
}

export function useBattleUi(run: RunView, send: (cmd: BattleCommand) => void): BattleUi {
  const [mode, setMode] = useState<BoardMode>({ kind: "move" });
  const hero = run.party.find((p) => p.id === run.hero) ?? null;
  const myTurn = run.battle?.current === run.hero && !!hero && hero.hp > 0;
  return { mode, setMode, hero, myTurn, send };
}

/** Feet between the hero and a unit (for range hints in titles). */
export function distanceTo(hero: PartyUnitView, pos: Point, size: string): number | null {
  return hero.pos ? feetBetween(hero.pos, sizeOf(hero.def.size), pos, sizeOf(size)) : null;
}
