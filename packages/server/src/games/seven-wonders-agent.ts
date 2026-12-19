/**
 * Server-side C++ search agent for 7 Wonders — what the `search` AI seat
 * (Strategist) plays when the `sw7` binary is present (build it with
 * `make agent` in cpp/seven-wonders); set SW7_ENABLE=0 to turn it off. Calls
 * `sw7 move` (position + history on stdin → canonical move) asynchronously, so
 * a search never blocks the event loop, and maps the result back to a legal
 * action. Any table size 3–7, the base game and Leaders / Cities / Armada (whose
 * answer is the 10-number expansion tuple). On any failure it declines (null) and
 * the seat plays as Scholar (see core ai/agent.ts). Server-only so core stays free of
 * subprocess dependencies.
 *
 * `sw7 move` plays the benchmarked search by default (`profile=live`: the gate
 * baseline, with `nets/value-net4.bin`, and in an expansion game Scholar-X's
 * `nets/scholar-x.bin` in the search); it needs the `nets/` directory beside
 * the binary's `build/` (or SW7_NETS / `nets=`), and declines when a net is
 * missing.
 *
 * Env: SW7_BIN (binary path; defaults to the repo build), SW7_ARGS (extra
 * `key=value` options for `sw7 move`, e.g. "profile=live-r2" or "iters=1500";
 * an unknown key makes it decline). On Railway the server build makes the binary
 * in the image (scripts/build-sw7-agent.mjs) and `findRepoSw7` finds it.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import type { SeatStrategies, SevenWondersAgent } from "@boardgames/core/games/7-wonders/ai/agent";
import {
  matchCanon,
  matchCanonX,
  parseSideAnswer,
  serializePosition,
  serializeSideSetup,
} from "@boardgames/core/games/7-wonders/ai/cpp-bridge";
import type { GameState, SevenWondersAction } from "@boardgames/core/games/7-wonders/types";

/**
 * The in-repo build (`scripts/build-sw7-agent.mjs` makes it on Railway). This module runs
 * from `src/games/` in dev and from the tsup bundle `dist/` in prod, so the repo root is a
 * different number of levels up: walk up until `cpp/seven-wonders/build/sw7` is there.
 * (Until 2026-12-15 a fixed `../../../../` missed it from `dist/`, so every prod Oracle
 * seat silently played as Scholar.)
 */
export function findRepoSw7(from = dirname(fileURLToPath(import.meta.url))): string | null {
  for (let dir = from; ; dir = dirname(dir)) {
    const bin = resolve(dir, "cpp/seven-wonders/build/sw7");
    if (existsSync(bin)) return bin;
    if (dirname(dir) === dir) return null;
  }
}
const SW7 = process.env.SW7_BIN ?? findRepoSw7() ?? "cpp/seven-wonders/build/sw7 (not found)";
const ARGS = (process.env.SW7_ARGS ?? "").split(/\s+/).filter(Boolean);
/**
 * How long one search may think before the seat plays as Scholar instead. The live profile
 * is the benchmarked search (3000 passes), which needs up to ~13 s for a 7-player opening
 * pick (p95 on the research VM) — a shorter cap would quietly swap the Hard AI for Scholar.
 */
const TIMEOUT_MS = Number(process.env.SW7_TIMEOUT_MS ?? 30000);

const execFileAsync = promisify(execFile);

/**
 * Options for `sw7 side` (Strategist's wonder side): the time box sits well
 * inside TIMEOUT_MS; SW7_SIDE_ARGS adds or overrides keys (threads=, budget=…).
 */
const SIDE_ARGS = [
  "threads=4",
  "budget=4000",
  ...(process.env.SW7_SIDE_ARGS ?? "").split(/\s+/),
].filter(Boolean);

/** Runs `sw7 <command>` with `input` on stdin; resolves to its stdout. */
function runSw7(input: string, command = "move", args = ARGS): Promise<string> {
  const child = execFileAsync(SW7, [command, ...args], {
    timeout: TIMEOUT_MS,
    maxBuffer: 1 << 20,
  });
  child.child.stdin?.end(input);
  return child.then(({ stdout }) => stdout);
}

