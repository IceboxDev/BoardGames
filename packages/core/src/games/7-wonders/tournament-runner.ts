/**
 * 7 Wonders in the local tournament runner: the game's own machine, driven to
 * the end with no reveal pause, its `search` seats bound to the same C++
 * search the server runs (`server/src/games/seven-wonders-agent.ts`: `sw7 move`
 * with the same binary, env and defaults). Needs the binary — build it with
 * `make -C cpp/seven-wonders cli`, or point SW7_BIN at one.
 *
 * Unlike the server, a failed search does not quietly play a random move: a
 * "search" seat that played randomly would make the results a lie, so the
 * game fails and the runner writes nothing.
 *
 * A `search` seat plays any table size 3–7; Random and Architect (the
 * heuristic, pure TypeScript) need no binary.
 */

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { GameOutcome } from "../../machines/outcome";
import { playMachineToEnd } from "../../tournament/drive-machine";
import type { TournamentSimulator } from "../../tournament/simulator";
import type { SeatStrategies, SevenWondersAgent } from "./ai/agent";
import {
  matchCanon,
  parseSideAnswer,
  serializePosition,
  serializeSideSetup,
} from "./ai/cpp-bridge";
import { sevenWondersSpec, withSevenWondersAgent } from "./machine";

const DEFAULT_BIN = fileURLToPath(
  new URL("../../../../../cpp/seven-wonders/build/sw7", import.meta.url),
);
const SW7 = process.env.SW7_BIN ?? DEFAULT_BIN;
const ARGS = (process.env.SW7_ARGS ?? "").split(/\s+/).filter(Boolean);
/** A whole game, all decisions included — far above what one needs. */
const GAME_TIMEOUT_MS = 10 * 60_000;

const execFileAsync = promisify(execFile);

/** As the server's `sw7 side` options (`seven-wonders-agent.ts`); SW7_SIDE_ARGS adds keys. */
const SIDE_ARGS = [
  "threads=4",
  "budget=4000",
  ...(process.env.SW7_SIDE_ARGS ?? "").split(/\s+/),
].filter(Boolean);

/** The server's agent, except that every failure throws instead of declining. */
const searchAgent: SevenWondersAgent = async (gs, seat, strategies) => {
  // The opening wonder-side choice has its own command, as on the server.
  if (gs.phase === "choosing-sides") {
    if (gs.sideChoices?.[seat] !== null) return null;
    const side = execFileAsync(SW7, ["side", ...SIDE_ARGS], {
      timeout: 60_000,
      maxBuffer: 1 << 20,
    });
    side.child.stdin?.end(serializeSideSetup(gs, seat));
    const answer = parseSideAnswer((await side).stdout);
    if (!answer) throw new Error("sw7 side gave no side");
    return { type: "choose-side", side: answer };
  }
  const child = execFileAsync(SW7, ["move", ...ARGS], {
    timeout: 60_000,
    maxBuffer: 1 << 20,
  });
  child.child.stdin?.end(serializePosition(gs, seat, strategies));
  const canon = (await child).stdout.trim().split(/\s+/).map(Number);
  if (canon.length !== 5 || canon.some(Number.isNaN)) {
    throw new Error(`sw7 answered "${canon.join(" ")}"`);
  }
  const action = matchCanon(gs, seat, canon as [number, number, number, number, number]);
  if (!action) throw new Error(`sw7's move ${canon.join(" ")} is not legal for seat ${seat}`);
  return action;
};

export const sevenWondersSimulator: TournamentSimulator<Promise<GameOutcome>> = {
  playerCounts: [3, 4, 5],

  simulate({ strategies, seed }) {
    if (strategies.includes("search")) {
      if (!existsSync(SW7)) {
        throw new Error(`no sw7 binary at ${SW7} — run \`make -C cpp/seven-wonders cli\``);
      }
    }

    // The machine retries a failed AI turn; the first failure ends the game here.
    const abort = new AbortController();
    const agent: SevenWondersAgent = async (gs, seat) => {
      try {
        return await searchAgent(gs, seat, strategies as SeatStrategies);
      } catch (err) {
        abort.abort(err);
        throw err;
      }
    };
    return playMachineToEnd(
      sevenWondersSpec,
      withSevenWondersAgent(agent).provide({ delays: { revealDelay: 0 } }),
      {
        strategies,
        seed,
        config: sevenWondersSpec.manifest.config.parse({}),
        timeoutMs: GAME_TIMEOUT_MS,
      },
      { signal: abort.signal },
    );
  },
};
