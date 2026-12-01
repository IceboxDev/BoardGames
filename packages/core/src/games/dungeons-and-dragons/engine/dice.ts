/**
 * Dice: expressions, seeded rolls, and the record every roll leaves behind.
 *
 * A roll is never just a number — it is a `DiceRoll` carrying every face,
 * which die was kept, and the modifier, so the UI can show the dice and the
 * math and a replay of the event log is exact. Randomness comes only from the
 * `Rng` the caller passes (a run's carried `rngState`), never `Math.random`.
 */
import type { Rng } from "../../../lib/rng";
import type { Advantage } from "./types";

/** One group of dice in an expression: `4d6kh3` → { count 4, sides 6, keep { high: 3 } }. */
export interface DiceTerm {
  readonly count: number;
  readonly sides: number;
  readonly sign: 1 | -1;
  readonly keep?: { readonly mode: "high" | "low"; readonly n: number };
}

export interface DiceExpr {
  readonly terms: readonly DiceTerm[];
  readonly modifier: number;
}

const TERM_RE = /^(\d*)d(\d+)(?:(kh|kl)(\d+))?$/;

/**
 * Parse "2d6+3", "1d20 - 1", "4d6kh3", "d8", "3", "1d6+1d4+2". Whitespace is
 * ignored; anything else throws, so bad data never reaches a table.
 */
export function parseDice(text: string): DiceExpr {
  const src = text.replace(/\s+/g, "").toLowerCase();
  if (src.length === 0) throw new Error("empty dice expression");
  const parts = src.match(/[+-]?[^+-]+/g);
  if (!parts || parts.join("") !== src) throw new Error(`bad dice expression: ${text}`);
  const terms: DiceTerm[] = [];
  let modifier = 0;
  for (const raw of parts) {
    const sign: 1 | -1 = raw.startsWith("-") ? -1 : 1;
    const body = raw.replace(/^[+-]/, "");
    if (/^\d+$/.test(body)) {
      modifier += sign * Number(body);
      continue;
    }
    const m = TERM_RE.exec(body);
    if (!m) throw new Error(`bad dice term "${raw}" in ${text}`);
    const count = m[1] === "" ? 1 : Number(m[1]);
    const sides = Number(m[2]);
    if (count < 1 || count > 100 || sides < 1 || sides > 1000) {
      throw new Error(`dice out of range: ${raw}`);
    }
    const keep =
      m[3] !== undefined
        ? { mode: m[3] === "kh" ? ("high" as const) : ("low" as const), n: Number(m[4]) }
        : undefined;
    if (keep && (keep.n < 1 || keep.n > count)) throw new Error(`bad keep in ${raw}`);
    terms.push(keep ? { count, sides, sign, keep } : { count, sides, sign });
  }
  return { terms, modifier };
}

export function formatDice(expr: DiceExpr): string {
  const out: string[] = [];
  for (const t of expr.terms) {
    const keep = t.keep ? `${t.keep.mode === "high" ? "kh" : "kl"}${t.keep.n}` : "";
    const body = `${t.count}d${t.sides}${keep}`;
    out.push(
      out.length === 0 ? (t.sign < 0 ? `-${body}` : body) : `${t.sign < 0 ? "-" : "+"}${body}`,
    );
  }
  if (expr.modifier !== 0 || out.length === 0) {
    const m = expr.modifier;
    out.push(out.length === 0 ? String(m) : m < 0 ? `-${-m}` : `+${m}`);
  }
  return out.join("");
}

/** One die thrown: its face and whether it counts towards the total. */
export interface DieFace {
  readonly sides: number;
  readonly value: number;
  readonly kept: boolean;
}

export interface DiceRoll {
  /** The expression as rolled, e.g. "2d6+3" (crits already doubled in). */
  readonly expr: string;
  readonly dice: DieFace[];
  readonly modifier: number;
  readonly total: number;
}

export function rollDie(sides: number, rng: Rng): number {
  return 1 + Math.floor(rng() * sides);
}

export function rollExpr(expr: DiceExpr, rng: Rng): DiceRoll {
  const dice: DieFace[] = [];
  let total = expr.modifier;
  for (const t of expr.terms) {
    const faces = Array.from({ length: t.count }, () => rollDie(t.sides, rng));
    let keptIdx: Set<number>;
    if (t.keep) {
      const order = faces
        .map((v, i) => ({ v, i }))
        .sort((a, b) => (t.keep?.mode === "high" ? b.v - a.v : a.v - b.v) || a.i - b.i);
      keptIdx = new Set(order.slice(0, t.keep.n).map((o) => o.i));
    } else {
      keptIdx = new Set(faces.map((_, i) => i));
    }
    faces.forEach((value, i) => {
      const kept = keptIdx.has(i);
      dice.push({ sides: t.sides, value, kept });
      if (kept) total += t.sign * value;
    });
  }
  return { expr: formatDice(expr), dice, modifier: expr.modifier, total };
}

export function roll(text: string, rng: Rng): DiceRoll {
  return rollExpr(parseDice(text), rng);
}

/** Double every die count (a critical hit doubles the dice, never the modifier). */
export function critExpr(expr: DiceExpr): DiceExpr {
  return { ...expr, terms: expr.terms.map((t) => ({ ...t, count: t.count * 2 })) };
}

/** The average of an expression, rounded down — the stat-block "5 (1d6 + 2)" number. */
export function averageOf(expr: DiceExpr): number {
  let sum = expr.modifier;
  for (const t of expr.terms) {
    const n = t.keep ? t.keep.n : t.count;
    sum += t.sign * n * ((t.sides + 1) / 2);
  }
  return Math.floor(sum);
}

export function maxOf(expr: DiceExpr): number {
  let sum = expr.modifier;
  for (const t of expr.terms) {
    const n = t.keep ? t.keep.n : t.count;
    sum += t.sign > 0 ? n * t.sides : -n;
  }
  return sum;
}

/** A d20 test: the kept face decides crits and natural 1s. */
export interface D20Roll extends DiceRoll {
  readonly advantage: Advantage;
  /** The kept d20 face. */
  readonly natural: number;
}

export function rollD20(modifier: number, advantage: Advantage, rng: Rng): D20Roll {
  const text = advantage === "normal" ? "1d20" : advantage === "advantage" ? "2d20kh1" : "2d20kl1";
  const base = rollExpr({ ...parseDice(text), modifier }, rng);
  const natural = base.dice.find((d) => d.kept)?.value ?? 0;
  return { ...base, advantage, natural };
}