async function chooseCppMove(
  gs: GameState,
  seat: number,
  strategies?: SeatStrategies,
): Promise<SevenWondersAction | null> {
  try {
    if (gs.phase === "choosing-sides") {
      // `sw7 side` reads base boards only: an expansion game's side is chosen as Scholar would.
      if (gs.expansions) return null;
      if (gs.sideChoices?.[seat] !== null) return null;
      const out = await runSw7(serializeSideSetup(gs, seat), "side", SIDE_ARGS);
      const side = parseSideAnswer(out);
      const detail = out.trim().split("\n")[1] ?? "";
      console.log(`[7w] Strategist seat ${seat} picks side ${side ?? "?"} ${detail}`);
      return side ? { type: "choose-side", side } : null;
    }
    const t0 = Date.now();
    const out = await runSw7(serializePosition(gs, seat, strategies));
    const ms = Date.now() - t0;
    const move = parseMoveAnswer(gs, seat, out);
    // The seat plays as Scholar whenever this is null: say so, or a Hard game
    // could quietly be a Medium one.
    if (!move)
      console.warn(
        `[7w] Oracle seat ${seat} declined: no legal move in "${out.trim()}" (${ms} ms)`,
      );
    else if (ms > TIMEOUT_MS / 2) console.warn(`[7w] Oracle seat ${seat} slow move: ${ms} ms`);
    return move;
  } catch (err) {
    console.warn(`[7w] Oracle seat ${seat} declined: ${declineReason(err)}`);
    return null;
  }
}

/** Why a `sw7` call failed, in a few words (a timeout kills the child). */
function declineReason(err: unknown): string {
  if (err instanceof Error) {
    const e: Error & { killed?: unknown; signal?: unknown; code?: unknown } = err;
    if (e.killed === true || e.signal === "SIGTERM") return `timeout after ${TIMEOUT_MS} ms`;
    if (e.code !== undefined) return `exit ${String(e.code)}`;
    return e.message.split("\n")[0] ?? "error";
  }
  return String(err);
}

/**
 * `sw7 move`'s answer as the legal action it names, or null (the "no move"
 * sentinel, a malformed line, a move that isn't legal here). A base game answers
 * the 5-number tuple, a Leaders / Cities / Armada game the 10-number expansion
 * tuple (cpp-bridge.ts canonXOfAction).
 */
export function parseMoveAnswer(
  gs: GameState,
  seat: number,
  out: string,
): SevenWondersAction | null {
  const canon = out.trim().split(/\s+/).map(Number);
  if (canon.some(Number.isNaN)) return null;
  if (gs.expansions) return canon.length === 10 ? matchCanonX(gs, seat, canon) : null;
  if (canon.length !== 5) return null;
  return matchCanon(gs, seat, canon as [number, number, number, number, number]);
}

let resolved: SevenWondersAgent | null | undefined;

/**
 * The C++ agent, or `null` when the binary is missing or SW7_ENABLE=0. Checked
 * once, on the first 7 Wonders session.
 */
export function sevenWondersSearchAgent(): SevenWondersAgent | null {
  if (resolved !== undefined) return resolved;
  if (process.env.SW7_ENABLE === "0") {
    resolved = null;
  } else if (!existsSync(SW7)) {
    // Loud wherever the binary was meant to exist (Railway builds it; SW7_ENABLE=1 asks).
    if (process.env.SW7_ENABLE === "1" || process.env.RAILWAY_ENVIRONMENT) {
      console.warn(`[7w] no sw7 binary at ${SW7} — search (Oracle) seats play as Scholar`);
    }
    resolved = null;
  } else {
    console.log(`[7w] C++ search agent: ${SW7} (${ARGS.join(" ") || "defaults"})`);
    resolved = chooseCppMove;
  }
  return resolved;
}
