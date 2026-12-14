// Trajectory bench for Decrypto encryptors: the official Interceptor variant
// (3 seats) played through the real machine — the arm's two seats transmit,
// one FIXED interceptor (default Mastermind) reads every round from round 2.
// It scores what a whole game turns on and the one-shot leak bench can't see:
// how many rounds the team's clues stay dark as the public table fills up (a
// clue that costs a little now but keeps a column hidden in round 3 shows here).
// Same seed = same keywords and codes for every arm, so arms pair by seed.
// BILLS the model (≈ $2 a game for Mastermind).
//
//   cd packages/server
//   DECRYPTO_BENCH_VARIANTS=1 pnpm exec tsx src/scripts/decrypto-trajectory.ts --yes \
//     --seeds=24 --arms=decrypto-expert,decrypto-expert#2,decrypto-expert:cal --label=t1
//   pnpm exec tsx src/scripts/decrypto-trajectory.ts --table --base=t1:decrypto-expert --vs=t1:decrypto-expert:cal
//
// Rows append to research/decrypto/data/trajectory.jsonl (resumable by label +
// arm + seed; a label + arm refuses another config; a game a stand-in played is
// written `void` and left out).

import "../env.ts";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import type { DecryptoAiAgent } from "@boardgames/core/games/decrypto/ai/agent";
import { decryptoSpec, withDecryptoAgent } from "@boardgames/core/games/decrypto/machine";
import type { DecryptoContext } from "@boardgames/core/games/decrypto/types";
import { INTERCEPTOR_MAX_ROUNDS } from "@boardgames/core/games/decrypto/types";
import { researchData } from "@boardgames/core/lib/research";
import { createActor } from "xstate";
import { openAiDecryptoAgent } from "../games/decrypto-agent.ts";
import { mastermindTraceFor } from "../games/decrypto-mastermind.ts";
import { aiAvailable, aiSpendTotals } from "../lib/ai";
import { pairedT, signTest, sprt } from "./bench-stats.ts";
import {
  parseArms,
  playedAs,
  runMeta,
  SURVIVED_ALL,
  scoreGame,
  standInTransmission,
  type TrajectoryRow,
} from "./decrypto-bench-lib.ts";

const ROWS = researchData("decrypto", "trajectory.jsonl");
const args = process.argv.slice(2);
const flag = (name: string) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
};
const NO_BEATS = { roundStart: 0, aiBeat: 0, reveal: 0, roundEnd: 0, clueTimeout: 0 };
const GAME_TIMEOUT_MS = 60 * 60_000;
function readRows(): (TrajectoryRow & { variant?: string })[] {
  if (!existsSync(ROWS)) return [];
  return readFileSync(ROWS, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as TrajectoryRow);
}

