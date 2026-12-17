/**
 * The payment solver for a Leaders / Cities / Armada game. The base solver's
 * idea (assign every required unit to an unused production entry, keep the
 * Pareto-minimal coin splits) with the expansions' extra sources:
 *
 * - own: base production, Island production, Secret Warehouse (once a turn, one
 *   more unit of a resource your Brown/Grey cards or board make), Black Market
 *   (once a turn, one unit of a resource they do not make);
 * - neighbours: as the base game, Smuggler's Cache (−1 on their board's resource),
 *   the Clandestine Wharfs (once a turn, −1 on a purchase from that neighbour);
 * - two seats away: the Emporiums (1 Coin, once or twice a turn);
 * - the reserve: Bilkis (any resource for 1 Coin, once a turn).
 *
 * Resource discounts ("pay 1 fewer resource of your choice": Archimedes, …, Ancient
 * Oasis) are cost variants: the caller passes every way the cost may be reduced.
 */
import { tradeCostFor } from "../payment";
import type { Cost, GameState, PlayerState, ResourcePayment, ResourceType } from "../types";
import { cardIdName, leftOf, RESOURCE_TYPES, rightOf } from "../types";
import { builtStageIndexes, initialResourceOf, playerEffects } from "./board";
import { getAnyCardDef, getAnySide } from "./defs";
import type { ExpansionEffect } from "./types";

const BIT: Record<ResourceType, number> = Object.fromEntries(
  RESOURCE_TYPES.map((r, i) => [r, 1 << i]),
) as Record<ResourceType, number>;
const ALL = (1 << RESOURCE_TYPES.length) - 1;

const maskOf = (rs: readonly ResourceType[]) => rs.reduce((m, r) => m | BIT[r], 0);

/** Pools a unit can come from; the payment field each pays into. */
const POOLS = ["own", "left", "right", "farLeft", "farRight", "bank"] as const;
type Pool = (typeof POOLS)[number];

interface Entry {
  mask: number;
  pool: Pool;
  price: number;
}

function productionEntries(effect: ExpansionEffect): number[] {
  if (effect.kind === "island-production") return [maskOf(effect.resources)];
  if (effect.kind !== "production") return [];
  const mask = maskOf(effect.resources);
  const count = effect.resources.length === 1 ? (effect.count ?? 1) : 1;
  return Array.from({ length: count }, () => mask);
}

/** What a seat sells: its board's resource and its Brown/Grey cards (never Islands). */
export function tradeableMasks(p: PlayerState): { mask: number; board: boolean }[] {
  const out: { mask: number; board: boolean }[] = [];
  const initial = initialResourceOf(p);
  if (initial) out.push({ mask: BIT[initial], board: true });
  for (const id of p.tableau) {
    const def = getAnyCardDef(cardIdName(id));
    if (def.color !== "brown" && def.color !== "grey") continue;
    for (const e of def.effects)
      for (const m of productionEntries(e)) out.push({ mask: m, board: false });
  }
  return out;
}

/** Every unit a seat makes for its own builds. */
export function ownMasks(p: PlayerState): number[] {
  const out: number[] = [];
  const initial = initialResourceOf(p);
  if (initial) out.push(BIT[initial]);
  for (const id of p.tableau) {
    for (const e of getAnyCardDef(cardIdName(id)).effects) out.push(...productionEntries(e));
  }
  const side = getAnySide(p);
  for (const i of builtStageIndexes(p)) {
    for (const e of side.stages[i].effects) out.push(...productionEntries(e));
  }
  for (const set of p.bonusProduction) out.push(maskOf(set));
  for (const { effect, source } of playerEffects(p)) {
    if (source === "island") out.push(...productionEntries(effect));
  }
  // Secret Warehouse / Black Market: one more unit, once a turn.
  const made = tradeableMasks(p).reduce((m, e) => m | e.mask, 0);
  for (const { effect } of playerEffects(p)) {
    if (effect.kind === "extra-own-resource" && made) out.push(made);
    if (effect.kind === "produce-missing-resource" && (ALL & ~made) !== 0) out.push(ALL & ~made);
  }
  return out;
}

/** Own production as choose-one sets (for the view). */
export function ownProductionSets(p: PlayerState): ResourceType[][] {
  return ownMasks(p).map((m) => RESOURCE_TYPES.filter((r) => (m & BIT[r]) !== 0));
}

