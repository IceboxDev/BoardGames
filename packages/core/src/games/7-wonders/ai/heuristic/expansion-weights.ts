/**
 * Mason's tunables for Leaders / Cities / Armada, in VP-equivalents. Untuned
 * defaults set by hand and checked on the paired bench (`expansion-bench.ts`);
 * the base weights (`HeuristicWeights`) keep their tuned values. Never read in a
 * base game. Each one is used in `expansion-eval.ts` (the C++ port mirrors it).
 * Mason (`tunedWeights`) plays `tuned.gen.ts` TUNED_EXPANSION: these with the
 * Armada-only ones CMA-ES tuned per table size (`sw7 xtune`, 2026-12-16).
 */
export interface ExpansionWeights {
  /** Share of the picks still to come that build an Age card (not a stage or a sale). */
  readonly buildShare: number;
  /** Naval Conflict: strengths compared with this spread now… */
  readonly navalTauNow: number;
  /** …plus this much per pick left before this Age's conflict… */
  readonly navalTauPerPick: number;
  /** …and a later Age's with this spread per Age away. */
  readonly navalTauPerAge: number;
  /** A resource discount on a colour (Archimedes & co.): VP saved per card of it still to build. */
  readonly discountVP: number;
  /** A card built free by an effect (Ramses, Caligula): VP saved per such card. */
  readonly freeCardVP: number;
  /** Share of the end-game points a per-card / per-stage effect will still collect from builds ahead. */
  readonly growthShare: number;
  /** Share of the picks ahead that are chain builds (Vitruvius). */
  readonly chainRate: number;
  /** Share of the picks ahead that gain Coins from the reserve (Berenice). */
  readonly gainRate: number;
  /** Purchases from each neighbour per pick ahead (Hatshepsut). */
  readonly buyRate: number;
  /** Free Fleet steps ahead per pick (Wonderous Oasis, the Naval discount). */
  readonly advanceRate: number;
  /** A Fleet step: its worth in VP beyond what the step itself shows (Lost Island, discounts). */
  readonly fleetStepVP: number;
  /** Commercial level: VP of Coin losses (Taxes) it saves, per level per Age still to play. */
  readonly commercialVP: number;
  /** Foggy Island: VP of Tax / Pirate losses avoided per Age still to play. */
  readonly immunityVP: number;
  /** A Coin another seat must lose (paid or taken as Debt): its VP cost to them. */
  readonly owedVP: number;
  /** One VP lost by an opponent counts as this share of a VP for me, times 2 / (seats − 1). */
  readonly harmShare: number;
  /** A Leader kept in hand: this share of what recruiting it later is worth. */
  readonly holdShare: number;
  /** "More than each neighbour" Leaders: the lead read with this spread per pick ahead. */
  readonly mostTauPerPick: number;
  /** An Island of each level, kept: what one is worth on average beside its own points. */
  readonly islandVP: Readonly<Record<1 | 2 | 3, number>>;
  /** The next Island on the Green track counts at this share per step still to take. */
  readonly islandReach: number;
  /** A build from the discard pile owed to me (Solomon, Forging Agency). */
  readonly discardBuildVP: number;
}

export const EXPANSION_WEIGHTS: ExpansionWeights = {
  buildShare: 0.7,
  navalTauNow: 0.6,
  navalTauPerPick: 0.35,
  navalTauPerAge: 2.5,
  discountVP: 0.6,
  freeCardVP: 1.5,
  growthShare: 0.6,
  chainRate: 0.12,
  gainRate: 0.5,
  buyRate: 0.35,
  advanceRate: 0.15,
  fleetStepVP: 1,
  commercialVP: 0.25,
  immunityVP: 0.6,
  owedVP: 0.45,
  harmShare: 0.5,
  holdShare: 0.7,
  discardBuildVP: 2.5,
  mostTauPerPick: 0.15,
  islandVP: { 1: 2.5, 2: 3.5, 3: 5 },
  islandReach: 0.5,
};
