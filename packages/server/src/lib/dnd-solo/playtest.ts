// The pipeline's playtest gate: scripted players run a published pack through the real run
// service and Dungeon Master (staging only — the CLI refuses prod). Each style plays a quick
// hero with the pack's premades as companions; whenever the DM pauses for a roll the player
// rolls; whenever a battle starts the hero fights with the tactics AI (the same commands a
// person would send). The report says whether the adventure is fit to publish.

import { nextTacticalCommand } from "@boardgames/core/games/dungeons-and-dragons/ai/tactics";
import type { AdventurePack } from "@boardgames/core/games/dungeons-and-dragons/pack/schema";
import type { RunCommand } from "@boardgames/core/games/dungeons-and-dragons/run/commands";
import { controllerOf } from "@boardgames/core/games/dungeons-and-dragons/run/state";
import { getDb } from "../../db.ts";
import { onDmRefusal } from "./dm.ts";
import { leaksMechanics } from "./prompts.ts";
import {
  battleCommand,
  beginTurn,
  joinLobby,
  loadRun,
  openLobby,
  pickLobbyHero,
  rollForTurn,
  SoloError,
  say,
  startLobby,
  startRun,
} from "./runner.ts";
import { getTurn, listPublished, openTurn } from "./store.ts";

export const PLAY_STYLES = {
  curious: [
    "I look around carefully. What do I notice?",
    "I ask the nearest person what happened here.",
    "I examine the strangest thing in sight more closely.",
    "We follow the most promising path onward.",
    "I search the area for anything hidden.",
    "I ask my companions what they make of it.",
    "We press on toward where the trouble is.",
    "I try to find out who is behind all this.",
  ],
  bold: [
    "We head straight for the danger.",
    "I draw my weapon and advance.",
    "I kick the door open.",
    "I attack the closest enemy.",
    "We charge on ahead.",
    "I demand answers, loudly.",
    "I climb up to get a better view.",
    "We push deeper.",
  ],
  talker: [
    "I greet everyone warmly and introduce myself.",
    "I try to persuade them to help us.",
    "I ask about local rumours.",
    "I offer to help with their problem.",
    "I ask my companion to tell me about themselves.",
    "I try to calm everyone down.",
    "I bargain for a better price.",
    "I tell a joke to break the tension.",
  ],
  /** Multiplayer: two people take turns; the second always speaks while the DM is busy. */
  party: [
    "I look around and tell the others what I see.",
    "I'll keep watch while you talk to them.",
    "I ask who's in charge here.",
    "I search for tracks or anything out of place.",
    "We follow the lead together.",
    "I go first — stay close behind me.",
    "I check whether my friend is all right.",
    "Let's split the work: I'll ask around, you look for clues.",
  ],
} as const;
export type PlayStyle = keyof typeof PLAY_STYLES;

export interface StyleResult {
  readonly style: PlayStyle;
  readonly runId: string;
  readonly turns: number;
  readonly rolls: number;
  readonly battles: number;
  readonly battlesWon: number;
  readonly leaks: number;
  readonly errors: number;
  readonly stuck: boolean;
  readonly locations: number;
  readonly status: string;
  readonly refusals: Record<string, number>;
  readonly spendUsd: number;
  readonly secondsPerTurn: number;
  /** Party style: lines queued while the DM spoke, and rule breaks the server let through. */
  readonly queued?: number;
  readonly guardFailures?: string[];
}

