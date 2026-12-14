/**
 * Plays the battle turns nobody is waiting on: every monster's, and each
 * companion's when its brain isn't answering (stand-in). Each step is an
 * ordinary RunCommand, recorded in the log like any other, so a replay never
 * needs the AI — only the commands.
 */
import { nextTacticalCommand } from "../ai/tactics";
import type { EngineEvent } from "../engine/events";
import type { AdventurePack } from "../pack/schema";
import { applyRunCommand, type RunCommand } from "./commands";
import type { RunState } from "./state";

export interface AutoResult {
  readonly state: RunState;
  readonly events: EngineEvent[];
  readonly commands: RunCommand[];
  /** Each command with its own events, in order (what the server stores). */
  readonly steps: { command: RunCommand; events: EngineEvent[] }[];
}

/** Whose turn it is in the running battle, or null. */
export function currentActor(s: RunState): string | null {
  return s.world.battle?.turnState.unit ?? null;
}

/**
 * Apply tactical commands until it is the turn of a creature controlled by
 * someone in `waitFor` (default: the player), or the battle ends. Companions
 * are played by tactics unless "companion" is in `waitFor`. `standIn` names
 * person-played heroes whose player is away: tactics play their turn too.
 */
export function playAutomaticTurns(
  pack: AdventurePack,
  state: RunState,
  waitFor: readonly ("player" | "companion")[] = ["player"],
  maxCommands = 400,
  standIn: ReadonlySet<string> = new Set(),
): AutoResult {
  let s = state;
  const events: EngineEvent[] = [];
  const commands: RunCommand[] = [];
  const steps: { command: RunCommand; events: EngineEvent[] }[] = [];
  for (let i = 0; i < maxCommands; i++) {
    const actor = currentActor(s);
    if (!actor || s.status !== "active") break;
    const u = s.world.units[actor];
    if (!u) break;
    if (u.control === "player" && waitFor.includes("player") && !standIn.has(actor)) break;
    if (u.control === "companion" && waitFor.includes("companion")) break;
    let cmd: RunCommand = { type: "battle", cmd: nextTacticalCommand(s.world, actor) };
    let r = applyRunCommand(pack, s, cmd);
    if (r.refused) {
      cmd = { type: "battle", cmd: { type: "end-turn", unit: actor } };
      r = applyRunCommand(pack, s, cmd);
    }
    commands.push(cmd);
    events.push(...r.events);
    steps.push({ command: cmd, events: r.events });
    s = r.state;
  }
  return { state: s, events, commands, steps };
}