async function run(): Promise<void> {
  if (!args.includes("--yes")) {
    console.error("This bills the model for every clue and guess. Re-run with --yes.");
    process.exit(1);
  }
  if (!aiAvailable()) {
    console.error("No AI key for the active AI_PROFILE.");
    process.exit(1);
  }
  const label = flag("label");
  if (!label) throw new Error("--label is required");
  const seeds = Number(flag("seeds") ?? 12);
  const seed0 = Number(flag("seed0") ?? 9001);
  const parallel = Number(flag("parallel") ?? 4);
  const interceptor = flag("interceptor") ?? "decrypto-expert";
  const arms = parseArms((flag("arms") ?? "decrypto-expert").split(","), {
    mode: "trajectory",
    interceptor,
  });
  const meta = runMeta();
  const done = new Set<string>();
  for (const r of readRows()) {
    if (r.label !== label || r.void) continue;
    const arm = arms.find((a) => a.name === r.arm);
    if (!arm) continue;
    if (r.hash !== arm.hash)
      throw new Error(`label ${label} already has ${arm.name} rows of config ${r.hash}`);
    done.add(`${arm.name}|${r.seed}`);
  }
  // Seed-major order: every arm's game of a seed is played before the next seed,
  // so a stopped run still leaves complete pairs.
  const queue = Array.from({ length: seeds }, (_, i) => seed0 + i).flatMap((seed) =>
    arms.filter((a) => !done.has(`${a.name}|${seed}`)).map((arm) => ({ seed, arm })),
  );
  console.log(
    `${label}: ${seeds} seeds × ${arms.length} arms v interceptor ${interceptor} — ${queue.length} games to play (${done.size} done)\n` +
      arms.map((a) => `  ${a.name} = ${a.hash}`).join("\n"),
  );
  const agent: DecryptoAiAgent = {
    encrypt: (input) => openAiDecryptoAgent.encrypt(input),
    guess: (input) => openAiDecryptoAgent.guess(input),
  };
  const machine = withDecryptoAgent(agent);
  const play = (seed: number, tier: string) =>
    new Promise<DecryptoContext>((resolvePlay, reject) => {
      const actor = createActor(machine);
      const timer = setTimeout(() => {
        actor.stop();
        reject(new Error(`seed ${seed}: game did not finish`));
      }, GAME_TIMEOUT_MS);
      actor.subscribe({
        next: (snap) => {
          if (!decryptoSpec.isGameOver(snap)) return;
          clearTimeout(timer);
          actor.stop();
          resolvePlay(snap.context);
        },
        error: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      actor.start();
      const start = decryptoSpec.buildStart({
        seats: [tier, tier, interceptor].map((strategy) => ({ kind: "ai" as const, strategy })),
        config: decryptoSpec.manifest.config.parse({}),
        seed,
      });
      if (start.type === "START") actor.send({ ...start, beats: NO_BEATS });
    });
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const { seed, arm } = job;
        const started = Date.now();
        const base = {
          v: 2,
          label,
          seed,
          variant: playedAs(arm.name),
          arm: arm.name,
          hash: arm.hash,
          interceptor,
          meta,
        };
        try {
          const ctx = await play(seed, arm.tier);
          if (ctx.variant !== "interceptor") throw new Error("not an Interceptor-variant game");
          const transmissions = ctx.history.flatMap((r) => r.transmissions);
          const standIns = transmissions.filter(
            (tx) =>
              standInTransmission(tx) ||
              tx.encryptNote?.standIn === true ||
              tx.decodeNote?.standIn === true ||
              tx.interceptNote?.standIn === true,
          ).length;
          const score = scoreGame(ctx);
          appendFileSync(
            ROWS,
            `${JSON.stringify({
              ...base,
              void: standIns > 0,
              standIns,
              ...score,
              keywords: ctx.teams[0].keywords,
              transcript: ctx.history.flatMap((r) =>
                r.transmissions.map((tx) => {
                  const trace = tx.clues ? mastermindTraceFor(tx.clues) : undefined;
                  return {
                    round: r.round,
                    code: tx.code.join(""),
                    clues: tx.clues,
                    decode: tx.decodeGuess?.join("") ?? null,
                    intercept: tx.interceptGuess?.join("") ?? null,
                    ...(trace
                      ? {
                          expect: {
                            decode: +trace.picked.decode.toFixed(3),
                            intercept: +trace.picked.intercept.toFixed(3),
                            exposure: +trace.picked.exposure.toFixed(3),
                            firstTop: trace.firstTop,
                            refined: trace.refined,
                            switches: trace.switches,
                          },
                        }
                      : {}),
                  };
                }),
              ),
              ms: Date.now() - started,
            })}\n`,
          );
          console.log(
            `seed ${seed} ${arm.name}: ${score.survived === SURVIVED_ALL ? "survived" : `lost in round ${score.survived}`} (first interception ${score.firstInterception ?? "—"}, ${Math.round((Date.now() - started) / 1000)} s)${standIns ? ` VOID (${standIns} stand-ins)` : ""}`,
          );
        } catch (err) {
          appendFileSync(
            ROWS,
            `${JSON.stringify({ ...base, survived: 0, firstInterception: null, byRound: [], void: true, error: String(err).slice(0, 200) })}\n`,
          );
          console.error(`seed ${seed} ${arm.name} failed:`, String(err).slice(0, 200));
        }
      }
    }),
  );
  console.log("  spend:", JSON.stringify(aiSpendTotals().decrypto ?? {}));
}

