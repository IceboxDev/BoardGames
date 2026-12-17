import {
  EXPANSION_WONDER_BY_ID,
  getAnySide,
  getIslandDef,
  getLeaderDef,
  ISLAND_BY_NAME,
  LEADER_BY_NAME,
} from "@boardgames/core/games/7-wonders/expansions/defs";
import type {
  ExpansionEffect,
  ExpansionWonderSide,
} from "@boardgames/core/games/7-wonders/expansions/types";
import type { AnyWonderId, WonderStageEffect } from "@boardgames/core/games/7-wonders/types";
import { getWonderDef } from "@boardgames/core/games/7-wonders/wonders";
import { effectSentence } from "../card-utils";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Any effect in words — the base game's through `effectSentence`, the
 * Leaders / Cities / Armada kinds here (rules: core's LEADERS.md, CITIES.md,
 * ARMADA.md). Tooltips and the card sheet; the printed cards carry the rest.
 */
export function anyEffectSentence(effect: ExpansionEffect): string {
  switch (effect.kind) {
    case "victory-token":
      return effect.value === "age"
        ? "Take a Military Victory token of this Age"
        : `Take a Military Victory token worth ${effect.value}`;
    case "science-extra-most":
      return "One more of your most numerous science symbol at the end";
    case "build-from-discard":
      return effect.source === "any"
        ? "Build a card from the discard pile free"
        : "Build an Age card from the discard pile free";
    case "points-per-victory-token":
      return `${effect.amount} VP per Victory token${effect.tokenValue ? ` worth ${effect.tokenValue}` : ""}`;
    case "coins-per-victory-token":
      return `${plural(effect.amount, "coin")} per Victory token`;
    case "gain-coins":
      return `${effect.who === "others" ? "Every other player" : "Your neighbours"} gain ${plural(effect.amount, "coin")}`;
    case "others-lose-coins":
      return effect.amount === "age"
        ? "Every other player loses coins equal to the Age"
        : `Every other player loses ${plural(effect.amount, "coin")}`;
    case "others-lose-coins-per":
      return `Every other player loses ${plural(effect.amount, "coin")} per ${effect.per === "victory-token" ? "Victory token" : "wonder stage"} they have`;
    case "diplomacy":
      return "Diplomacy: sit out the next Military Conflict";
    case "neighbors-debt":
      return `Each neighbour takes ${plural(effect.amount, "Debt token")}`;
    case "copy-neighbor-science":
      return "Copy a science symbol from a neighbour's green cards at the end";
    case "wonder-resource-discount":
      return `A neighbour's wonder resource costs ${effect.amount} less`;
    case "neighbor-trade-discount":
      return `Once a turn, a resource from your ${effect.neighbor} neighbour costs ${effect.amount} less`;
    case "extra-own-resource":
      return "Once a turn, one more of a resource you produce";
    case "produce-missing-resource":
      return "Once a turn, one resource you don't produce";
    case "wonder-stages-no-resources":
      return "Wonder stages cost no resources";
    case "coins-per-defeat-token":
      return `${plural(effect.amount, "coin")} per Defeat token`;
    case "points-per-black-card":
      return `${effect.amount} VP per black card`;
    case "coins-per-black-card":
      return `${plural(effect.amount, "coin")} per black card`;
    case "discard-own-defeats":
      return "Discard your Defeat tokens";
    case "free-color":
      return `Build every ${effect.color} card free`;
    case "free-color-once-per-age":
      return `Once an Age, build a ${effect.color} card free`;
    case "free-leaders":
      return "Recruit Leaders free";
    case "leader-discount":
      return `Your Leaders cost ${effect.self} less, your neighbours' ${effect.neighbors} less`;
    case "buy-from-reserve":
      return `Once a turn, buy any resource from the bank for ${plural(effect.price, "coin")}`;
    case "coins-on":
      return `+${plural(effect.amount, "coin")} on each ${effect.on.replace(/-/g, " ")}${effect.othersLose ? `; the others lose ${effect.othersLose}` : ""}`;
    case "resource-discount":
      return `${effect.target === "wonder" ? "Wonder stages" : `${effect.target} cards`} cost ${plural(effect.amount, "resource")} less`;
    case "points-per-stage-built":
      return `${effect.amount} VP per wonder stage built`;
    case "points-per-color-set":
      return `${effect.amount} VP per set of ${effect.colors.join(", ")} cards`;
    case "points-per-science-set":
      return `${effect.amount} more VP per set of the three sciences`;
    case "points-per-coins":
      return `${effect.amount} more VP per ${plural(effect.per, "coin")}`;
    case "extra-coin-on-gain":
      return `Once a turn, +${effect.amount} when you take coins from the bank`;
    case "coin-per-neighbor-purchase":
      return `+${effect.amount} coin each time you buy from a neighbour`;
    case "defeats-to-winner":
      return "Your Defeat tokens go to the neighbour who beat you";
    case "others-discard-victory":
      return "Every other player gives up a Victory token";
    case "science-replace":
      return "Change one science symbol to any at the end";
    case "points-if-no-defeats":
      return `${effect.amount} VP with no Defeat tokens`;
    case "points-if-only-leader":
      return `${effect.amount} VP if this is your only Leader`;
    case "points-per-victory-pair":
      return "VP for each pair of identical Victory tokens";
    case "points-if-most-coins":
      return `${effect.amount} VP with more coins than each neighbour`;
    case "points-if-most-color":
      return `${effect.amount} VP with more ${effect.color} cards than each neighbour`;
    case "draw-leaders":
      return `Draw ${plural(effect.amount, "Leader")} from the box`;
    case "recruit-extra-leader":
      return "Recruit one more Leader at once";
    case "entomb-leader":
      return "Lay a Leader face down: twice its cost in VP";
    case "naval-strength":
      return `${effect.amount} naval strength`;
    case "advance-fleet":
      return effect.fleet === "any"
        ? "Advance a Fleet of your choice one space"
        : `Advance your ${effect.fleet} Fleet one space`;
    case "advance-fleets":
      return `Advance ${effect.count} different Fleets one space each`;
    case "pirates":
      return "Pirates: every other player loses coins equal to their commercial level";
    case "draw-island":
      return `Explore a level ${effect.level} Island`;
    case "buy-from-far":
      return `Buy from the player two seats ${effect.side} (${effect.perTurn}× a turn, ${effect.price} each)`;
    case "boarding":
      return `Boarding: attack the player two seats ${effect.side}`;
    case "points-per-commercial-level":
      return `${effect.amount} VP per commercial level`;
    case "island-production":
      return `Produces ${effect.resources.join(" / ")} (not for sale)`;
    case "tax-immunity":
      return "Immune to Taxes and Pirates";
    case "wonder-advances-any-fleet":
      return "Each wonder stage advances a Fleet of your choice";
    case "naval-construction-discount":
      return "Fleet steps cost one resource less";
    case "coin-per-fleet-advance":
      return `+${plural(effect.amount, "coin")} per Fleet step`;
    case "naval-opt-out":
      return "May sit out each Naval Conflict";
    case "points-per-island":
      return `${effect.amount} VP per Island`;
    case "points-per-chosen-color":
      return `${effect.amount} VP per card of one colour of your choice`;
    default:
      return effectSentence(effect as WonderStageEffect) ?? "";
  }
}

/** A Leader in a line: its cost and what it does. */
export function leaderText(name: string): { cost: string; text: string } {
  if (!LEADER_BY_NAME.has(name)) return { cost: "", text: "" };
  const def = getLeaderDef(name);
  return {
    cost: def.cost === "age" ? "the Age in coins" : `${def.cost} coin${def.cost === 1 ? "" : "s"}`,
    text: def.effects.map(anyEffectSentence).join(" · "),
  };
}

export function islandText(name: string): string {
  if (!ISLAND_BY_NAME.has(name)) return "";
  return getIslandDef(name).effects.map(anyEffectSentence).join(" · ");
}

/** A board side with its true type (expansion boards: board effects, any-order stages). */
export function boardSide(wonderId: AnyWonderId, side: "A" | "B"): ExpansionWonderSide {
  return getAnySide({ wonderId, side });
}

/** The board's printed name (expansion boards included). */
export function boardName(wonderId: AnyWonderId): string {
  return EXPANSION_WONDER_BY_ID.get(wonderId)?.name ?? getWonderDef(wonderId).name;
}
