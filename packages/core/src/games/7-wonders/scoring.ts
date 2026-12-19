import { builtStageEffects, countColor, scienceProfile } from "./board";
import { getCardDef } from "./cards";
import { getEdificeDef } from "./edifice";
import { scoreExpansionFinal } from "./expansions/scoring";
import type { CardEffect, GameState, PlayerState, ScienceSymbol, WonderStageEffect } from "./types";
import { cardIdName, leftOf, rightOf, SCIENCE_SYMBOLS } from "./types";
import { getWonderDef } from "./wonders";

export interface ScoreBreakdown {
  military: number;
  coins: number;
  wonder: number;
  civilian: number;
  commercial: number;
  guilds: number;
  science: number;
  /** Edifice expansion: victory tokens + end-game rewards + debt tokens. 0 otherwise. */
  edifice: number;
  // ── Present only in a game with that expansion (expansions/scoring.ts) ──
  /** Leaders: recruited Leaders' points and Abu Simbel's entombed Leaders. */
  leaders?: number;
  /** Cities: the Black cards' points. */
  black?: number;
  /** Cities: −1 per Debt token. */
  debt?: number;
  /** Armada: the Blue Fleet's points. */
  fleet?: number;
  /** Armada: Naval Victory and Defeat tokens. */
  naval?: number;
  /** Armada: the Islands' points. */
  islands?: number;
  total: number;
}

export interface SevenWondersResult {
  breakdowns: ScoreBreakdown[];
  totals: number[];
  winner: number;
  /** Every seat level with the winner on both points and coins: they share the victory. */
  winners: number[];
}

/**
 * Science: n^2 per symbol plus 7 per complete set. Wildcards (Scientists
 * Guild, Babylon stages) are assigned by trying every combination and keeping
 * the best — always optimal for the player, matching digital implementations.
 */
export function scoreScience(counts: Record<ScienceSymbol, number>, wildcards: number): number {
  if (wildcards === 0) {
    const values = SCIENCE_SYMBOLS.map((s) => counts[s]);
    return values.reduce((sum, n) => sum + n * n, 0) + 7 * Math.min(...values);
  }
  let best = 0;
  for (const symbol of SCIENCE_SYMBOLS) {
    const next = { ...counts, [symbol]: counts[symbol] + 1 };
    best = Math.max(best, scoreScience(next, wildcards - 1));
  }
  return best;
}

function pointEffects(player: PlayerState): Array<{
  effect: CardEffect | WonderStageEffect;
  source: "blue" | "yellow" | "purple" | "wonder" | "other";
}> {
  const entries: Array<{
    effect: CardEffect | WonderStageEffect;
    source: "blue" | "yellow" | "purple" | "wonder" | "other";
  }> = [];
  for (const id of player.tableau) {
    const def = getCardDef(cardIdName(id));
    const source =
      def.color === "blue"
        ? "blue"
        : def.color === "yellow"
          ? "yellow"
          : def.color === "purple"
            ? "purple"
            : "other";
    for (const effect of def.effects) entries.push({ effect, source });
  }
  for (const effect of builtStageEffects(player)) entries.push({ effect, source: "wonder" });
  return entries;
}

function scopeTargets(
  state: GameState,
  playerIndex: number,
  scopes: readonly ("self" | "left" | "right")[],
): PlayerState[] {
  return scopes.map((scope) => {
    if (scope === "self") return state.players[playerIndex];
    const idx =
      scope === "left"
        ? leftOf(playerIndex, state.playerCount)
        : rightOf(playerIndex, state.playerCount);
    return state.players[idx];
  });
}

function endGamePoints(
  effect: CardEffect | WonderStageEffect,
  state: GameState,
  playerIndex: number,
): number {
  switch (effect.kind) {
    case "points":
      return effect.amount;
    case "points-per-card":
      return (
        effect.amount *
        scopeTargets(state, playerIndex, effect.scopes).reduce(
          (sum, p) => sum + countColor(p, effect.color),
          0,
        )
      );
    case "points-per-stage":
      return (
        effect.amount *
        scopeTargets(state, playerIndex, effect.scopes).reduce((sum, p) => sum + p.stagesBuilt, 0)
      );
    case "points-if-wonder-complete": {
      const player = state.players[playerIndex];
      const stages = getWonderDef(player.wonderId).sides[player.side].stages.length;
      return player.stagesBuilt === stages ? effect.amount : 0;
    }
    default:
      return 0;
  }
}

