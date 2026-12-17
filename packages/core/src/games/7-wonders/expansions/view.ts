/**
 * What a seat sees of the Leaders / Cities / Armada state (only in a game with
 * one of them: a base game's view has none of these fields). Hidden: the other
 * seats' Leader hands and draft hands, Island offers, the decks' order.
 */
import type { ExpansionFlags, ExpansionStep, Fleet, GameState, ScienceSymbol } from "../types";
import { commercialLevelOf, navalStrengthOf, scienceInputs, shieldsOf } from "./board";

export interface ExpansionBoardView {
  /** Recruited Leaders, face up (Leaders). */
  leaders?: string[];
  /** Leaders laid face down under Abu Simbel. */
  entombed?: string[];
  /** Leaders still in hand (count only). */
  leaderHandCount?: number;
  /** Cities: Diplomacy tokens held, Debt tokens taken. */
  diplomacy?: number;
  debt?: number;
  /** Stage indexes in the order built (Siracusa builds in any order). */
  stageOrder: number[];
  /** Armada. */
  shipyard?: number;
  fleets?: Record<Fleet, number>;
  islands?: string[];
  navalTokens?: number[];
  navalStrength?: number;
  commercialLevel?: number;
  /** Extra science on top of `scienceCounts`/`scienceWildcards`, scored at its best. */
  scienceExtras: {
    extraMost: number;
    replace: number;
    copies: number;
  };
}

export interface ExpansionMeView {
  /** Leaders in hand (Recruitment), and the draft hand while drafting. */
  leaderHand?: string[];
  leaderDraft?: string[];
  /** Islands offered to this seat (an `island` pending choice). */
  islandOffer?: string[];
  /** This seat's Coin loss to settle (a `coin-loss` step). */
  coinLoss?: number;
}

export interface ExpansionTableView {
  expansions: ExpansionFlags;
  step?: ExpansionStep;
  /** Armada: Boarding tokens given this Age. */
  boardings?: { from: number; to: number }[];
  /** Armada: cards left in each Island deck. */
  islandDeckSizes?: { 1: number; 2: number; 3: number };
}

export function expansionBoardView(
  gs: GameState,
  seat: number,
): ExpansionBoardView & {
  shields: number;
  scienceCounts: Record<ScienceSymbol, number>;
  scienceWildcards: number;
} {
  const p = gs.players[seat];
  const sci = scienceInputs(gs, seat);
  return {
    shields: shieldsOf(p),
    scienceCounts: sci.counts,
    scienceWildcards: sci.wildcards,
    scienceExtras: { extraMost: sci.extraMost, replace: sci.replace, copies: sci.copies.length },
    stageOrder: p.stageOrder ?? [],
    ...(p.leaders && {
      leaders: p.leaders,
      entombed: p.entombed ?? [],
      leaderHandCount: (p.leaderHand ?? []).length,
    }),
    ...(p.debt !== undefined && { diplomacy: p.diplomacy ?? 0, debt: p.debt }),
    ...(p.fleets && {
      shipyard: p.shipyard,
      fleets: p.fleets,
      islands: p.islands ?? [],
      navalTokens: p.navalTokens ?? [],
      navalStrength: navalStrengthOf(p),
      commercialLevel: commercialLevelOf(p),
    }),
  };
}

export function expansionMeView(gs: GameState, seat: number): ExpansionMeView {
  const p = gs.players[seat];
  return {
    ...(p.leaderHand && { leaderHand: p.leaderHand }),
    ...(gs.leaderDraft && { leaderDraft: gs.leaderDraft[seat] }),
    ...(gs.islandOffers?.[seat] && { islandOffer: gs.islandOffers[seat] ?? [] }),
    ...(gs.coinLoss && { coinLoss: gs.coinLoss[seat] }),
  };
}

export function expansionTableView(gs: GameState, flags: ExpansionFlags): ExpansionTableView {
  return {
    expansions: flags,
    ...(gs.step && { step: gs.step }),
    ...(gs.boardings && { boardings: gs.boardings }),
    ...(gs.islandDecks && {
      islandDeckSizes: {
        1: gs.islandDecks[1].length,
        2: gs.islandDecks[2].length,
        3: gs.islandDecks[3].length,
      },
    }),
  };
}
