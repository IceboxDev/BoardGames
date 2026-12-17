/**
 * End scoring of a Leaders / Cities / Armada game: the base categories (with the
 * science choices at their best), plus Leaders, Black cards, Debt, the Blue Fleet,
 * Naval tokens and Islands. With Armada each Purple card scores at most 10.
 */
import type { ScoreBreakdown } from "../scoring";
import { scoreEdifice } from "../scoring";
import type { CardColor, GameState, PlayerState } from "../types";
import { CARD_COLORS, leftOf, rightOf } from "../types";
import {
  bestScience,
  blueFleetPoints,
  commercialLevelOf,
  countCardColor,
  defeatTokensOf,
  playerEffects,
  scienceInputs,
  victoryTokensOf,
} from "./board";
import { getAnySide } from "./defs";
import { entombedPoints } from "./leaders-engine";
import type { ExpansionEffect } from "./types";

/** Purple cards score at most this each with Armada. */
export const ARMADA_PURPLE_CAP = 10;

function neighbours(state: GameState, seat: number): PlayerState[] {
  const n = state.playerCount;
  return [state.players[leftOf(seat, n)], state.players[rightOf(seat, n)]];
}

function scopeCount(
  state: GameState,
  seat: number,
  scopes: readonly ("self" | "left" | "right")[],
  count: (p: PlayerState) => number,
): number {
  const n = state.playerCount;
  return scopes.reduce((sum, scope) => {
    const idx = scope === "self" ? seat : scope === "left" ? leftOf(seat, n) : rightOf(seat, n);
    return sum + count(state.players[idx]);
  }, 0);
}

/** End-game points of one effect for `seat`. */
export function effectPoints(state: GameState, seat: number, effect: ExpansionEffect): number {
  const me = state.players[seat];
  switch (effect.kind) {
    case "points":
      return effect.amount;
    case "points-per-card":
      return (
        effect.amount *
        scopeCount(state, seat, effect.scopes, (p) => countCardColor(p, effect.color))
      );
    case "points-per-stage":
      return effect.amount * scopeCount(state, seat, effect.scopes, (p) => p.stagesBuilt);
    case "points-if-wonder-complete":
      return me.stagesBuilt === getAnySide(me).stages.length ? effect.amount : 0;
    case "points-per-black-card":
      return effect.amount * countCardColor(me, "black");
    case "points-per-victory-token":
      return (
        effect.amount *
        victoryTokensOf(me).filter(
          (t) => effect.tokenValue === undefined || t === effect.tokenValue,
        ).length
      );
    case "points-per-stage-built":
      return effect.amount * me.stagesBuilt;
    case "points-per-color-set":
      return effect.amount * Math.min(...effect.colors.map((c) => countCardColor(me, c)));
    case "points-per-coins":
      return effect.amount * Math.floor(me.coins / effect.per);
    case "points-if-only-leader":
      return (me.leaders ?? []).length === 1 ? effect.amount : 0;
    case "points-per-victory-pair": {
      const byValue = new Map<number, number>();
      for (const t of victoryTokensOf(me)) byValue.set(t, (byValue.get(t) ?? 0) + 1);
      let points = 0;
      for (const [value, k] of byValue) points += value * Math.floor(k / 2);
      return points;
    }
    case "points-if-most-coins":
      return neighbours(state, seat).every((p) => me.coins > p.coins) ? effect.amount : 0;
    case "points-if-most-color": {
      const mine = countCardColor(me, effect.color);
      return neighbours(state, seat).every((p) => mine > countCardColor(p, effect.color))
        ? effect.amount
        : 0;
    }
    case "points-if-no-defeats":
      return defeatTokensOf(me).length === 0 ? effect.amount : 0;
    case "points-per-commercial-level":
      return effect.amount * commercialLevelOf(me);
    case "points-per-island":
      return effect.amount * (me.islands ?? []).length;
    case "points-per-chosen-color": {
      const colors: (CardColor | "black")[] = [...CARD_COLORS, "black"];
      return effect.amount * Math.max(...colors.map((c) => countCardColor(me, c)));
    }
    default:
      return 0;
  }
}

export function scoreExpansionFinal(state: GameState): ScoreBreakdown[] {
  const flags = state.expansions;
  return state.players.map((p, i) => {
    const b = {
      military: p.militaryTokens.reduce((a, t) => a + t, 0),
      coins: Math.floor(p.coins / 3),
      wonder: 0,
      civilian: 0,
      commercial: 0,
      guilds: 0,
      science: bestScience(scienceInputs(state, i)),
      edifice: scoreEdifice(state, i),
      leaders: entombedPoints(p),
      black: 0,
      debt: 0 - (p.debt ?? 0),
      fleet: blueFleetPoints(p),
      naval: (p.navalTokens ?? []).reduce((a, t) => a + t, 0),
      islands: 0,
    };
    const purple = new Map<string, number>();
    for (const { effect, source, name, color } of playerEffects(p)) {
      const points = effectPoints(state, i, effect);
      if (points === 0) continue;
      if (source === "stage" || source === "board") b.wonder += points;
      else if (source === "leader") b.leaders += points;
      else if (source === "island") b.islands += points;
      else if (color === "blue") b.civilian += points;
      else if (color === "yellow") b.commercial += points;
      else if (color === "purple") purple.set(name, (purple.get(name) ?? 0) + points);
      else if (color === "black") b.black += points;
      else b.civilian += points;
    }
    for (const points of purple.values()) {
      b.guilds += flags?.armada ? Math.min(ARMADA_PURPLE_CAP, points) : points;
    }
    const breakdown: ScoreBreakdown = {
      military: b.military,
      coins: b.coins,
      wonder: b.wonder,
      civilian: b.civilian,
      commercial: b.commercial,
      guilds: b.guilds,
      science: b.science,
      edifice: b.edifice,
      total: 0,
      ...(flags?.leaders && { leaders: b.leaders }),
      ...(flags?.cities && { black: b.black, debt: b.debt }),
      ...(flags?.armada && { fleet: b.fleet, naval: b.naval, islands: b.islands }),
    };
    breakdown.total =
      b.military +
      b.coins +
      b.wonder +
      b.civilian +
      b.commercial +
      b.guilds +
      b.science +
      b.edifice +
      (flags?.leaders ? b.leaders : 0) +
      (flags?.cities ? b.black + b.debt : 0) +
      (flags?.armada ? b.fleet + b.naval + b.islands : 0);
    return breakdown;
  });
}