export interface PlaytestReport {
  readonly packId: string;
  readonly version: number;
  readonly at: string;
  readonly styles: StyleResult[];
  readonly passed: boolean;
  readonly reasons: string[];
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Gate thresholds: no errors, no stuck turn, at most one leak, and the party moves somewhere. */
export function judge(styles: readonly StyleResult[]): { passed: boolean; reasons: string[] } {
  const reasons: string[] = [];
  for (const s of styles) {
    if (s.errors > 0) reasons.push(`${s.style}: ${s.errors} DM turn(s) failed`);
    if (s.stuck) reasons.push(`${s.style}: a turn got stuck`);
    if (s.leaks > 1) reasons.push(`${s.style}: ${s.leaks} narrations leaked mechanics`);
    // A wipe in a dozen turns means the fights are out of reach for the party the module expects.
    if (s.status === "lost")
      reasons.push(
        `${s.style}: the party was wiped out after ${s.turns} turn(s) (${s.battlesWon}/${s.battles} fights won)`,
      );
    // The DM hitting the same wall again and again: a tool or the pack doesn't allow what it needs.
    for (const [why, n] of Object.entries(s.refusals))
      if (n >= 3) reasons.push(`${s.style}: the DM was refused ${n}× — ${why}`);
    for (const g of s.guardFailures ?? []) reasons.push(`${s.style}: ${g}`);
  }
  // The adventure is stuck only if no style that presses on got anywhere: one scripted style
  // ignoring the scene's way forward (kicking a warded door for 12 turns) is the script, not the
  // module. The talker never asks to go anywhere, so it doesn't count.
  const movers = styles.filter((s) => s.style !== "talker" && s.status === "active");
  if (movers.length > 0 && movers.every((s) => s.locations < 2))
    reasons.push(`no style ever left the start (${movers.map((s) => s.style).join(", ")})`);
  return { passed: reasons.length === 0, reasons };
}

async function playStyle(
  packId: string,
  owner: string,
  style: PlayStyle,
  turns: number,
  log: (l: string) => void,
  partner: string | null,
): Promise<StyleResult> {
  const pack = (await listPublished()).find((p) => p.pack.meta.id === packId);
  if (!pack) throw new Error(`pack "${packId}" isn't published here`);
  const refusals: Record<string, number> = {};
  const off = onDmRefusal((cmd: RunCommand, reason: string) => {
    const key = `${cmd.type}: ${reason.replace(/"[^"]*"/g, '"…"').slice(0, 80)}`;
    refusals[key] = (refusals[key] ?? 0) + 1;
  });
  if (style === "party") {
    try {
      return await playParty(pack.pack, owner, partner, turns, log, refusals);
    } finally {
      off();
    }
  }
  const runId = await startRun(owner, {
    packId,
    party: [
      {
        kind: "quick",
        name: "Wren",
        speciesId: "halfling",
        classId: "rogue",
        backgroundId: "criminal",
        control: "player",
      },
      ...pack.pack.premades
        .slice(0, 2)
        .map((p) => ({ kind: "premade" as const, premadeId: p.id, control: "companion" as const })),
    ],
    options: { difficulty: "standard", narration: "standard", language: "en" },
  });
  log(`[playtest] ${style}: run ${runId}`);
  const s = {
    turns: 0,
    seconds: 0,
    leaks: 0,
    rolls: 0,
    battles: 0,
    battlesWon: 0,
    errors: 0,
    stuck: false,
  };

  const settle = async (): Promise<void> => {
    for (let i = 0; i < 400; i++) {
      const open = await openTurn(runId);
      if (!open) return;
      if (open.status === "awaiting-roll") {
        s.rolls += 1;
        try {
          await rollForTurn(runId, owner, open.id);
        } catch (err) {
          log(`[playtest] ${style} ✗ roll: ${String(err).slice(0, 160)}`);
          s.errors += 1;
          s.stuck = true;
          return;
        }
      }
      await wait(1500);
    }
    s.stuck = true;
  };
  const wonCount = async () =>
    Object.values((await loadRun(runId, owner)).state.encounters).filter((x) => x === "won").length;
  const fight = async (): Promise<void> => {
    let fought = false;
    const wonBefore = await wonCount();
    for (let i = 0; i < 300; i++) {
      const loaded = await loadRun(runId, owner);
      const b = loaded.state.world.battle;
      if (!b) break;
      if (!fought) {
        fought = true;
        s.battles += 1;
      }
      const actor = b.turnState.unit;
      if (loaded.state.world.units[actor]?.control !== "player") break;
      const r = await battleCommand(
        runId,
        owner,
        loaded.state.seq,
        nextTacticalCommand(loaded.state.world, actor),
      );
      if (r.refused)
        await battleCommand(runId, owner, r.view.seq, { type: "end-turn", unit: actor });
    }
    if (fought && (await wonCount()) > wonBefore) s.battlesWon += 1;
  };
  const record = async (turnId: string): Promise<void> => {
    const t = await getTurn(turnId);
    if (!t) return;
    if (t.status === "error") s.errors += 1;
    if (leaksMechanics(t.narration)) s.leaks += 1;
    log(
      `[playtest] ${style} ▶ ${t.input_json.text.slice(0, 60)} → ${t.narration.slice(0, 120).replace(/\s+/g, " ")}…`,
    );
  };

  try {
    await settle();
    const first = await getDb().execute({
      sql: "SELECT id FROM dnd_solo_turns WHERE run_id = ? ORDER BY created_at LIMIT 1",
      args: [runId],
    });
    if (first.rows[0]) await record(String(first.rows[0].id));
    const moves = PLAY_STYLES[style];
    for (let i = 0; i < turns && !s.stuck; i++) {
      await fight();
      await wait(2500); // a finished fight starts an aftermath turn a moment later
      await settle();
      if ((await loadRun(runId, owner)).state.status !== "active") break;
      const started = Date.now();
      const text = moves[i % moves.length] ?? "I look around.";
      try {
        const turn = await beginTurn(runId, owner, { text, to: null }).catch(async (err) => {
          if (!String(err).includes("still speaking")) throw err;
          await settle();
          return beginTurn(runId, owner, { text, to: null });
        });
        await settle();
        s.turns += 1;
        s.seconds += (Date.now() - started) / 1000;
        await record(turn.id);
      } catch (err) {
        log(`[playtest] ${style} ✗ ${String(err).slice(0, 200)}`);
        s.errors += 1;
      }
    }
    await fight();
    await settle();
  } finally {
    off();
  }
  const final = await loadRun(runId, owner);
  return {
    style,
    runId,
    turns: s.turns,
    rolls: s.rolls,
    battles: s.battles,
    battlesWon: s.battlesWon,
    leaks: s.leaks,
    errors: s.errors,
    stuck: s.stuck,
    locations: final.state.visited.length,
    status: final.state.status,
    refusals,
    spendUsd: final.row.spend_usd,
    secondsPerTurn: s.turns ? s.seconds / s.turns : 0,
  };
}

export async function runPlaytest(args: {
  packId: string;
  owner: string;
  /** A second member for the party style (Multiplayer). */
  partner?: string | null;
  styles: readonly PlayStyle[];
  turns: number;
  log?: (line: string) => void;
}): Promise<PlaytestReport> {
  const log = args.log ?? (() => {});
  const pub = (await listPublished()).find((p) => p.pack.meta.id === args.packId);
  if (!pub) throw new Error(`pack "${args.packId}" isn't published here`);
  const styles: StyleResult[] = [];
  for (const style of args.styles) {
    try {
      styles.push(
        await playStyle(args.packId, args.owner, style, args.turns, log, args.partner ?? null),
      );
    } catch (err) {
      // The DM resting (budget, AI off) stops every style the same way: say so once and stop.
      if (/resting|budget|switched off/i.test(String(err))) {
        log(`[playtest] stopped: ${String(err).slice(0, 200)}`);
        throw err;
      }
      // One style breaking must not lose the others' results.
      log(`[playtest] ${style} ✗ crashed: ${String(err).slice(0, 200)}`);
      styles.push({
        style,
        runId: "",
        turns: 0,
        rolls: 0,
        battles: 0,
        battlesWon: 0,
        leaks: 0,
        errors: 1,
        stuck: true,
        locations: 0,
        status: "crashed",
        refusals: {},
        spendUsd: 0,
        secondsPerTurn: 0,
      });
    }
  }
  const verdict = judge(styles);
  return {
    packId: args.packId,
    version: pub.version,
    at: new Date().toISOString(),
    styles,
    ...verdict,
  };
}

/**
 * The party style: a real lobby with two members, then a Multiplayer run. Each round one member
 * speaks and the other answers at once — while the DM is still busy, so that line must queue.
 * Rolls are thrown by the asked hero's player, battle turns by each hero's player, and every
 * round also tries the wrong member to make sure the server refuses.
 */
async function playParty(
  pack: AdventurePack,
  owner: string,
  partner: string | null,
  turns: number,
  log: (l: string) => void,
  refusals: Record<string, number>,
): Promise<StyleResult> {
  if (!partner) throw new Error("the party style needs a second member (--partner)");
  const guardFailures: string[] = [];
  const expectRefusal = async (what: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
      guardFailures.push(`the server let ${what}`);
    } catch (err) {
      if (!(err instanceof SoloError)) guardFailures.push(`${what}: ${String(err).slice(0, 120)}`);
    }
  };
  const lobby = await openLobby(owner, pack.meta.id, {
    difficulty: "standard",
    narration: "brief",
    language: "en",
  });
  await joinLobby(partner, lobby.code);
  const premade = pack.premades[0];
  await pickLobbyHero(
    owner,
    lobby.id,
    premade
      ? { kind: "premade", premadeId: premade.id }
      : {
          kind: "quick",
          name: "Bram",
          speciesId: "human",
          classId: "fighter",
          backgroundId: "soldier",
        },
  );
  if (premade)
    await expectRefusal("two members bring the same premade", () =>
      pickLobbyHero(partner, lobby.id, { kind: "premade", premadeId: premade.id }),
    );
  await pickLobbyHero(partner, lobby.id, {
    kind: "quick",
    name: "Wren",
    speciesId: "elf",
    classId: "cleric",
    backgroundId: "acolyte",
  });
  await expectRefusal("a guest start the party", () => startLobby(partner, lobby.id));
  const runId = await startLobby(owner, lobby.id);
  log(`[playtest] party: run ${runId} (code ${lobby.code})`);
  const s = {
    turns: 0,
    seconds: 0,
    leaks: 0,
    rolls: 0,
    battles: 0,
    battlesWon: 0,
    errors: 0,
    stuck: false,
    queued: 0,
  };
  const members = [owner, partner];
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 400; i++) {
      const open = await openTurn(runId);
      if (!open) return;
      if (open.status === "awaiting-roll" && open.pending_json) {
        const state = (await loadRun(runId, owner)).state;
        const roller = controllerOf(state, open.pending_json.who) ?? owner;
        const wrong = members.find((m) => m !== roller);
        if (wrong)
          await expectRefusal("the wrong member roll", () => rollForTurn(runId, wrong, open.id));
        s.rolls += 1;
        try {
          await rollForTurn(runId, roller, open.id);
        } catch (err) {
          log(`[playtest] party ✗ roll: ${String(err).slice(0, 160)}`);
          s.errors += 1;
          s.stuck = true;
          return;
        }
      }
      await wait(1500);
    }
    s.stuck = true;
  };
  const wonCount = async () =>
    Object.values((await loadRun(runId, owner)).state.encounters).filter((x) => x === "won").length;
  const fight = async (): Promise<void> => {
    let fought = false;
    const wonBefore = await wonCount();
    let wrongTried = false;
    for (let i = 0; i < 300; i++) {
      const loaded = await loadRun(runId, owner);
      const b = loaded.state.world.battle;
      if (!b) break;
      if (!fought) {
        fought = true;
        s.battles += 1;
      }
      const actor = b.turnState.unit;
      if (loaded.state.world.units[actor]?.control !== "player") break;
      const who = controllerOf(loaded.state, actor) ?? owner;
      const cmd = nextTacticalCommand(loaded.state.world, actor);
      const wrong = members.find((m) => m !== who);
      if (wrong && !wrongTried) {
        wrongTried = true;
        await expectRefusal("the wrong member move a hero", () =>
          battleCommand(runId, wrong, loaded.state.seq, cmd),
        );
      }
      const r = await battleCommand(runId, who, loaded.state.seq, cmd);
      if (r.refused) await battleCommand(runId, who, r.view.seq, { type: "end-turn", unit: actor });
    }
    if (fought && (await wonCount()) > wonBefore) s.battlesWon += 1;
  };
  try {
    await settle();
    const lines = PLAY_STYLES.party;
    for (let i = 0; i < turns && !s.stuck; i++) {
      await fight();
      await wait(2500);
      await settle();
      if ((await loadRun(runId, owner)).state.status !== "active") break;
      const speaker = members[i % 2] ?? owner;
      const other = members[(i + 1) % 2] ?? partner;
      const started = Date.now();
      try {
        const first = await say(runId, speaker, {
          text: lines[i % lines.length] ?? "I look around.",
          to: null,
        });
        // The other member chimes in at once: the DM is speaking, so this must queue.
        const second = await say(runId, other, {
          text: lines[(i + 3) % lines.length] ?? "Agreed.",
          to: null,
        });
        if (first.queued) guardFailures.push("a line to an idle DM was queued");
        if (second.queued) s.queued += 1;
        await settle();
        // The queued line starts the DM's next turn by itself.
        if (second.queued) {
          await wait(1500);
          await settle();
        }
        s.turns += 1;
        s.seconds += (Date.now() - started) / 1000;
        const t = first.turn ? await getTurn(first.turn.id) : null;
        if (t?.status === "error") s.errors += 1;
        if (t && leaksMechanics(t.narration)) s.leaks += 1;
        if (t)
          log(
            `[playtest] party ▶ ${t.input_json.text.slice(0, 60)} → ${t.narration.slice(0, 120).replace(/\s+/g, " ")}…`,
          );
      } catch (err) {
        log(`[playtest] party ✗ ${String(err).slice(0, 200)}`);
        s.errors += 1;
      }
    }
    await fight();
    await settle();
  } catch (err) {
    log(`[playtest] party ✗ ${String(err).slice(0, 200)}`);
    s.errors += 1;
  }
  if (s.turns > 2 && s.queued === 0)
    guardFailures.push("no line was ever queued while the DM spoke");
  const queuedLeft = await getDb().execute({
    sql: "SELECT COUNT(*) AS n FROM dnd_solo_queue WHERE run_id = ?",
    args: [runId],
  });
  if (Number(queuedLeft.rows[0]?.n ?? 0) > 0)
    guardFailures.push("a queued line was never answered");
  const final = await loadRun(runId, owner);
  return {
    style: "party",
    runId,
    turns: s.turns,
    rolls: s.rolls,
    battles: s.battles,
    battlesWon: s.battlesWon,
    leaks: s.leaks,
    errors: s.errors,
    stuck: s.stuck,
    locations: final.state.visited.length,
    status: final.state.status,
    refusals,
    spendUsd: final.row.spend_usd,
    secondsPerTurn: s.turns ? s.seconds / s.turns : 0,
    queued: s.queued,
    guardFailures,
  };
}
