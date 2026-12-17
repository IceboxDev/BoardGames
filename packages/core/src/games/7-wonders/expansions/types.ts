/**
 * Data types for the Leaders, Cities and Armada expansions (2020 second edition).
 *
 * Kept apart from the base `CardEffect` union on purpose: until an expansion's engine
 * lands, nothing in the base engine or the AIs may see these kinds. Rules for every
 * effect: `LEADERS.md`, `CITIES.md`, `ARMADA.md` beside this file.
 */
import type {
  Age,
  CardColor,
  Cost,
  EXPANSION_WONDER_IDS,
  ResourceType,
  ScienceSymbol,
  WonderStageEffect,
} from "../types";

/** A Black card's colour (Cities). Base cards keep `CardColor`. */
export type ExpansionCardColor = CardColor | "black";

import type { Fleet } from "../types";

export { FLEETS, type Fleet } from "../types";

/** The player two seats away: right of your right neighbour, left of your left one. */
export type FarSide = "right" | "left";

/** What triggers a Coin bonus (Leaders). */
export type CoinTrigger =
  | "victory-token"
  | "yellow-build"
  | "chain-build"
  | "black-build"
  | "wonder-stage";

export type ExpansionEffect =
  | WonderStageEffect
  // ── shared ──
  /** Military Victory token of this value (or the current Age's) into your city. */
  | { kind: "victory-token"; value: 1 | 3 | 5 | "age" }
  /** End: one extra copy of your most numerous science symbol. */
  | { kind: "science-extra-most" }
  /** Build one card from the discard pile free at the end of the turn. */
  | { kind: "build-from-discard"; source: "any" | "age-cards" }
  /** VP per own Military Victory token (any value, or only tokens of `tokenValue`). */
  | { kind: "points-per-victory-token"; amount: number; tokenValue?: 1 | 3 | 5 }
  | { kind: "coins-per-victory-token"; amount: number }
  /** Every other player (or only the neighbours) gains Coins. */
  | { kind: "gain-coins"; who: "others" | "neighbors"; amount: number }
  /** Every other player loses Coins (a Cities Coin loss: unpaid Coins become Debt). */
  | { kind: "others-lose-coins"; amount: number | "age" }
  | { kind: "others-lose-coins-per"; per: "victory-token" | "wonder-stage"; amount: number }
  // ── Cities ──
  | { kind: "diplomacy" }
  /** Each neighbour takes this many −1 Debt tokens (not a Coin loss). */
  | { kind: "neighbors-debt"; amount: number }
  /** End: copy one science symbol from a neighbour's Green cards. */
  | { kind: "copy-neighbor-science" }
  /** Buying a neighbour's Wonder starting resource costs this much less. */
  | { kind: "wonder-resource-discount"; amount: number }
  /** Once per turn, a resource bought from that neighbour costs 1 less. */
  | { kind: "neighbor-trade-discount"; neighbor: "left" | "right"; amount: number }
  /** Once per turn: one extra unit of a resource your Brown/Grey cards or Wonder produce. */
  | { kind: "extra-own-resource" }
  /** Once per turn: one unit of a resource your Brown/Grey cards and Wonder do not produce. */
  | { kind: "produce-missing-resource" }
  /** Wonder stages cost no resources (Coins still paid). */
  | { kind: "wonder-stages-no-resources" }
  | { kind: "coins-per-defeat-token"; amount: number }
  /** Per Black card in your own city (the base per-card effects take base colours only). */
  | { kind: "points-per-black-card"; amount: number }
  | { kind: "coins-per-black-card"; amount: number }
  | { kind: "discard-own-defeats" }
  // ── Leaders ──
  /** Build every card of this colour free (Ramses: purple). */
  | { kind: "free-color"; color: ExpansionCardColor }
  /** Once per Age, build a card of this colour free (Caligula: black). */
  | { kind: "free-color-once-per-age"; color: ExpansionCardColor }
  | { kind: "free-leaders" }
  /** Your Leaders cost `self` less, your neighbours' `neighbors` less (Roma Night). */
  | { kind: "leader-discount"; self: number; neighbors: number }
  /** Once per turn, buy any resource from the reserve for `price` Coins. */
  | { kind: "buy-from-reserve"; price: number }
  /** Gain Coins each time `on` happens; `othersLose` makes everyone else lose Coins too. */
  | { kind: "coins-on"; on: CoinTrigger; amount: number; othersLose?: number }
  /** Pay 1 fewer resource (your choice) for cards of a colour, or for Wonder stages. */
  | { kind: "resource-discount"; target: ExpansionCardColor | "wonder"; amount: number }
  | { kind: "points-per-stage-built"; amount: number }
  /** VP per complete set of one card of each listed colour. */
  | { kind: "points-per-color-set"; colors: readonly CardColor[]; amount: number }
  /** VP per complete set of the 3 science symbols, on top of the base 7. */
  | { kind: "points-per-science-set"; amount: number }
  /** VP per `per` Coins, on top of the base 1 per 3. */
  | { kind: "points-per-coins"; per: number; amount: number }
  /** Once per turn, +1 Coin when you gain Coins from the reserve (Berenice). */
  | { kind: "extra-coin-on-gain"; amount: number }
  /** Once per turn per neighbour, +1 Coin after buying from them (Hatshepsut). */
  | { kind: "coin-per-neighbor-purchase"; amount: number }
  /** Your Defeat tokens go to the winning neighbour (Tomyris). */
  | { kind: "defeats-to-winner" }
  /** Every other player discards one Victory token of their choice (Telesilla). */
  | { kind: "others-discard-victory" }
  /** End: replace one science symbol with any (Aganice). */
  | { kind: "science-replace" }
  | { kind: "points-if-no-defeats"; amount: number }
  /** End: VP if this is your only face-up Leader (Agrippina). */
  | { kind: "points-if-only-leader"; amount: number }
  /** End: per pair of identical Victory tokens, VP equal to their value (Gorgo). */
  | { kind: "points-per-victory-pair" }
  /** End: VP with strictly more Coins than each neighbour (Makeda). */
  | { kind: "points-if-most-coins"; amount: number }
  /** End: VP with strictly more cards of the colour than each neighbour. */
  | { kind: "points-if-most-color"; color: CardColor; amount: number }
  /** Roma Night: draw Leaders from the box into your hand. */
  | { kind: "draw-leaders"; amount: number }
  /** Roma Night: at once recruit one more Leader, paying its cost. */
  | { kind: "recruit-extra-leader" }
  /** Abu Simbel: lay a recruited Leader face down; end VP = double its cost. */
  | { kind: "entomb-leader" }
  // ── Armada ──
  | { kind: "naval-strength"; amount: number }
  /** Advance a Fleet one space free (a named one, or any). */
  | { kind: "advance-fleet"; fleet: Fleet | "any" }
  /** Advance `count` different Fleets one space each, free. */
  | { kind: "advance-fleets"; count: 2 | 3 }
  /** Everyone else loses Coins equal to their commercial level. */
  | { kind: "pirates" }
  /** Draw the top Island card of the level and keep it. */
  | { kind: "draw-island"; level: 1 | 2 | 3 }
  /** Buy resources from the player two seats away, `perTurn` times, `price` each. */
  | { kind: "buy-from-far"; side: FarSide; perTurn: number; price: number }
  /** Give a Boarding token to the player two seats away. */
  | { kind: "boarding"; side: FarSide }
  | { kind: "points-per-commercial-level"; amount: number }
  /** Island production: like `production`, but neighbours cannot buy it. */
  | { kind: "island-production"; resources: readonly ResourceType[] }
  /** Immune to Coin losses from Taxes and Pirates. */
  | { kind: "tax-immunity" }
  /** No Wonder Fleet; each Wonder stage advances a Fleet of your choice free. */
  | { kind: "wonder-advances-any-fleet" }
  /** Each Naval Construction costs 1 resource less (Coins still paid). */
  | { kind: "naval-construction-discount" }
  | { kind: "coin-per-fleet-advance"; amount: number }
  /** May sit out each Naval Conflict. */
  | { kind: "naval-opt-out" }
  | { kind: "points-per-island"; amount: number }
  /** End: VP per card of one colour of your choice. */
  | { kind: "points-per-chosen-color"; amount: number };