/** Paired by seed: rounds survived, the first interception's round, interception rate per round. */
function table(): void {
  const spec = (s: string | undefined) => {
    if (!s?.includes(":")) throw new Error("--base / --vs take label:arm");
    const at = s.indexOf(":");
    return { label: s.slice(0, at), arm: s.slice(at + 1) };
  };
  const base = spec(flag("base"));
  const vs = spec(flag("vs"));
  const rows = readRows().filter((r) => !r.void);
  const pick = (s: { label: string; arm: string }) => {
    const mine = rows.filter((r) => r.label === s.label && r.arm === s.arm);
    if (mine.length === 0) throw new Error(`no rows for ${s.label}:${s.arm}`);
    const hashes = new Set(mine.map((r) => r.hash ?? "unrecorded"));
    if (hashes.size > 1) console.warn(`  ⚠ ${s.label}:${s.arm}: configs ${[...hashes].join(", ")}`);
    const interceptors = new Set(mine.map((r) => r.interceptor));
    if (interceptors.size > 1) console.warn(`  ⚠ ${s.label}:${s.arm}: interceptors differ`);
    return new Map(mine.map((r) => [r.seed, r]));
  };
  const a = pick(base);
  const b = pick(vs);
  const seeds = [...a.keys()].filter((k) => b.has(k)).sort((x, y) => x - y);
  if (seeds.length === 0) throw new Error("no shared seeds");
  const diffs = seeds.map(
    (s) => (b.get(s) as TrajectoryRow).survived - (a.get(s) as TrajectoryRow).survived,
  );
  const better = diffs.filter((d) => d > 0).length;
  const worse = diffs.filter((d) => d < 0).length;
  const t = pairedT(diffs);
  const mean = (m: Map<number, TrajectoryRow>, f: (r: TrajectoryRow) => number) =>
    seeds.reduce((k, s) => k + f(m.get(s) as TrajectoryRow), 0) / seeds.length;
  const surv = (r: TrajectoryRow) => r.survived;
  const allFive = (r: TrajectoryRow) => (r.survived === SURVIVED_ALL ? 1 : 0);
  const first = (r: TrajectoryRow) => r.firstInterception ?? SURVIVED_ALL;
  console.log(
    `${base.label}:${base.arm}  v  ${vs.label}:${vs.arm}  (interceptor ${[...a.values()][0]?.interceptor})`,
  );
  console.log(
    `  seeds ${seeds.length}: rounds survived ${mean(a, surv).toFixed(2)} → ${mean(b, surv).toFixed(2)} (Δ ${t.mean.toFixed(2)} ± ${t.se.toFixed(2)}, t ${t.t.toFixed(2)}; ${SURVIVED_ALL} = never beaten)`,
  );
  console.log(
    `  seeds lasting longer ${better} / shorter ${worse}: sign p ${signTest(better, worse).toFixed(4)}, SPRT ${sprt(better, worse).decision}`,
  );
  console.log(
    `  never beaten ${(100 * mean(a, allFive)).toFixed(0)}% → ${(100 * mean(b, allFive)).toFixed(0)}%; first interception round ${mean(a, first).toFixed(2)} → ${mean(b, first).toFixed(2)}`,
  );
  for (let r = 2; r <= INTERCEPTOR_MAX_ROUNDS; r++) {
    const rate = (m: Map<number, TrajectoryRow>) => {
      const played = seeds.map((s) => (m.get(s) as TrajectoryRow).byRound[r - 1]).filter(Boolean);
      return { n: played.length, hit: played.filter((x) => x?.[0]).length };
    };
    const x = rate(a);
    const y = rate(b);
    if (x.n + y.n === 0) continue;
    console.log(
      `  round ${r}: intercepted ${x.hit}/${x.n} → ${y.hit}/${y.n} (games that reached it)`,
    );
  }
}

if (args.includes("--table")) table();
else await run();
process.exit(0);
