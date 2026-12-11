/**
 * Server-side C++ search agent for 7 Wonders — what the `search` AI seat
 * (Strategist) plays when the `sw7` binary is present (build it with
 * `make agent` in cpp/seven-wonders); set SW7_ENABLE=0 to turn it off. Calls
 * `sw7 move` (position + history on stdin → canonical move) asynchronously, so
 * a search never blocks the event loop, and maps the result back to a legal
 * action. Any table size 3–7. On any failure it declines (null) and the seat
 * plays as Architect (see core ai/agent.ts). Server-only so core stays free of
 * subprocess dependencies.
 *
 * `sw7 move` plays the benchmarked search by default (`profile=live`: the gate
 * baseline, with `nets/value-net4.bin`); it needs the `nets/` directory beside
 * the binary's `build/` (or SW7_NETS / `nets=`), and declines when a net is
 * missing.
 *
 * Env: SW7_BIN (binary path; defaults to the repo build), SW7_ARGS (extra
 * `key=value` options for `sw7 move`, e.g. "profile=live-r2" or "iters=1500";
 * an unknown key makes it decline). On Railway, build the binary in the image
 * and set SW7_BIN — see the C++ README.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import type { SeatStrategies, SevenWondersAgent } from "@boardgames/core/games/7-wonders/ai/agent";
import { matchCanon, serializePosition } from "@boardgames/core/games/7-wonders/ai/cpp-bridge";
import type { GameState, SevenWondersAction } from "@boardgames/core/games/7-wonders/types";

// Default to the in-repo build (works in dev); prod should set SW7_BIN explicitly.
const DEFAULT_BIN = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../cpp/seven-wonders/build/sw7",
);
const SW7 = process.env.SW7_BIN ?? DEFAULT_BIN;
const ARGS = (process.env.SW7_ARGS ?? "").split(/\s+/).filter(Boolean);
/** How long one search may think before the seat plays as Architect instead. */
const TIMEOUT_MS = Number(process.env.SW7_TIMEOUT_MS ?? 8000);

const execFileAsync = promisify(execFile);

/** Runs `sw7 move` with the position on stdin; resolves to its stdout. */
function runSw7(position: string): Promise<string> {
  const child = execFileAsync(SW7, ["move", ...ARGS], {
    timeout: TIMEOUT_MS,
    maxBuffer: 1 << 20,
  });
  child.child.stdin?.end(position);
  return child.then(({ stdout }) => stdout);
}

async function chooseCppMove(
  gs: GameState,
  seat: number,
  strategies?: SeatStrategies,
): Promise<SevenWondersAction | null> {
  try {
    const out = (await runSw7(serializePosition(gs, seat, strategies))).trim();
    const canon = out.split(/\s+/).map(Number);
    if (canon.length !== 5 || canon.some(Number.isNaN)) return null;
    return matchCanon(gs, seat, canon as [number, number, number, number, number]);
  } catch {
    return null;
  }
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
    if (process.env.SW7_ENABLE === "1") {
      console.warn(`[7w] SW7_ENABLE=1 but no binary at ${SW7} — search seats play as Architect`);
    }
    resolved = null;
  } else {
    console.log(`[7w] C++ search agent: ${SW7} (${ARGS.join(" ") || "defaults"})`);
    resolved = chooseCppMove;
  }
  return resolved;
}
