// Paired statistics shared by the AI benches (Codenames, Decrypto): every
// comparison pairs two arms on the same inputs, so what counts is the
// discordant pairs — one arm right, the other wrong.

/** Exact two-sided sign test (McNemar's exact test) on discordant counts. */
export function signTest(better: number, worse: number): number {
  const n = better + worse;
  if (n === 0) return 1;
  const k = Math.min(better, worse);
  // log-space binomial(n, ½) tail, doubled.
  let logC = 0;
  let tail = 0;
  for (let j = 0; j <= n; j++) {
    if (j > 0) logC += Math.log(n - j + 1) - Math.log(j);
    if (j <= k) tail += Math.exp(logC - n * Math.LN2);
  }
  return Math.min(1, 2 * tail);
}

/** Mean, standard error and t of paired differences. */
export function pairedT(diffs: readonly number[]): {
  mean: number;
  se: number;
  t: number;
  n: number;
} {
  const n = diffs.length;
  if (n < 2) return { mean: diffs[0] ?? 0, se: 0, t: 0, n };
  const mean = diffs.reduce((a, b) => a + b, 0) / n;
  const variance = diffs.reduce((a, d) => a + (d - mean) ** 2, 0) / (n - 1);
  const se = Math.sqrt(variance / n);
  return { mean, se, t: se > 0 ? mean / se : 0, n };
}

/**
 * Wald's SPRT on the discordant pairs (one arm won, the other lost): H0 the
 * new arm wins half of them, H1 it wins `p1`. Stops when the evidence for
 * either side reaches α / β.
 */
export function sprt(better: number, worse: number, p1 = 0.7, alpha = 0.05, beta = 0.05) {
  const llr = better * Math.log(p1 / 0.5) + worse * Math.log((1 - p1) / 0.5);
  const upper = Math.log((1 - beta) / alpha);
  const lower = Math.log(beta / (1 - alpha));
  const decision = llr >= upper ? "better" : llr <= lower ? "not better" : "continue";
  return { llr, upper, lower, decision } as const;
}
