/**
 * Read-only queries over a seat's board in a Leaders / Cities / Armada game: every
 * effect in play (Age cards, built stages in the order built, the board itself,
 * recruited Leaders, Islands), shields, naval strength, commercial level, science.
 */
import { scoreScience } from "../scoring";
import type {
  Age,
  CardId,
  Fleet,
  GameState,
  PlayerState,
  ResourceType,
  ScienceSymbol,
} from "../types";
import { cardIdName, FLEETS, leftOf, rightOf, SCIENCE_SYMBOLS } from "../types";
import { TRACK_SPACES } from "./armada";
import { getAnyCardDef, getAnySide, getIslandDef, getLeaderDef } from "./defs";
import type { ExpansionCardColor, ExpansionEffect } from "./types";

export type EffectSource = "card" | "stage" | "board" | "leader" | "island";

export interface SourcedEffect {
  effect: ExpansionEffect;
  source: EffectSource;
  /** The card / Leader / Island name, or the board id. */
  name: string;
  /** Age cards only. */
  color?: ExpansionCardColor;
}

/** Indexes of the built stages, in the order built (Siracusa builds in any order). */
export function builtStageIndexes(p: PlayerState): number[] {
  return p.stageOrder ?? Array.from({ length: p.stagesBuilt }, (_, i) => i);
}

/** The next stage indexes a seat may build (every unbuilt one on an any-order side). */
export function buildableStages(p: PlayerState): number[] {
  const side = getAnySide(p);
  const built = new Set(builtStageIndexes(p));
  const open = side.stages.map((_, i) => i).filter((i) => !built.has(i));
  return side.anyOrder ? open : open.slice(0, 1);
}

export function stageEffects(p: PlayerState, stage: number): readonly ExpansionEffect[] {
  return getAnySide(p).stages[stage]?.effects ?? [];
}

const EFFECTS_CACHE = new WeakMap<PlayerState, { key: string; effects: SourcedEffect[] }>();

/**
 * Every effect in play for a seat. Cached per seat object; the key catches the
 * in-place appends and removals a transition makes on its working copy.
 */
export function playerEffects(p: PlayerState): SourcedEffect[] {
  const key = `${p.wonderId}${p.side}|${p.tableau.length}|${p.stagesBuilt}|${p.stageOrder?.join(".") ?? ""}|${p.leaders?.join(",") ?? ""}|${p.islands?.length ?? 0}`;
  const hit = EFFECTS_CACHE.get(p);
  if (hit && hit.key === key) return hit.effects;
  const effects = collectEffects(p);
  EFFECTS_CACHE.set(p, { key, effects });
  return effects;
}

function collectEffects(p: PlayerState): SourcedEffect[] {
  const out: SourcedEffect[] = [];
  for (const id of p.tableau) {
    const def = getAnyCardDef(cardIdName(id));
    for (const effect of def.effects) {
      out.push({ effect, source: "card", name: def.name, color: def.color });
    }
  }
  const side = getAnySide(p);
  for (const i of builtStageIndexes(p)) {
    for (const effect of side.stages[i].effects)
      out.push({ effect, source: "stage", name: p.wonderId });
  }
  for (const effect of side.boardEffects) out.push({ effect, source: "board", name: p.wonderId });
  for (const name of p.leaders ?? []) {
    for (const effect of getLeaderDef(name).effects) out.push({ effect, source: "leader", name });
  }
  for (const name of p.islands ?? []) {
    for (const effect of getIslandDef(name).effects) out.push({ effect, source: "island", name });
  }
  return out;
}

/** The effects of one kind in play, typed. */
export function effectsOfKind<K extends ExpansionEffect["kind"]>(
  p: PlayerState,
  kind: K,
): Extract<ExpansionEffect, { kind: K }>[] {
  return playerEffects(p)
    .map((s) => s.effect)
    .filter((e): e is Extract<ExpansionEffect, { kind: K }> => e.kind === kind);
}

export function hasEffect(p: PlayerState, kind: ExpansionEffect["kind"]): boolean {
  return playerEffects(p).some((s) => s.effect.kind === kind);
}

export function countCardColor(p: PlayerState, color: ExpansionCardColor): number {
  return p.tableau.filter((id) => getAnyCardDef(cardIdName(id)).color === color).length;
}

export function shieldsOf(p: PlayerState): number {
  let shields = p.bonusShields;
  for (const { effect } of playerEffects(p))
    if (effect.kind === "shields") shields += effect.amount;
  return shields;
}

// ── Armada: the Shipyard ─────────────────────────────────────────────────────

export function fleetPosition(p: PlayerState, fleet: Fleet): number {
  return p.fleets?.[fleet] ?? 0;
}

export const LAST_SPACE = 6;

/** Naval strength: naval symbols on cards, Islands, the board and the Shipyard. */
export function navalStrengthOf(p: PlayerState): number {
  let strength = 0;
  for (const { effect } of playerEffects(p)) {
    if (effect.kind === "naval-strength") strength += effect.amount;
  }
  if (p.fleets) {
    for (const fleet of FLEETS) strength += TRACK_SPACES[fleet][p.fleets[fleet]].navalStrength ?? 0;
  }
  return strength;
}

export function commercialLevelOf(p: PlayerState): number {
  return p.fleets ? (TRACK_SPACES.yellow[p.fleets.yellow].commercialLevel ?? 0) : 0;
}

