import type { Age } from "../../types";

/**
 * Every tunable of the heuristic AI (Architect), in VP-equivalents. One
 * object so the bench (`bench.ts`) can try a variant against the default on
 * paired seeds; change a value only when the bench's interval clears zero
 * (notes in `scratch/bench/7-wonders/NOTES.md`).
 */
export interface HeuristicWeights {
  /** Coins one VP is worth when paying for a future need, by Age (cheaper early: coins buy builds). */
  readonly coinPerVP: Readonly<Record<Age, number>>;
  /** Extra VP per coin held (up to `liquidityCap`), by Age: cash that keeps trading open. */
  readonly liquidityPerCoin: Readonly<Record<Age, number>>;
  readonly liquidityCap: number;
  /** Share of the picks still to come that will pay a typical card's cost. */
  readonly buildRate: number;
  /** How likely each remaining wonder stage is to be built (its cost is a need). */
  readonly stageWeight: number;
  /** A need nobody at the table can supply, at any price, in VP. */
  readonly impossibleVP: number;
  /** Military: the war at this Age's end is read with this spread (shields)… */
  readonly tauNow: number;
  /** …plus this much per pick left before it… */
  readonly tauPerPick: number;
  /** …and a later Age's war with this spread per Age away. */
  readonly tauPerAge: number;
  /** Science: how much of the convex upside of greens still to come counts. */
  readonly pSci: number;
  /** Greens a city can still expect per pick left. */
  readonly sciGreensPerPick: number;
  /** Chains: how likely a chained card reaches this city's hand in time. */
  readonly pChain: number;
  /** What getting the chained card at all is worth beyond the coins it saves. */
  readonly chainBaseVP: number;
  /** A free build (Olympia) still to come. */
  readonly freeBuildVP: number;
  /** Babylon B's seventh card, per Age still to end. */
  readonly seventhVP: number;
  /** Halikarnassos: building a card from the discard pile now. */
  readonly discardPickVP: number;
  /** Edifice: how many joins each other city makes per pick left. */
  readonly edificeJoinRate: number;
  /** Hate-drafting: share of the next city's loss counted as my gain, by table size. */
  readonly denial: Readonly<Record<number, number>>;
  /** Coins paid to a neighbour count against me at this share of their VP worth… */
  readonly feeding: number;
  /** …raised by this factor when that neighbour is leading. */
  readonly leaderBoost: number;
}

export const WEIGHTS: HeuristicWeights = {
  coinPerVP: { 1: 2, 2: 2.5, 3: 3 },
  liquidityPerCoin: { 1: 0.12, 2: 0.08, 3: 0.02 },
  liquidityCap: 8,
  buildRate: 1.25,
  stageWeight: 0.8,
  impossibleVP: 4,
  tauNow: 0.5,
  tauPerPick: 0.2,
  tauPerAge: 2,
  pSci: 0.5,
  sciGreensPerPick: 0.15,
  pChain: 0.1,
  chainBaseVP: 1,
  freeBuildVP: 2,
  seventhVP: 2,
  discardPickVP: 3,
  edificeJoinRate: 0.25,
  denial: { 3: 0.5, 4: 0.4, 5: 0.35, 6: 0.3, 7: 0.25 },
  feeding: 0.3,
  leaderBoost: 0.5,
};
