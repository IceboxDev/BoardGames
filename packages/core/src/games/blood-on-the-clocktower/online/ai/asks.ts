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

/**
 * Today's counted votes, from the town's story ("7 votes on Ben (4 needed):
 * Ben is about to die." — apply.ts publishes them in exactly that form).
 * Returns the highest count that reached its threshold, or 0.
 */
export function todaysBest(view: PlayerView): number {
  let best = 0;
  for (let i = view.timeline.length - 1; i >= 0; i--) {
    const t = view.timeline[i];
    if (!t || t.retracted) continue;
    if (t.kind === "phase" && t.text.startsWith("Day ")) break;
    if (t.kind !== "vote") continue;
    const m = /^(\d+) votes? on .+ \((\d+) needed\): /.exec(t.text);
    if (!m) continue;
    const votes = Number(m[1]);
    if (votes >= Number(m[2])) best = Math.max(best, votes);
  }
  return best;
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

/** Today's latest verdict line, if someone is on the block ("7 votes on Ben …: about to die"). */
export function onTheBlock(view: PlayerView): string | null {
  for (let i = view.timeline.length - 1; i >= 0; i--) {
    const t = view.timeline[i];
    if (!t || t.retracted) continue;
    if (t.kind === "phase" && t.text.startsWith("Day ")) return null;
    if (t.kind === "vote" && / about to die/.test(t.text)) return t.text;
  }
  return null;
}

export function nominateAsk(view: PlayerView, candidates: readonly RoomSeat[]): PlayerAsk {
  return { kind: "nominate", candidates, onTheBlock: onTheBlock(view) };
}
