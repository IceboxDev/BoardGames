// The Mastermind search's interception estimates, mapped to what really
// happened in the bench games. The search's rival reader thinks at low effort
// while the real interceptor adjudicates at high effort, so "safe" triples
// leaked about 30 % against an estimate under 20 % (research/decrypto/NOTES.md,
// 2026-12-13) — and its decode readers are as pessimistic the other way
// (72 % estimated, ~100 % real), both pushing it toward clear, catchable
// clues. The knots are fitted offline by `scripts/decrypto-calibrate.ts`
// (isotonic regression on even seeds, checked on odd seeds) and written to
// `decrypto-calibration.generated.ts`. Used only by the `cal` bench switch
// until a bench says it helps.

import { DECODE_KNOTS, INTERCEPT_KNOTS } from "./decrypto-calibration.generated";

/** Piecewise-linear interpolation through increasing knots; flat beyond the ends. */
export function interpolate(knots: readonly (readonly [number, number])[], x: number): number {
  const first = knots[0];
  const last = knots[knots.length - 1];
  if (!first || !last) return x;
  if (!Number.isFinite(x) || x <= first[0]) return first[1];
  if (x >= last[0]) return last[1];
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1];
    const b = knots[i];
    if (!a || !b || x > b[0]) continue;
    const span = b[0] - a[0];
    return span <= 0 ? b[1] : a[1] + ((x - a[0]) / span) * (b[1] - a[1]);
  }
  return last[1];
}

/** The chance a triple is really intercepted by an AI rival, given the search's own estimate. */
export function calibratedIntercept(estimate: number): number {
  return interpolate(INTERCEPT_KNOTS, estimate);
}

/** The chance an AI teammate really decodes a triple exactly, given the search's own estimate. */
export function calibratedDecode(estimate: number): number {
  return interpolate(DECODE_KNOTS, estimate);
}

// ── Fitting (offline: decrypto-calibrate.ts) ───────────────────────────────

export interface Observation {
  /** The search's estimate. */
  x: number;
  /** 1 when it really happened. */
  y: 0 | 1;
}

/**
 * Isotonic regression (pool adjacent violators): the non-decreasing step
 * function closest to the outcomes. Returns blocks, lowest estimate first.
 */
export function isotonic(
  obs: readonly Observation[],
): { lo: number; hi: number; mean: number; n: number }[] {
  const sorted = [...obs].sort((a, b) => a.x - b.x);
  const blocks: { lo: number; hi: number; sum: number; n: number }[] = [];
  for (const o of sorted) {
    blocks.push({ lo: o.x, hi: o.x, sum: o.y, n: 1 });
    // Merge while the last block's mean falls below the one before it.
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1];
      const a = blocks[blocks.length - 2];
      if (!a || !b || a.sum / a.n <= b.sum / b.n) break;
      blocks.splice(blocks.length - 2, 2, {
        lo: a.lo,
        hi: b.hi,
        sum: a.sum + b.sum,
        n: a.n + b.n,
      });
    }
  }
  return blocks.map((b) => ({ lo: b.lo, hi: b.hi, mean: b.sum / b.n, n: b.n }));
}

type Block = { lo: number; hi: number; mean: number; n: number };

/**
 * Merges each block holding fewer than `minN` observations into its smaller
 * neighbour, so no knot rests on a handful of transmissions. Merging adjacent
 * blocks of a non-decreasing fit keeps it non-decreasing.
 */
export function mergeSmall(blocks: readonly Block[], minN: number): Block[] {
  const out = blocks.map((b) => ({ ...b }));
  for (;;) {
    const i = out.findIndex((b) => b.n < minN);
    if (i === -1 || out.length < 2) return out;
    const left = out[i - 1];
    const right = out[i + 1];
    const j = !left ? i + 1 : !right ? i - 1 : left.n <= right.n ? i - 1 : i + 1;
    const [a, b] = j < i ? [out[j], out[i]] : [out[i], out[j]];
    if (!a || !b) return out;
    const n = a.n + b.n;
    out.splice(Math.min(i, j), 2, {
      lo: a.lo,
      hi: b.hi,
      mean: (a.mean * a.n + b.mean * b.n) / n,
      n,
    });
  }
}

/**
 * Knots through each block's middle at its mean, clamped to [clamp, 1 − clamp]
 * (a fit on a few hundred transmissions is never certain); a flat run keeps
 * only its two ends.
 */
export function knotsOf(
  blocks: readonly { lo: number; hi: number; mean: number }[],
  clamp = 0.02,
): [number, number][] {
  const raw = blocks.map((b): [number, number] => [
    (b.lo + b.hi) / 2,
    Math.min(1 - clamp, Math.max(clamp, b.mean)),
  ]);
  const strictly = raw.filter((k, i) => i === 0 || k[0] > (raw[i - 1]?.[0] ?? -1));
  return strictly.filter((k, i) => {
    const prev = strictly[i - 1];
    const next = strictly[i + 1];
    return !prev || !next || !(prev[1] === k[1] && next[1] === k[1]);
  });
}

/** Mean squared error of chances against outcomes. */
export function brier(obs: readonly Observation[], f: (x: number) => number): number {
  if (obs.length === 0) return 0;
  return obs.reduce((s, o) => s + (f(o.x) - o.y) ** 2, 0) / obs.length;
}

/** Mean log loss, chances clamped to [0.01, 0.99]. */
export function logLoss(obs: readonly Observation[], f: (x: number) => number): number {
  if (obs.length === 0) return 0;
  return (
    obs.reduce((s, o) => {
      const p = Math.min(0.99, Math.max(0.01, f(o.x)));
      return s - (o.y ? Math.log(p) : Math.log(1 - p));
    }, 0) / obs.length
  );
}
