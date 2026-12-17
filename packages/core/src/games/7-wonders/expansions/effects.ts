/**
 * What happens when an effect enters play in a Leaders / Cities / Armada game —
 * a card built, a stage, a recruited Leader, an Island kept. Instant effects
 * resolve at once; Coin losses wait for the end of the turn; choices become
 * pending actions, ordered as the Armada turn order asks (`PENDING_ORDER`).
 */
import { instantCoins } from "../board";
import type { GameState, PendingAction, PendingKind } from "../types";
import { leftOf, MILITARY_VICTORY_POINTS, rightOf } from "../types";
import { advanceFleet, drawIsland, farSeat, openFleets, pirates } from "./armada-engine";
import { countCardColor, defeatTokensOf, effectsOfKind, victoryTokensOf } from "./board";
import { takeDebt, takeVictory } from "./cities-engine";
import { getIslandDef } from "./defs";
import { drawLeaders } from "./leaders-engine";
import type { ExpansionCardColor, ExpansionEffect } from "./types";
import type { Work } from "./work";
import { gain, owe } from "./work";

/** Pending choices resolve in this order (fleets, Islands, …, builds from the discard last). */
export const PENDING_ORDER: Record<PendingKind, number> = {
  "advance-fleet": 0,
  "advance-fleets": 0,
  island: 1,
  telesilla: 2,
  entomb: 3,
  "recruit-extra": 4,
  "babylon-seventh": 5,
  halikarnassos: 6,
  "discard-build": 6,
};

export function sortQueue(queue: PendingAction[]): PendingAction[] {
  return queue
    .map((p, i) => ({ p, i }))
    .sort((a, b) => PENDING_ORDER[a.p.kind] - PENDING_ORDER[b.p.kind] || a.i - b.i)
    .map(({ p }) => p);
}

function queue(w: Work, pending: PendingAction): void {
  w.s.pendingQueue.push(pending);
}

/** A free advance of a Fleet of the seat's choice (nothing when every Fleet is home). */
export function queueFleetChoice(w: Work, seat: number, count = 1): void {
  const open = openFleets(w.s.players[seat]).length;
  if (open === 0) return;
  if (count <= 1) queue(w, { kind: "advance-fleet", playerIndex: seat });
  else queue(w, { kind: "advance-fleets", playerIndex: seat, count: Math.min(count, open) });
}

/** Effects entering play for `seat`, in printed order. */
export function applyEffects(w: Work, seat: number, effects: readonly ExpansionEffect[]): void {
  const s = w.s;
  const n = s.playerCount;
  const me = () => s.players[seat];
  for (const effect of effects) {
    switch (effect.kind) {
      case "coins":
      case "coins-per-card":
      case "coins-per-stage":
        gain(w, seat, instantCoins(effect, s as GameState, seat));
        break;
      case "coins-per-black-card":
        gain(w, seat, effect.amount * countCardColor(me(), "black"));
        break;
      case "coins-per-victory-token":
        gain(w, seat, effect.amount * victoryTokensOf(me()).length);
        break;
      case "coins-per-defeat-token":
        gain(w, seat, effect.amount * defeatTokensOf(me()).length);
        break;
      case "discard-own-defeats":
        me().militaryTokens = me().militaryTokens.filter((t) => t >= 0);
        break;
      case "gain-coins": {
        const targets =
          effect.who === "neighbors"
            ? [...new Set([leftOf(seat, n), rightOf(seat, n)])]
            : s.players.map((_, j) => j);
        for (const j of targets) if (j !== seat) gain(w, j, effect.amount);
        break;
      }
      case "others-lose-coins": {
        const amount = effect.amount === "age" ? s.age : effect.amount;
        for (let j = 0; j < n; j++) if (j !== seat) owe(w, j, amount);
        break;
      }
      case "others-lose-coins-per":
        for (let j = 0; j < n; j++) {
          if (j === seat) continue;
          const p = s.players[j];
          const k = effect.per === "victory-token" ? victoryTokensOf(p).length : p.stagesBuilt;
          owe(w, j, effect.amount * k);
        }
        break;
      case "victory-token":
        takeVictory(
          w,
          seat,
          effect.value === "age" ? MILITARY_VICTORY_POINTS[s.age] : effect.value,
        );
        break;
      case "neighbors-debt":
        for (const j of new Set([leftOf(seat, n), rightOf(seat, n)])) {
          if (j !== seat) takeDebt(w, j, effect.amount);
        }
        break;
      case "diplomacy":
        me().diplomacy = (me().diplomacy ?? 0) + 1;
        break;
      case "pirates":
        pirates(w, seat);
        break;
      case "boarding":
        s.boardings = [...(s.boardings ?? []), { from: seat, to: farSeat(s, seat, effect.side) }];
        break;
      case "draw-island": {
        const island = drawIsland(w, seat, effect.level);
        if (island) applyEffects(w, seat, getIslandDef(island).effects);
        break;
      }
      case "advance-fleet":
        if (effect.fleet === "any") queueFleetChoice(w, seat);
        else advanceFleet(w, seat, effect.fleet);
        break;
      case "advance-fleets":
        queueFleetChoice(w, seat, effect.count);
        break;
      case "others-discard-victory":
        for (let j = 0; j < n; j++) {
          if (j !== seat && s.players[j].militaryTokens.some((t) => t > 0)) {
            queue(w, { kind: "telesilla", playerIndex: j });
          }
        }
        break;
      case "draw-leaders":
        drawLeaders(w, seat, effect.amount);
        break;
      case "recruit-extra-leader":
        if ((me().leaderHand ?? []).length > 0)
          queue(w, { kind: "recruit-extra", playerIndex: seat });
        break;
      case "entomb-leader":
        if ((me().leaders ?? []).length > 0) queue(w, { kind: "entomb", playerIndex: seat });
        break;
      case "build-from-discard":
        queue(w, { kind: "discard-build", playerIndex: seat });
        break;
      case "play-discarded":
        queue(w, { kind: "halikarnassos", playerIndex: seat });
        break;
      default:
        // Static effects (production, points, shields, science, trade, …) need no action.
        break;
    }
  }
}

/** How a card entered the city, for the Leaders who pay for it. */
export interface BuildInfo {
  color: ExpansionCardColor;
  chain: boolean;
}

/** Xenophon, Vitruvius, Diocletian: Coins for a card built. */
export function onCardBuilt(w: Work, seat: number, info: BuildInfo): void {
  for (const e of effectsOfKind(w.s.players[seat], "coins-on")) {
    if (
      (e.on === "yellow-build" && info.color === "yellow") ||
      (e.on === "black-build" && info.color === "black") ||
      (e.on === "chain-build" && info.chain)
    ) {
      gain(w, seat, e.amount);
    }
  }
}

/** Octavia: Coins for a stage built, and everyone else loses Coins. */
export function onStageBuilt(w: Work, seat: number): void {
  for (const e of effectsOfKind(w.s.players[seat], "coins-on")) {
    if (e.on !== "wonder-stage") continue;
    gain(w, seat, e.amount);
    if (e.othersLose) {
      for (let j = 0; j < w.s.playerCount; j++) if (j !== seat) owe(w, j, e.othersLose);
    }
  }
}