function firstResource(mask: number): ResourceType {
  return RESOURCE_TYPES.find((r) => (mask & BIT[r]) !== 0) ?? "wood";
}

interface Limits {
  farLeft: number;
  farRight: number;
  bank: number;
  /** Clandestine Wharf: once a turn, a purchase from that neighbour costs this much less. */
  wharfLeft: number;
  wharfRight: number;
}

const ENTRY_CACHE = new WeakMap<GameState, Map<number, { entries: Entry[]; limits: Limits }>>();

/** The units a seat can use, cached per state (a state is never changed in place). */
function entriesFor(state: GameState, seat: number): { entries: Entry[]; limits: Limits } {
  let bySeat = ENTRY_CACHE.get(state);
  if (!bySeat) {
    bySeat = new Map();
    ENTRY_CACHE.set(state, bySeat);
  }
  const hit = bySeat.get(seat);
  if (hit) return hit;
  const built = buildEntries(state, seat);
  bySeat.set(seat, built);
  return built;
}

function buildEntries(state: GameState, seat: number): { entries: Entry[]; limits: Limits } {
  const n = state.playerCount;
  const me = state.players[seat];
  const effects = playerEffects(me).map((s) => s.effect);
  const entries: Entry[] = ownMasks(me).map((mask) => ({ mask, pool: "own", price: 0 }));
  const smuggler = effects
    .filter((e) => e.kind === "wonder-resource-discount")
    .reduce((s, e) => s + (e.kind === "wonder-resource-discount" ? e.amount : 0), 0);
  for (const [pool, idx] of [
    ["left", leftOf(seat, n)],
    ["right", rightOf(seat, n)],
  ] as const) {
    for (const { mask, board } of tradeableMasks(state.players[idx])) {
      const base = tradeCostFor(me, pool, firstResource(mask));
      entries.push({ mask, pool, price: Math.max(0, base - (board ? smuggler : 0)) });
    }
  }
  const limits: Limits = { farLeft: 0, farRight: 0, bank: 0, wharfLeft: 0, wharfRight: 0 };
  for (const e of effects) {
    if (e.kind === "buy-from-far") {
      const key = e.side === "left" ? "farLeft" : "farRight";
      limits[key] = Math.max(limits[key], e.perTurn);
      const idx = e.side === "left" ? leftOf(leftOf(seat, n), n) : rightOf(rightOf(seat, n), n);
      if (idx === seat) continue;
      for (const { mask } of tradeableMasks(state.players[idx])) {
        entries.push({ mask, pool: key, price: e.price });
      }
    } else if (e.kind === "buy-from-reserve") {
      limits.bank = 1;
      entries.push({ mask: ALL, pool: "bank", price: e.price });
    } else if (e.kind === "neighbor-trade-discount") {
      if (e.neighbor === "left") limits.wharfLeft += e.amount;
      else limits.wharfRight += e.amount;
    }
  }
  return { entries, limits };
}

type Vec = Record<Exclude<Pool, "own">, number>;
const ZERO: Vec = { left: 0, right: 0, farLeft: 0, farRight: 0, bank: 0 };
const KEYS = ["left", "right", "farLeft", "farRight", "bank"] as const;
const total = (v: Vec) => KEYS.reduce((s, k) => s + v[k], 0);
const covers = (a: Vec, b: Vec) => KEYS.every((k) => a[k] <= b[k]);

function required(cost: Cost): ResourceType[] {
  const out: ResourceType[] = [];
  for (const [r, amount] of Object.entries(cost.resources ?? {})) {
    for (let i = 0; i < (amount ?? 0); i++) out.push(r as ResourceType);
  }
  return out;
}