export function blueFleetPoints(p: PlayerState): number {
  return p.fleets ? (TRACK_SPACES.blue[p.fleets.blue].points ?? 0) : 0;
}

// ── Military tokens ──────────────────────────────────────────────────────────

/** Military Victory tokens held (conflict wins, Raiders, Nitocris; Edifice tokens too). */
export function victoryTokensOf(p: PlayerState): number[] {
  return [...p.militaryTokens.filter((t) => t > 0), ...p.victoryTokens];
}

export function defeatTokensOf(p: PlayerState): number[] {
  return p.militaryTokens.filter((t) => t < 0);
}

// ── Science ──────────────────────────────────────────────────────────────────

export interface ScienceInputs {
  counts: Record<ScienceSymbol, number>;
  /** Any symbol (Scientists Guild, Babylon, Golden Archipelago). */
  wildcards: number;
  /** One more copy of your most numerous symbol (Cabinet of Explorers, Enheduanna, …). */
  extraMost: number;
  /** Replace one symbol with any (Aganice). */
  replace: number;
  /** For each copier (Pigeonhole, …): the symbols it may copy from a neighbour's Green cards. */
  copies: ScienceSymbol[][];
  /** VP per complete set on top of the 7 (Aristotle). */
  setBonus: number;
}

function greenSymbols(p: PlayerState): ScienceSymbol[] {
  const out = new Set<ScienceSymbol>();
  for (const id of p.tableau) {
    const def = getAnyCardDef(cardIdName(id));
    if (def.color !== "green") continue;
    for (const e of def.effects) if (e.kind === "science") out.add(e.symbol);
  }
  return [...out];
}

export function scienceInputs(state: GameState, seat: number): ScienceInputs {
  const p = state.players[seat];
  const counts: Record<ScienceSymbol, number> = { gear: 0, compass: 0, tablet: 0 };
  let wildcards = 0;
  let extraMost = 0;
  let replace = 0;
  let setBonus = 0;
  let copiers = 0;
  for (const { effect } of playerEffects(p)) {
    if (effect.kind === "science") counts[effect.symbol]++;
    else if (effect.kind === "science-wildcard") wildcards++;
    else if (effect.kind === "science-extra-most") extraMost++;
    else if (effect.kind === "science-replace") replace++;
    else if (effect.kind === "points-per-science-set") setBonus += effect.amount;
    else if (effect.kind === "copy-neighbor-science") copiers++;
  }
  const n = state.playerCount;
  const neighbourSymbols = [
    ...new Set([
      ...greenSymbols(state.players[leftOf(seat, n)]),
      ...greenSymbols(state.players[rightOf(seat, n)]),
    ]),
  ];
  const copies = Array.from({ length: copiers }, () => neighbourSymbols);
  return { counts, wildcards, extraMost, replace, copies, setBonus };
}

function setScore(counts: Record<ScienceSymbol, number>, setBonus: number): number {
  const values = SCIENCE_SYMBOLS.map((s) => counts[s]);
  return scoreScience(counts, 0) + setBonus * Math.min(...values);
}

/**
 * The best science score: every choice (copies, wildcards, the extra copy of the
 * most numerous symbol, a replaced symbol) taken at its best for the player —
 * `LEADERS.md` Rulings. n identical symbols score n² for any n.
 */
export function bestScience(inputs: ScienceInputs): number {
  const add = (c: Record<ScienceSymbol, number>, s: ScienceSymbol, k = 1) => ({
    ...c,
    [s]: c[s] + k,
  });
  const withCopies = (c: Record<ScienceSymbol, number>, i: number): number => {
    if (i === inputs.copies.length) return withWild(c, inputs.wildcards);
    let best = withCopies(c, i + 1);
    for (const s of inputs.copies[i]) best = Math.max(best, withCopies(add(c, s), i + 1));
    return best;
  };
  const withWild = (c: Record<ScienceSymbol, number>, k: number): number => {
    if (k === 0) return withReplace(c, inputs.replace);
    let best = 0;
    for (const s of SCIENCE_SYMBOLS) best = Math.max(best, withWild(add(c, s), k - 1));
    return best;
  };
  const withReplace = (c: Record<ScienceSymbol, number>, k: number): number => {
    let best = withExtra(c, inputs.extraMost);
    if (k === 0) return best;
    for (const from of SCIENCE_SYMBOLS) {
      if (c[from] === 0) continue;
      for (const to of SCIENCE_SYMBOLS) {
        if (to === from) continue;
        best = Math.max(best, withReplace(add(add(c, from, -1), to), k - 1));
      }
    }
    return best;
  };
  const withExtra = (c: Record<ScienceSymbol, number>, k: number): number => {
    if (k === 0) return setScore(c, inputs.setBonus);
    const top = Math.max(...SCIENCE_SYMBOLS.map((s) => c[s]));
    let best = 0;
    for (const s of SCIENCE_SYMBOLS) {
      if (c[s] === top) best = Math.max(best, withExtra(add(c, s), k - 1));
    }
    return best;
  };
  return withCopies(inputs.counts, 0);
}

// ── Production ───────────────────────────────────────────────────────────────

/** The resource a board starts with (null: Roma). */
export function initialResourceOf(p: PlayerState): ResourceType | null {
  return getAnySide(p).initialResource;
}

export function ageOf(state: GameState): Age {
  return state.age;
}

export function cardNameOf(id: CardId): string {
  return cardIdName(id);
}
