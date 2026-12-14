/**
 * Paired-seed bench for the 7 Wonders heuristic (Architect): the paired mean
 * score difference with a 95% interval, win rates and the time each decision
 * took.
 *
 *   pnpm --filter @boardgames/core exec tsx src/games/7-wonders/ai/heuristic/bench.ts \
 *     [--a heuristic|tuned] [--b random|greedy|heuristic|tuned] [--players 3] [--games 50] [--edifice] \
 *     [--seed 1] [--w key=value;...]
 *
 * `a` sits in every other seat, `b` in the rest; each deal is played twice
 * with the seats swapped. `--w` overrides weights for side `a` only (a
 * variant against the default; values are JSON).
 */
import { parseArgs } from "node:util";
import { botFor, pairedMatch } from "./self-play";
import { type HeuristicWeights, WEIGHTS } from "./weights";

function parseOverrides(spec: string | undefined): HeuristicWeights {
  if (!spec) return WEIGHTS;
  const out: Record<string, unknown> = { ...WEIGHTS };
  for (const pair of spec.split(";")) {
    const [key, raw] = pair.split("=");
    if (!(key in WEIGHTS)) throw new Error(`no weight ${key}`);
    out[key] = JSON.parse(raw);
  }
  return out as unknown as HeuristicWeights;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({
    options: {
      a: { type: "string", default: "heuristic" },
      b: { type: "string", default: "random" },
      players: { type: "string", default: "3" },
      games: { type: "string", default: "50" },
      seed: { type: "string", default: "1" },
      edifice: { type: "boolean", default: false },
      w: { type: "string" },
    },
  });
  const weights = parseOverrides(values.w);
  const times: number[] = [];
  const t0 = performance.now();
  const r = pairedMatch(
    (s) => botFor(values.a, s, weights),
    (s) => botFor(values.b, s),
    Number(values.players),
    Number(values.games),
    values.edifice,
    Number(values.seed),
    times,
  );
  times.sort((x, y) => x - y);
  const q = (p: number) => times[Math.min(times.length - 1, Math.floor(p * times.length))] ?? 0;
  console.log(
    `${values.a}${values.w ? `[${values.w}]` : ""} vs ${values.b} · ${values.players}p · ${r.games} games${values.edifice ? " · edifice" : ""}`,
  );
  console.log(
    `  Δ score ${r.delta.toFixed(2)} ± ${r.ci.toFixed(2)} · a wins ${(r.aWins * 100).toFixed(1)}% (×${r.aWinRatio.toFixed(2)} par)`,
  );
  console.log(
    `  decision ms p50 ${q(0.5).toFixed(2)} p95 ${q(0.95).toFixed(2)} max ${q(1).toFixed(2)} · ${((performance.now() - t0) / 1000).toFixed(1)} s`,
  );
}