/** Pareto-minimal trade splits for one cost (coins to the bank checked by the caller). */
function solveOne(state: GameState, seat: number, cost: Cost, budget: number): Vec[] {
  const units = required(cost);
  if (units.length === 0) return [{ ...ZERO }];
  const { entries, limits } = entriesFor(state, seat);
  const providers = (r: ResourceType) => entries.filter((e) => e.mask & BIT[r]).length;
  const scarcity = Object.fromEntries(RESOURCE_TYPES.map((r) => [r, providers(r)]));
  units.sort((a, b) => scarcity[a] - scarcity[b]);
  const used = entries.map(() => false);
  const counts = { farLeft: 0, farRight: 0, bank: 0, left: 0, right: 0 };
  const solutions: Vec[] = [];
  const finalize = (acc: Vec): Vec => ({
    ...acc,
    left: Math.max(0, acc.left - (counts.left > 0 ? limits.wharfLeft : 0)),
    right: Math.max(0, acc.right - (counts.right > 0 ? limits.wharfRight : 0)),
  });
  const slack = limits.wharfLeft + limits.wharfRight;
  const solve = (u: number, acc: Vec) => {
    if (u === units.length) {
      const v = finalize(acc);
      if (total(v) > budget || solutions.some((s) => covers(s, v))) return;
      for (let i = solutions.length - 1; i >= 0; i--)
        if (covers(v, solutions[i])) solutions.splice(i, 1);
      solutions.push(v);
      return;
    }
    const bit = BIT[units[u]];
    const seen = new Set<string>();
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (used[i] || !(e.mask & bit)) continue;
      const key = `${e.pool}:${e.mask}:${e.price}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (e.pool === "farLeft" || e.pool === "farRight" || e.pool === "bank") {
        if (counts[e.pool] >= limits[e.pool]) continue;
      }
      const next = e.pool === "own" ? acc : { ...acc, [e.pool]: acc[e.pool] + e.price };
      if (total(next) > budget + slack) continue;
      used[i] = true;
      if (e.pool !== "own") counts[e.pool]++;
      solve(u + 1, next);
      if (e.pool !== "own") counts[e.pool]--;
      used[i] = false;
    }
  };
  solve(0, { ...ZERO });
  return solutions;
}

/**
 * Every Pareto-minimal way `seat` can pay one of `variants` (the same cost under
 * each allowed resource discount), as payments; null when none is affordable.
 * `extraCoins` are owed to the reserve beside the cost's own Coins.
 */
export function solveExpansionPayments(
  state: GameState,
  seat: number,
  variants: readonly Cost[],
  extraCoins = 0,
): ResourcePayment[] | null {
  const coins = state.players[seat].coins;
  const all: Vec[] = [];
  for (const cost of variants) {
    const bank = (cost.coins ?? 0) + extraCoins;
    if (bank > coins) continue;
    for (const v of solveOne(state, seat, cost, coins - bank)) {
      if (all.some((s) => covers(s, v))) continue;
      for (let i = all.length - 1; i >= 0; i--) if (covers(v, all[i])) all.splice(i, 1);
      all.push(v);
    }
  }
  if (all.length === 0) return null;
  all.sort((a, b) => total(a) - total(b) || a.left - b.left || a.right - b.right);
  return all.map((v) => {
    const p: ResourcePayment = { kind: "resources", left: v.left, right: v.right };
    if (v.farLeft) p.farLeft = v.farLeft;
    if (v.farRight) p.farRight = v.farRight;
    if (v.bank) p.bank = v.bank;
    return p;
  });
}

// ── Costs ────────────────────────────────────────────────────────────────────

export function addCosts(a: Cost, b: Cost): Cost {
  const resources: Partial<Record<ResourceType, number>> = { ...(a.resources ?? {}) };
  for (const [r, k] of Object.entries(b.resources ?? {})) {
    resources[r as ResourceType] = (resources[r as ResourceType] ?? 0) + (k ?? 0);
  }
  return { coins: (a.coins ?? 0) + (b.coins ?? 0), resources };
}

/** The cost with `k` units fewer, each removed unit of the player's choice: every way. */
export function discounted(cost: Cost, k: number): Cost[] {
  if (k <= 0) return [cost];
  const out = new Map<string, Cost>();
  const kinds = Object.entries(cost.resources ?? {}).filter(([, n]) => (n ?? 0) > 0);
  if (kinds.length === 0) return [cost];
  for (const [r] of kinds) {
    const resources = { ...cost.resources, [r]: (cost.resources?.[r as ResourceType] ?? 0) - 1 };
    for (const c of discounted({ ...cost, resources }, k - 1)) {
      out.set(JSON.stringify(c.resources), c);
    }
  }
  return [...out.values()];
}

export function costIsFree(cost: Cost): boolean {
  return (cost.coins ?? 0) === 0 && Object.values(cost.resources ?? {}).every((n) => !n);
}

/** Coins a payment hands out (to neighbours, far seats and the reserve). */
export function paymentCoins(p: ResourcePayment): number {
  return p.left + p.right + (p.farLeft ?? 0) + (p.farRight ?? 0) + (p.bank ?? 0);
}