export function scoreFinal(state: GameState): ScoreBreakdown[] {
  if (state.expansions) return scoreExpansionFinal(state);
  return state.players.map((player, i) => {
    const military = player.militaryTokens.reduce((a, b) => a + b, 0);
    const coins = Math.floor(player.coins / 3);

    let wonder = 0;
    let civilian = 0;
    let commercial = 0;
    let guilds = 0;
    for (const { effect, source } of pointEffects(player)) {
      const points = endGamePoints(effect, state, i);
      if (source === "blue") civilian += points;
      else if (source === "yellow") commercial += points;
      else if (source === "purple") guilds += points;
      else if (source === "wonder") wonder += points;
    }

    const { counts, wildcards } = scienceProfile(player);
    const science = scoreScience(counts, wildcards);

    const edifice = scoreEdifice(state, i);

    const total = military + coins + wonder + civilian + commercial + guilds + science + edifice;
    return { military, coins, wonder, civilian, commercial, guilds, science, edifice, total };
  });
}

/** Best end-game value of any single guild the player OWNS (for Agora's duplicate). */
function bestOwnGuildValue(state: GameState, playerIndex: number): number {
  const player = state.players[playerIndex];
  let best = 0;
  for (const id of player.tableau) {
    const def = getCardDef(cardIdName(id));
    if (def.color !== "purple") continue;
    let value = 0;
    for (const effect of def.effects) {
      if (effect.kind === "science-wildcard") {
        const { counts, wildcards } = scienceProfile(player);
        value += scoreScience(counts, wildcards + 1) - scoreScience(counts, wildcards);
      } else {
        value += endGamePoints(effect, state, playerIndex);
      }
    }
    best = Math.max(best, value);
  }
  return best;
}

/** Edifice expansion scoring: VP tokens + built-project end-game rewards + debt. */
export function scoreEdifice(state: GameState, playerIndex: number): number {
  const player = state.players[playerIndex];
  let points = player.victoryTokens.reduce((a, b) => a + b, 0);
  points += player.debtTokens.reduce((a, b) => a + b, 0);

  for (const slot of state.edifices ?? []) {
    if (slot.status !== "built" || !slot.participants.includes(playerIndex)) continue;
    for (const reward of getEdificeDef(slot.card).reward) {
      switch (reward.kind) {
        case "points-per-wonder-stage":
          points += player.stagesBuilt;
          break;
        case "points-per-blue":
          points += countColor(player, "blue");
          break;
        case "points-per-color":
          points += distinctColors(player);
          break;
        case "points-per-brown-grey-set":
          points +=
            reward.amount * Math.min(countColor(player, "brown"), countColor(player, "grey"));
          break;
        case "duplicate-guild":
          points += bestOwnGuildValue(state, playerIndex);
          break;
        // coins/shield/victory-token/production/remove-defeats resolved on construction.
        default:
          break;
      }
    }
  }
  return points;
}

function distinctColors(player: PlayerState): number {
  const colors = new Set(player.tableau.map((id) => getCardDef(cardIdName(id)).color));
  return colors.size;
}

/** Winner: highest total, ties broken by most coins, then lowest seat index. */
export function determineWinner(state: GameState, breakdowns: ScoreBreakdown[]): number {
  let winner = 0;
  for (let i = 1; i < breakdowns.length; i++) {
    const better =
      breakdowns[i].total > breakdowns[winner].total ||
      (breakdowns[i].total === breakdowns[winner].total &&
        state.players[i].coins > state.players[winner].coins);
    if (better) winner = i;
  }
  return winner;
}

/**
 * Every winner: the seats with the most points and, among them, the most coins. Seats
 * level on both share the victory (rulebook), as `getOutcome` ranks them.
 */
/** The log's `winners` field: present only when the victory is shared. */
export function sharedWinners(winners: number[]): { winners?: number[] } {
  return winners.length > 1 ? { winners } : {};
}

export function winnersOf(state: GameState, breakdowns: ScoreBreakdown[]): number[] {
  const w = determineWinner(state, breakdowns);
  const top = breakdowns[w].total;
  const coins = state.players[w].coins;
  return breakdowns.flatMap((b, i) =>
    b.total === top && state.players[i].coins === coins ? [i] : [],
  );
}
