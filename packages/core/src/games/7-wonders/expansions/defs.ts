/**
 * Lookups over the Leaders / Cities / Armada data, and the bridge that lets the
 * base `getCardDef` / `getWonderDef` resolve expansion cards and boards (their
 * extra effect kinds are unknown to the base engine, which ignores them; the
 * expansion engine reads them through the typed getters here).
 */
import { CARD_BY_NAME } from "../cards";
import type { CardColor, CardDef, CardId, PlayerState, WonderDef } from "../types";
import { cardIdName } from "../types";
import { WONDER_BY_ID } from "../wonders";
import { ARMADA_CARDS, ISLANDS, SHIPYARDS } from "./armada";
import { CITIES_CARDS } from "./cities";
import { LEADERS } from "./leaders";
import type {
  ExpansionCardColor,
  ExpansionCardDef,
  ExpansionWonderDef,
  ExpansionWonderId,
  ExpansionWonderSide,
  IslandDef,
  LeaderDef,
  ShipyardDef,
} from "./types";
import { EXPANSION_WONDERS } from "./wonders";

export const EXPANSION_CARD_BY_NAME: ReadonlyMap<string, ExpansionCardDef> = new Map(
  [...CITIES_CARDS, ...ARMADA_CARDS].map((c) => [c.name, c]),
);
export const LEADER_BY_NAME: ReadonlyMap<string, LeaderDef> = new Map(
  LEADERS.map((l) => [l.name, l]),
);
export const ISLAND_BY_NAME: ReadonlyMap<string, IslandDef> = new Map(
  ISLANDS.map((i) => [i.name, i]),
);
export const EXPANSION_WONDER_BY_ID: ReadonlyMap<string, ExpansionWonderDef> = new Map(
  EXPANSION_WONDERS.map((w) => [w.id, w]),
);

export function isExpansionCard(name: string): boolean {
  return EXPANSION_CARD_BY_NAME.has(name);
}

export function isExpansionWonder(id: string): id is ExpansionWonderId {
  return EXPANSION_WONDER_BY_ID.has(id);
}

export function getLeaderDef(name: string): LeaderDef {
  const def = LEADER_BY_NAME.get(name);
  if (!def) throw new Error(`Unknown leader: ${name}`);
  return def;
}

export function getIslandDef(name: string): IslandDef {
  const def = ISLAND_BY_NAME.get(name);
  if (!def) throw new Error(`Unknown island: ${name}`);
  return def;
}

export function getShipyardDef(id: number): ShipyardDef {
  const def = SHIPYARDS.find((s) => s.id === id);
  if (!def) throw new Error(`Unknown shipyard: ${id}`);
  return def;
}

/**
 * The base-typed view of an expansion card, for the base engine's lookups:
 * `color` may be "black" and `effects` may hold expansion kinds at runtime.
 * Expansion code reads `getAnyCardDef` instead.
 */
export function expansionCardAsBase(name: string): CardDef | undefined {
  const def = EXPANSION_CARD_BY_NAME.get(name);
  if (!def) return undefined;
  return { ...def, copies: [] } as unknown as CardDef;
}

/** The base-typed view of an expansion board (`initialResource` may be null). */
export function expansionWonderAsBase(id: string): WonderDef | undefined {
  return EXPANSION_WONDER_BY_ID.get(id) as unknown as WonderDef | undefined;
}

// ── Expansion-aware card / board reads ───────────────────────────────────────

/** Any Age card, base or expansion, with its true type. */
export type AnyCardDef = ExpansionCardDef & { chainFrom?: readonly string[] };

export function getAnyCardDef(name: string): AnyCardDef {
  const def = EXPANSION_CARD_BY_NAME.get(name) ?? CARD_BY_NAME.get(name);
  if (!def) throw new Error(`Unknown card: ${name}`);
  return def as AnyCardDef;
}

export function cardColorOf(id: CardId): ExpansionCardColor {
  return getAnyCardDef(cardIdName(id)).color;
}

export function isBaseColor(color: ExpansionCardColor): color is CardColor {
  return color !== "black";
}

/** A board side with its true type (base sides have no board effects). */
export function getAnySide(player: Pick<PlayerState, "wonderId" | "side">): ExpansionWonderSide {
  const exp = EXPANSION_WONDER_BY_ID.get(player.wonderId);
  if (exp) return exp.sides[player.side];
  const base = WONDER_BY_ID.get(player.wonderId);
  if (!base) throw new Error(`Unknown wonder: ${player.wonderId}`);
  const side = base.sides[player.side];
  return { initialResource: side.initialResource, boardEffects: [], stages: side.stages };
}