/** An Age card from Cities (black) or Armada (coloured). */
export interface ExpansionCardDef {
  name: string;
  age: Age;
  color: ExpansionCardColor;
  cost: Cost;
  effects: readonly ExpansionEffect[];
  /**
   * Armada only: player count from which the card may be drawn (printed "3+"/"4+").
   * Cities cards are all usable at any count.
   */
  minPlayers?: number;
}

export type LeaderDeck = "standard" | "expert" | "cities";

export interface LeaderDef {
  name: string;
  deck: LeaderDeck;
  /** Coins, or `"age"`: the current Age (1 / 2 / 3). */
  cost: number | "age";
  effects: readonly ExpansionEffect[];
}

export interface IslandDef {
  name: string;
  level: 1 | 2 | 3;
  effects: readonly ExpansionEffect[];
}

/** One step of a naval track (steps 1–6; step 0 is the start). */
export interface NavalStep {
  cost: Cost;
}

export interface ShipyardDef {
  /** 1–7 (the boards carry no printed number). */
  id: number;
  /** The track whose Fleet a Wonder stage may advance. */
  wonderTrack: Fleet;
  tracks: Record<Fleet, readonly NavalStep[]>;
}

/** What a Fleet's space gives (same on every Shipyard); index 0 = start space. */
export interface TrackSpace {
  navalStrength?: number;
  commercialLevel?: number;
  /** Coins gained when the Fleet arrives. */
  coins?: number;
  /** Tax raised at the end of the turn the Fleet arrives. */
  tax?: number;
  points?: number;
  /** Island level explored when the Fleet arrives. */
  island?: 1 | 2 | 3;
}

export type ExpansionWonderId = (typeof EXPANSION_WONDER_IDS)[number];

export interface ExpansionWonderSide {
  /** Null: no starting resource (Roma). */
  initialResource: ResourceType | null;
  /** Always-on effects of the board itself. */
  boardEffects: readonly ExpansionEffect[];
  stages: readonly { cost: Cost; effects: readonly ExpansionEffect[] }[];
  /** Siracusa: stages may be built in any order. */
  anyOrder?: boolean;
}

export interface ExpansionWonderDef {
  id: ExpansionWonderId;
  name: string;
  expansion: "leaders" | "cities" | "armada";
  sides: { A: ExpansionWonderSide; B: ExpansionWonderSide };
}

export type { ScienceSymbol };
