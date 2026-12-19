// Plays a game with the AI bots on a fake clock, outside any machine — for
// tests and the bench (server/scripts/botc-bench.ts). Every decision the
// bots need is put to the agent and awaited before the clock moves on, so a
// slow model never changes the game, only how long the run takes.

import { tickVote } from "../apply.ts";
import { nextBotPlan, runBotPlan } from "../bots.ts";
import type { BotcOnline, RoomSeat } from "../state.ts";
import { type AiMemory, brainFor, EMPTY_MEMORY, remember, startThinking } from "./brain.ts";
import { type Thought, think } from "./think.ts";
import type { BotcAiAgent, BotcTuning, Decision } from "./types.ts";

export interface DriveOptions {
  readonly bots: readonly RoomSeat[];
  /** Room seat → strategy id (an AI tier, or anything else for the stand-in). */
  readonly tiers: Readonly<Record<string, string>>;
  readonly agent: BotcAiAgent;
  /** The arm this game plays (default `DEFAULT_TUNING`). */
  readonly tuning?: BotcTuning;
  readonly start?: number;
  readonly maxBeats?: number;
  readonly until?: (game: BotcOnline) => boolean;
  /** Each answered decision (the bench counts and logs them). */
  readonly onThought?: (thought: Thought, decision: Decision, game: BotcOnline) => void;
}

export interface DriveResult {
  readonly game: BotcOnline;
  readonly memory: AiMemory;
  readonly beats: number;
  readonly now: number;
  readonly decisions: number;
  readonly standIns: number;
}

export async function driveGame(start: BotcOnline, opts: DriveOptions): Promise<DriveResult> {
  let game = start;
  let memory = EMPTY_MEMORY;
  let now = opts.start ?? 1_000_000;
  let beats = 0;
  let decisions = 0;
  let standIns = 0;
  const skip = new Set<number>();
  let skipAt = -1;
  const limit = opts.maxBeats ?? 20_000;
  while (beats < limit && game.stage !== "over" && !opts.until?.(game)) {
    game = tickVote(game, now);
    if (skipAt !== game.log.length) skip.clear();
    const needs: Decision[] = [];
    const plan = nextBotPlan(
      game,
      opts.bots,
      skip,
      brainFor(memory, opts.tiers, game, needs, opts.tuning),
    );
    if (needs.length > 0) {
      memory = startThinking(memory, needs, now);
      const thoughts = await Promise.all(needs.map((d) => think(opts.agent, d)));
      thoughts.forEach((t, i) => {
        memory = remember(memory, t, now);
        decisions += 1;
        if (t.standIn) standIns += 1;
        const d = needs[i];
        if (d) opts.onThought?.(t, d, game);
      });
      continue;
    }
    const tick = game.day.vote?.status === "running" ? game.day.vote.nextTickAt : null;
    if (tick != null && (!plan || tick < plan.at)) {
      now = tick;
      continue;
    }
    if (!plan) break;
    now = Math.max(now, plan.at);
    const ran = runBotPlan(game, plan, now);
    if (ran.refused) {
      skip.add(plan.seat);
      skipAt = ran.game.log.length;
    }
    game = ran.game;
    beats += 1;
  }
  return { game, memory, beats, now, decisions, standIns };
}
