// The questions a player bot is asked, built from its own view.

import { CHARACTERS, sheetOrderOf } from "../../characters.ts";
import type { RoomSeat, Vote } from "../state.ts";
import type { PlayerView } from "../view.ts";
import { playerBrief } from "./brief.ts";
import type { AgentRequest, BotcTier, BotMind, PlayerAsk } from "./types.ts";

export function playerRequest(
  view: PlayerView,
  mind: BotMind,
  tier: BotcTier,
  ask: PlayerAsk,
): AgentRequest {
  return { role: "player", tier, seat: view.you, brief: playerBrief(view, mind), ask };
}

function scriptNames(view: PlayerView): string[] {
  return sheetOrderOf(view.edition)
    .filter((c) => CHARACTERS[c].type !== "traveller")
    .map((c) => CHARACTERS[c].name);
}

/** The woken player's prompt, with every seat they may point at. `null` for an info-only wake. */
export function nightAsk(view: PlayerView): PlayerAsk | null {
  const wake = view.me.wake;
  if (!wake) return null;
  const prompt = wake.prompt;
  const open = view.town.filter((t) => !t.left);
  switch (prompt.kind) {
    case "info":
      return null;
    case "players":
      return {
        kind: "night",
        prompt: {
          kind: "players",
          min: prompt.min,
          max: prompt.max,
          candidates: open
            .filter(
              (t) =>
                (prompt.allowSelf || t.seat !== view.you) &&
                !prompt.excluded.includes(t.seat) &&
                (prompt.filter !== "alive" || t.alive) &&
                (prompt.filter !== "dead" || !t.alive),
            )
            .map((t) => t.seat),
        },
      };
    case "character":
      return { kind: "night", prompt: { kind: "character", candidates: scriptNames(view) } };
    case "player-and-character":
      return {
        kind: "night",
        prompt: {
          kind: "player-and-character",
          candidates: open.filter((t) => t.seat !== view.you).map((t) => t.seat),
          characters: scriptNames(view),
        },
      };
  }
}

/** The most hands a nomination won today while reaching its threshold (0 = none yet). */
export function todaysBest(view: Pick<PlayerView, "day">): number {
  return view.day.block?.votes ?? 0;
}

/** A vote, with the numbers that decide it: what it needs, and what it must beat. */
export function voteAsk(view: PlayerView, vote: Vote, ghost: boolean): PlayerAsk {
  const present = view.town.filter((t) => !t.left);
  const alive = present.filter((t) => t.alive).length;
  // An exile counts everyone present, dead or alive; an execution the living.
  const needed = Math.ceil((vote.kind === "exile" ? present.length : alive) / 2);
  const best = vote.kind === "exile" ? 0 : todaysBest(view);
  return {
    kind: "vote",
    nominee: vote.nominee,
    nominator: vote.nominator,
    exile: vote.kind === "exile",
    ghost,
    alive,
    needed,
    toBeat: best >= needed ? best + 1 : needed,
    onTheBlock: vote.kind === "exile" ? null : onTheBlock(view),
  };
}

/** Who is on the block today, in words, or null when nobody is (from the public day). */
export function onTheBlock(view: Pick<PlayerView, "day" | "names">): string | null {
  const block = view.day.block;
  if (!block) return null;
  if (block.tied) return `A tie at ${block.votes} votes: nobody is about to die.`;
  const name = view.names[block.nominee] ?? `Player ${block.nominee}`;
  return `${name} is about to die (${block.votes} votes, ${block.required} needed).`;
}

export function nominateAsk(view: PlayerView, candidates: readonly RoomSeat[]): PlayerAsk {
  return { kind: "nominate", candidates, onTheBlock: onTheBlock(view) };
}
