import { CARDS, GUILDS } from "../../cards";
import type { Age, CardDef, Cost } from "../../types";

/**
 * What the heuristic knows about the decks without looking at them: the
 * printed card list. A seat never reads another hand, the Age decks or the
 * discard pile — only which cards exist at this table size.
 */

/** One cost an Age's cards ask for, and the share of that Age's cards asking it. */
export interface BasketItem {
  readonly key: string;
  readonly cost: Cost;
  readonly share: number;
}

const keyOf = new WeakMap<Cost, string>();

/** A canonical key for a cost: resources sorted, then bank coins (memoised per cost object). */
export function costKey(cost: Cost): string {
  const hit = keyOf.get(cost);
  if (hit !== undefined) return hit;
  const key = computeKey(cost);
  keyOf.set(cost, key);
  return key;
}

function computeKey(cost: Cost): string {
  const res = Object.entries(cost.resources ?? {})
    .filter(([, n]) => (n ?? 0) > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([r, n]) => `${r}${n}`)
    .join(",");
  return `${res}|${cost.coins ?? 0}`;
}

/** How many copies of a card a table of `playerCount` deals (0 = not in the game). */
export function copiesAt(def: CardDef, playerCount: number): number {
  return def.copies.filter((min) => min <= playerCount).length;
}

const baskets = new Map<string, readonly BasketItem[]>();

/**
 * The costs of an Age's cards at this table size, grouped, each with its share
 * of the deck. Age III's guilds are weighted by the chance each is in the game
 * (playerCount + 2 of them are drawn).
 */
export function ageCostBasket(age: Age, playerCount: number): readonly BasketItem[] {
  const memo = `${age}:${playerCount}`;
  const hit = baskets.get(memo);
  if (hit) return hit;
  const counts = new Map<string, { cost: Cost; n: number }>();
  let total = 0;
  const add = (cost: Cost, n: number) => {
    if (n <= 0) return;
    const key = costKey(cost);
    const entry = counts.get(key);
    if (entry) entry.n += n;
    else counts.set(key, { cost, n });
    total += n;
  };
  for (const def of CARDS) if (def.age === age) add(def.cost, copiesAt(def, playerCount));
  if (age === 3) {
    const each = Math.min(1, (playerCount + 2) / GUILDS.length);
    for (const def of GUILDS) add(def.cost, each);
  }
  const items = [...counts].map(([key, { cost, n }]) => ({ key, cost, share: n / total }));
  baskets.set(memo, items);
  return items;
}

const chainTargets = new Map<string, readonly CardDef[]>();
for (const def of CARDS) {
  for (const from of def.chainFrom ?? []) {
    chainTargets.set(from, [...(chainTargets.get(from) ?? []), def]);
  }
}

/** The cards owning `name` lets a city build for free later. */
export function chainsFrom(name: string): readonly CardDef[] {
  return chainTargets.get(name) ?? [];
}
