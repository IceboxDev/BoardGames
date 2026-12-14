/**
 * The learned AI's view of a position: the 943 numbers its network reads, a
 * port of `valueFeatures` in cpp/seven-wonders/src/value.cpp (the net was
 * trained on the C++ ones, so every value here must be the same float32).
 *
 * One block of 132 per seat, seats in order round the table from `seat`
 * (empty blocks past the table size), then the Age, the turn, the table size,
 * this Age's Edifice status and the passing direction.
 *
 * Only the seat's OWN hand is read. The C++ features list every hand (they
 * were built for sampled worlds); the live AI sees what a player sees, so the
 * other seats' hand blocks stay zero — the `rlhide=1` setting it was
 * benchmarked with (research/7-wonders/NOTES.md, 2026-12-14).
 */
import { builtStageEffects, countColor, countShields, scienceProfile } from "../../board";
import { CARDS, GUILDS, getCardDef } from "../../cards";
import { getOwnProduction, getTradeableProduction } from "../../payment";
import { scoreFinal } from "../../scoring";
import type {
  CardColor,
  CardEffect,
  CardId,
  GameState,
  PlayerState,
  WonderStageEffect,
} from "../../types";
import { cardIdName, leftOf, rightOf } from "../../types";
import { getWonderDef } from "../../wonders";

export const MAX_SEATS = 7;
export const SEAT_FEATS = 44 + 8 + 80;
export const FEATS = SEAT_FEATS * MAX_SEATS + 3 + 6 + 5 + 3 + 2;

const COLORS: readonly CardColor[] = ["brown", "grey", "blue", "yellow", "red", "green", "purple"];

/** CardType index of the C++ engine: position in [...CARDS, ...GUILDS] by name and Age. */
const TYPE_INDEX = new Map<string, number>();
for (const [i, c] of [...CARDS, ...GUILDS].entries()) TYPE_INDEX.set(`${c.name}@${c.age}`, i);

export function cardTypeIndex(id: CardId): number {
  const age = id.slice(id.lastIndexOf("@") + 1);
  const idx = TYPE_INDEX.get(`${cardIdName(id)}@${Number.parseInt(age, 10)}`);
  if (idx === undefined) throw new Error(`no card type for ${id}`);
  return idx;
}

/** Trade discounts as 4 flags: raw left, raw right, manufactured left, manufactured right. */
function discountFlags(p: PlayerState): number {
  let f = 0;
  const scan = (e: CardEffect | WonderStageEffect) => {
    if (e.kind !== "trade-discount") return;
    const base = e.resources === "raw" ? 0 : 2;
    if (e.neighbors.includes("left")) f |= 1 << base;
    if (e.neighbors.includes("right")) f |= 1 << (base + 1);
  };
  for (const id of p.tableau) for (const e of getCardDef(cardIdName(id)).effects) scan(e);
  for (const e of builtStageEffects(p)) scan(e);
  return f;
}

const f32 = Math.fround;

/** The network's input for `seat` (Float32Array of FEATS). */
export function learnedFeatures(state: GameState, seat: number): Float32Array {
  const out = new Float32Array(FEATS);
  const n = state.playerCount;
  const shields = state.players.map(countShields);
  const scores = scoreFinal(state);
  const ed =
    state.edifices && state.age >= 1 && state.age <= 3 ? state.edifices[state.age - 1] : undefined;
  for (let k = 0; k < n; k++) {
    const i = (seat + k) % n;
    const p = state.players[i];
    const o = k * SEAT_FEATS;
    const stages = getWonderDef(p.wonderId).sides[p.side].stages.length;
    out[o + 0] = f32(p.coins / 10);
    out[o + 1] = f32(p.stagesBuilt / 4);
    out[o + 2] = f32((stages - p.stagesBuilt) / 4);
    out[o + 3] = f32(shields[i] / 10);
    for (const [c, color] of COLORS.entries()) out[o + 4 + c] = f32(countColor(p, color) / 5);
    const sci = scienceProfile(p);
    out[o + 11] = f32(sci.counts.gear / 4);
    out[o + 12] = f32(sci.counts.compass / 4);
    out[o + 13] = f32(sci.counts.tablet / 4);
    out[o + 14] = f32(sci.wildcards / 2);
    out[o + 15] = f32(p.militaryTokens.reduce((a, b) => a + b, 0) / 10);
    const sb = scores[i];
    out[o + 16] = f32(sb.total / 60);
    out[o + 17] = f32(p.tableau.length / 20);
    for (const { mask } of getOwnProduction(state, i))
      for (let r = 0; r < 7; r++) if (mask & (1 << r)) out[o + 18 + r] += 0.25;
    for (const { mask } of getTradeableProduction(state, i))
      for (let r = 0; r < 7; r++) if (mask & (1 << r)) out[o + 25 + r] += 0.25;
    const d = discountFlags(p);
    for (let b = 0; b < 4; b++) out[o + 32 + b] = (d >> b) & 1;
    if (ed?.participants.includes(i)) out[o + 36] = 1;
    out[o + 37] = f32(p.victoryTokens.reduce((a, b) => a + b, 0) / 10);
    out[o + 38] = f32(p.debtTokens.reduce((a, b) => a + b, 0) / 10);
    out[o + 39] = f32(p.bonusShields / 5);
    out[o + 40] = f32(state.hands[i].length / 7);
    out[o + 41] = 1;
    out[o + 42] = f32((shields[i] - shields[leftOf(i, n)]) / 5);
    out[o + 43] = f32((shields[i] - shields[rightOf(i, n)]) / 5);
    const parts = [
      sb.military,
      sb.coins,
      sb.wonder,
      sb.civilian,
      sb.commercial,
      sb.guilds,
      sb.science,
      sb.edifice,
    ];
    for (const [q, v] of parts.entries()) out[o + 44 + q] = f32(v / 20);
    if (k === 0) for (const id of state.hands[i]) out[o + 52 + cardTypeIndex(id)] += 1;
  }
  const g = SEAT_FEATS * MAX_SEATS;
  if (state.age >= 1 && state.age <= 3) out[g + state.age - 1] = 1;
  if (state.turn >= 1 && state.turn <= 6) out[g + 3 + state.turn - 1] = 1;
  out[g + 9 + (n - 3)] = 1;
  if (ed) out[g + 14 + (ed.status === "project" ? 0 : ed.status === "built" ? 1 : 2)] = 1;
  out[g + 17 + (state.age !== 2 ? 0 : 1)] = 1;
  return out;
}
