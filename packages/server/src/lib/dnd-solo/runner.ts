// D&D Singleplayer — the run service. Joins the store (persistence), the core engine (rules) and
// the DM agent (words). Every mutation of a run goes through `withRunLock` (one at a time per run
// in this process) and `appendCommands` (the seq primary key stops a second process).
//
// A DM turn is a background job: POST answers at once with the turn row, the job streams events
// over the run's SSE hub and finishes the row (done / awaiting-roll / error). Battle commands are
// synchronous: the player's move, then every monster's and companion's turn until it's the
// player's again — all recorded as ordinary commands so a replay needs no AI.

import type { BattleCommand } from "@boardgames/core/games/dungeons-and-dragons/engine/commands";
import type { EngineEvent } from "@boardgames/core/games/dungeons-and-dragons/engine/events";
import type { AdventurePack } from "@boardgames/core/games/dungeons-and-dragons/pack/schema";
import { playAutomaticTurns } from "@boardgames/core/games/dungeons-and-dragons/run/auto";
import {
  applyRunCommand,
  type RunCommand,
  replayRun,
} from "@boardgames/core/games/dungeons-and-dragons/run/commands";
import { quickHero } from "@boardgames/core/games/dungeons-and-dragons/run/quick-hero";
import {
  controllerOf,
  createRun,
  heroesOf,
  type PartyMember,
  type RunStart,
  type RunState,
} from "@boardgames/core/games/dungeons-and-dragons/run/state";
import { buildRunView } from "@boardgames/core/games/dungeons-and-dragons/run/view";
import { randomSeed } from "@boardgames/core/lib/rng";
import type {
  CreateRunRequest,
  FeedResponse,
  LobbyHero,
  LobbyView,
  NewPartyMember,
  PlayerAction,
  RunSummary,
  RunView,
  TurnView,
} from "@boardgames/core/protocol";
import {
  adventureArtUrl,
  CreateRunRequestSchema,
  LobbyHeroSchema,
  MAX_GROUP_PLAYERS,
} from "@boardgames/core/protocol";
import type { ModelMessage } from "ai";
import { aiAvailable } from "../ai/config.ts";
import {
  type DmOutcome,
  foldChronicle,
  rollResultMessage,
  runDm,
  summarizeEvents,
  type TurnSession,
} from "./dm.ts";
import { awayMembers, publish } from "./hub.ts";
import { companionFloor, type Exchange, turnBrief } from "./prompts.ts";
import {
  addAutosave,
  addMembers,
  addSpend,
  appendCommands,
  type CommandEntry,
  clearQueue,
  createLobby,
  getLobby,
  getLobbyByCode,
  getMemory,
  getPackVersion,
  getRun,
  getRunById,
  getTurn,
  insertRun,
  insertTurn,
  type LobbyRow,
  LobbySeatSchema,
  listAutosaves,
  listCommands,
  listMembers,
  listOpenLobbies,
  listPublished,
  listQueue,
  listRuns,
  listTurns,
  openTurn,
  queueLine,
  type RunRow,
  type StoredTurn,
  setMemory,
  spendToday,
  truncateRun,
  updateLobby,
  updateTurn,
} from "./store.ts";
import { lookupUsers } from "./users.ts";

export class SoloError extends Error {
  constructor(
    public readonly status: 400 | 403 | 404 | 409 | 429 | 503,
    message: string,
    public readonly code: string,
  ) {
    super(message);
    this.name = "SoloError";
  }
}

const envNum = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};
/** A spending cap that may be switched off: `off` = no cap (e.g. on our own Claude account). */
const envCap = (name: string, fallback: number) =>
  process.env[name]?.trim().toLowerCase() === "off"
    ? Number.POSITIVE_INFINITY
    : envNum(name, fallback);
/** Per DM turn: a guard against a runaway agent loop, never switched off. */
export const TURN_BUDGET_USD = () => envNum("DND_SOLO_TURN_BUDGET_USD", 0.6);
export const RUN_BUDGET_USD = () => envCap("DND_SOLO_RUN_BUDGET_USD", 40);
export const DAILY_BUDGET_USD = () => envCap("DND_SOLO_DAILY_USD", 8);
/** Raw exchanges kept verbatim before the oldest are folded into the chronicle. */
const RECENT_WINDOW = 10;

/* -------------------------------------------------------------- locking */

const locks = new Map<string, Promise<unknown>>();

export async function withRunLock<T>(runId: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(runId) ?? Promise.resolve();
  let release: () => void = () => {};
  const mine = new Promise<void>((r) => {
    release = r;
  });
  const chained = prev.then(() => mine);
  locks.set(runId, chained);
  await prev.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(runId) === chained) locks.delete(runId);
  }
}

/* ---------------------------------------------------------------- loads */

export interface LoadedRun {
  readonly row: RunRow;
  readonly pack: AdventurePack;
  readonly state: RunState;
}

export async function loadRun(runId: string, userId: string): Promise<LoadedRun> {
  const row = await getRun(runId, userId);
  if (!row) throw new SoloError(404, "No such adventure run.", "NOT_FOUND");
  const pack = await getPackVersion(row.pack_id, row.pack_version);
  if (!pack) throw new SoloError(503, "This adventure's content is missing.", "PACK_MISSING");
  return { row, pack, state: row.state_json };
}

/* ---------------------------------------------------------- Multiplayer */

/** A member gone this long has their hero's battle turns played by the stand-in. */
export const STAND_IN_GRACE_MS = 2 * 60_000;

export function isGroupRun(s: RunState): boolean {
  return Object.keys(s.controllers).length > 0;
}

/** The hero a member plays (the owner's is the run's hero in a solo run). */
export function unitOf(s: RunState, userId: string, ownerId: string): string | null {
  for (const [unit, uid] of Object.entries(s.controllers)) if (uid === userId) return unit;
  return userId === ownerId ? s.hero : null;
}

/** Person-played heroes whose player is away (Multiplayer only). */
function standInsFor(runId: string, s: RunState): Set<string> {
  if (!isGroupRun(s)) return new Set();
  const away = awayMembers(runId, Object.values(s.controllers), STAND_IN_GRACE_MS);
  return new Set(
    Object.entries(s.controllers)
      .filter(([, uid]) => away.has(uid))
      .map(([unit]) => unit),
  );
}

const firstName = (name: string | null) => (name ?? "").trim().split(/\s+/)[0] || "A friend";

async function memberNames(runId: string): Promise<Record<string, string>> {
  return Object.fromEntries((await listMembers(runId)).map((m) => [m.user_id, firstName(m.name)]));
}

async function dmResting(row: RunRow): Promise<string | null> {
  if (!aiAvailable()) return "The Dungeon Master is away (AI is switched off). Battles still play.";
  // A table of several people gets a budget per person; the daily cap is the host's.
  if (row.spend_usd >= RUN_BUDGET_USD() * Math.max(1, heroesOf(row.state_json).length))
    return "This adventure has used its Dungeon Master budget.";
  if ((await spendToday(row.user_id)) >= DAILY_BUDGET_USD())
    return "The Dungeon Master is resting until tomorrow (daily limit).";
  return null;
}

export async function runView(loaded: LoadedRun, userId: string): Promise<RunView> {
  const group = isGroupRun(loaded.state);
  return buildRunView(loaded.pack, loaded.state, {
    id: loaded.row.id,
    autosaves: await listAutosaves(loaded.row.id),
    dmResting: await dmResting(loaded.row),
    viewerUnit: unitOf(loaded.state, userId, loaded.row.user_id),
    names: group ? await memberNames(loaded.row.id) : {},
  });
}

function turnView(t: StoredTurn, events: readonly EngineEvent[]): TurnView {
  const p = t.pending_json;
  return {
    id: t.id,
    status: t.status,
    input: t.input_json.auto ? "" : t.input_json.text,
    narration: t.narration,
    speech: t.speech_json,
    suggestions: t.suggestions_json,
    events: [...events],
    pending: p
      ? {
          who: p.who,
          whoName: p.whoName,
          label: p.label,
          reason: p.reason,
          dc: p.dc,
          advantage: p.advantage,
          modifier: p.modifier,
        }
      : null,
    error: t.error,
    createdAt: t.created_at,
  };
}

export async function feed(runId: string, limit = 30): Promise<FeedResponse> {
  const turns = await listTurns(runId, limit + 1);
  const hasMore = turns.length > limit;
  const shown = hasMore ? turns.slice(1) : turns;
  const fromSeq = shown[0]?.seq_start ?? 0;
  const cmds = await listCommands(runId, fromSeq);
  const byTurn = new Map<string, EngineEvent[]>();
  const loose: FeedResponse["loose"] = [];
  for (const c of cmds) {
    if (c.turn_id) {
      const list = byTurn.get(c.turn_id) ?? [];
      list.push(...c.events_json);
      byTurn.set(c.turn_id, list);
    } else loose.push({ seq: c.seq, events: c.events_json });
  }
  return {
    turns: shown.map((t) => turnView(t, byTurn.get(t.id) ?? [])),
    loose: loose.slice(-300),
    hasMore,
  };
}

export async function summaries(userId: string): Promise<RunSummary[]> {
  const rows = await listRuns(userId);
  const out: RunSummary[] = [];
  for (const r of rows) {
    const pack = await getPackVersion(r.pack_id, r.pack_version);
    const s = r.state_json;
    const hero = s.world.units[unitOf(s, userId, r.user_id) ?? s.hero];
    const others = isGroupRun(s)
      ? (await listMembers(r.id)).filter((m) => m.user_id !== userId).map((m) => firstName(m.name))
      : [];
    out.push({
      id: r.id,
      packId: r.pack_id,
      adventureTitle: pack?.meta.title ?? r.pack_id,
      heroName: hero?.def.name ?? r.title,
      heroClass: Object.keys(hero?.def.classes ?? {})[0] ?? "",
      level: hero?.def.level ?? 1,
      status: r.status,
      locationName: pack?.locations.find((l) => l.id === s.location)?.name ?? s.location,
      chapterTitle: pack?.chapters.find((c) => c.id === s.chapter)?.title ?? "",
      updatedAt: r.updated_at,
      createdAt: r.created_at,
      with: others,
    });
  }
  return out;
}

/* ---------------------------------------------------------------- start */

async function resolveMember(
  m: NewPartyMember,
  i: number,
  pack: AdventurePack,
): Promise<PartyMember> {
  const id = `pc${i + 1}`;
  if (m.kind === "builder") return { ...m, id };
  if (m.kind === "quick") {
    try {
      return quickHero({
        id,
        name: m.name,
        speciesId: m.speciesId,
        classId: m.classId,
        backgroundId: m.backgroundId,
        control: m.control,
      });
    } catch {
      throw new SoloError(400, "That hero can't be built.", "BAD_PARTY");
    }
  }
  // A premade from the adventure itself. Solo play never takes the group's tabletop sheets.
  const p = pack.premades.find((x) => x.id === m.premadeId);
  if (!p) throw new SoloError(400, `Unknown companion "${m.premadeId}".`, "BAD_PARTY");
  return {
    kind: "builder",
    id,
    control: m.control,
    input: { ...p.builder, persona: p.persona, portrait: adventureArtUrl(p.portrait) },
  };
}

export async function startRun(userId: string, raw: CreateRunRequest): Promise<string> {
  const req = CreateRunRequestSchema.parse(raw);
  if (req.party.filter((m) => m.control === "player").length !== 1)
    throw new SoloError(400, "Exactly one hero is yours to play.", "BAD_PARTY");
  return createAndOpen({
    ownerId: userId,
    packId: req.packId,
    party: req.party,
    options: req.options,
    controllers: {},
  });
}

/** Build, store and open a run (solo, or a lobby's group: `controllers` maps pcN → member). */
async function createAndOpen(args: {
  ownerId: string;
  packId: string;
  party: readonly NewPartyMember[];
  options: RunStart["options"];
  controllers: Record<string, string>;
}): Promise<string> {
  const published = (await listPublished()).find((p) => p.pack.meta.id === args.packId);
  if (!published) throw new SoloError(404, "That adventure isn't available.", "NOT_FOUND");
  const party = await Promise.all(args.party.map((m, i) => resolveMember(m, i, published.pack)));
  const start: RunStart = {
    packId: args.packId,
    packVersion: published.version,
    seed: randomSeed() | 0,
    party,
    options: args.options,
    controllers: args.controllers,
  };
  let state: RunState;
  try {
    state = createRun(published.pack, start);
  } catch (err) {
    throw new SoloError(
      400,
      `That party can't be built: ${err instanceof Error ? err.message : String(err)}`,
      "BAD_PARTY",
    );
  }
  const hero = state.world.units[state.hero];
  const runId = await insertRun({
    userId: args.ownerId,
    start,
    state,
    title: hero?.def.name ?? "Hero",
  });
  const members = Object.entries(args.controllers).map(([unitId, userId]) => ({
    userId,
    unitId,
    role: userId === args.ownerId ? ("host" as const) : ("player" as const),
  }));
  await addMembers(runId, members);
  await addAutosave(
    runId,
    0,
    `The start — ${published.pack.locations.find((l) => l.id === state.location)?.name ?? ""}`,
  );
  // The DM opens the adventure.
  if (aiAvailable())
    await beginTurn(runId, args.ownerId, {
      text: "(The adventure begins. Set the scene.)",
      to: null,
      auto: true,
    });
  return runId;
}

/* ------------------------------------------------------------- DM turns */

async function recentExchanges(runId: string): Promise<{
  chronicle: string;
  recent: Exchange[];
  foldable: Exchange[];
  chronicleSeq: number;
  speakers: string[];
}> {
  const mem = await getMemory(runId);
  const chron = mem.find((m) => m.kind === "chronicle" && m.key === "main");
  const turns = (await listTurns(runId, 60)).filter((t) => t.status === "done");
  const after = turns.filter((t) => t.seq_start >= (chron?.upto_seq ?? -1));
  const ex = after.map((t) => ({
    player: t.input_json.auto ? `(${t.input_json.text})` : t.input_json.text,
    dm: [t.narration, ...t.speech_json.map((x) => `${x.name}: "${x.text}"`)].join(" "),
  }));
  const speakers = turns.flatMap((t) => t.speech_json.map((x) => x.who));
  return {
    chronicle: chron?.text ?? "",
    recent: ex.slice(-RECENT_WINDOW),
    foldable: ex.length > RECENT_WINDOW + 4 ? ex.slice(0, ex.length - RECENT_WINDOW) : [],
    chronicleSeq:
      after[Math.max(0, after.length - RECENT_WINDOW) - 1]?.seq_start ?? chron?.upto_seq ?? 0,
    speakers,
  };
}

export async function beginTurn(
  runId: string,
  userId: string,
  input: { text: string; to: string | null; auto?: boolean; battleSummary?: string },
): Promise<StoredTurn> {
  return withRunLock(runId, async () => {
    const loaded = await loadRun(runId, userId);
    if (loaded.state.status !== "active")
      throw new SoloError(409, "This adventure is over.", "RUN_OVER");
    const open = await openTurn(runId);
    if (open)
      throw new SoloError(
        409,
        open.status === "awaiting-roll"
          ? "Roll the dice first."
          : "The Dungeon Master is still speaking.",
        "TURN_OPEN",
      );
    const resting = await dmResting(loaded.row);
    if (resting) throw new SoloError(503, resting, "DM_RESTING");
    const turnId = await insertTurn({
      runId,
      userId,
      seqStart: loaded.state.seq,
      input: { text: input.text, to: input.to, auto: input.auto ?? false },
    });
    const turn = await getTurn(turnId);
    if (!turn) throw new SoloError(503, "Couldn't start the turn.", "TURN_FAILED");
    publish(runId, { type: "turn", turn: turnView(turn, []) });
    const mem = await recentExchanges(runId);
    const brief = turnBrief({
      pack: loaded.pack,
      s: loaded.state,
      chronicle: mem.chronicle,
      recent: mem.recent,
      playerText: input.text,
      to: input.to,
      floor: companionFloor(loaded.state, input.text, mem.speakers),
      battleSummary: input.battleSummary ?? null,
    });
    const messages: ModelMessage[] = [{ role: "user", content: brief }];
    void processTurn(runId, userId, turnId, messages).catch((err) =>
      console.error("[dnd-solo] turn crashed", err),
    );
    return turn;
  });
}

/** Run (or resume) the DM for a turn, persist what it did, finish the row. */
async function processTurn(
  runId: string,
  userId: string,
  turnId: string,
  messages: ModelMessage[],
): Promise<void> {
  let drain = false;
  await withRunLock(runId, async () => {
    const loaded = await loadRun(runId, userId);
    const fromSeq = loaded.state.seq;
    const sess: TurnSession = {
      pack: loaded.pack,
      state: loaded.state,
      entries: [],
      turnId,
      onEvents: (seq, events) => publish(runId, { type: "events", seq, events: [...events] }),
    };
    let outcome: DmOutcome;
    let cost = 0;
    let runIdAi = "";
    try {
      const r = await runDm({ sess, messages, budgetUsd: TURN_BUDGET_USD() });
      outcome = r.outcome;
      cost = r.costUsd;
      runIdAi = r.runId;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await updateTurn(turnId, {
        status: "error",
        error: `The Dungeon Master lost the thread (${msg.slice(0, 200)}). Try again.`,
      });
      const t = await getTurn(turnId);
      if (t) publish(runId, { type: "turn", turn: turnView(t, []) });
      return;
    }
    // Battle turns that follow a DM-started fight (monsters who act before the hero).
    let s = sess.state;
    const entries = [...sess.entries];
    const started = entries.some((e) => e.command.type === "start-encounter");
    if (s.world.battle) {
      const auto = playAutomaticTurns(loaded.pack, s, ["player"], 400, standInsFor(runId, s));
      s = auto.state;
      for (const st of auto.steps)
        entries.push({ command: st.command, events: st.events, actor: "ai", turnId: null });
    }
    await appendCommands(runId, fromSeq, entries, s);
    await addSpend(runId, cost);
    const moved = entries.some((e) => e.command.type === "move-party");
    if (moved)
      await addAutosave(
        runId,
        s.seq,
        `Arrived at ${loaded.pack.locations.find((l) => l.id === s.location)?.name ?? s.location}`,
      );
    if (started) await addAutosave(runId, fromSeq, "Before the fight");
    if (outcome.kind === "pause") {
      await updateTurn(turnId, {
        status: "awaiting-roll",
        messages: outcome.messages,
        pending: outcome.pending,
        addCost: cost,
        callIds: [runIdAi],
      });
    } else {
      const n = outcome.narration;
      await updateTurn(turnId, {
        status: "done",
        narration: n.narration,
        speech: n.speech,
        suggestions: n.suggestions,
        messages: [],
        pending: null,
        addCost: cost,
        callIds: [runIdAi],
      });
    }
    const t = await getTurn(turnId);
    if (t)
      publish(runId, {
        type: "turn",
        turn: turnView(
          t,
          entries.flatMap((e) => (e.turnId === turnId ? e.events : [])),
        ),
      });
    publish(runId, {
      type: "run",
      run: await runView(
        { ...loaded, state: s, row: { ...loaded.row, spend_usd: loaded.row.spend_usd + cost } },
        userId,
      ),
    });
    if (outcome.kind === "done") void maybeFold(runId, s.options.language).catch(() => undefined);
    drain = outcome.kind === "done" && s.status === "active" && isGroupRun(s);
  });
  // Lines the party said while the DM was speaking start the next turn.
  if (drain) void drainQueue(runId).catch((err) => console.error("[dnd-solo] queue", err));
}

/** Label a member's line with their hero (Multiplayer), so the DM knows who said what. */
function labelLine(s: RunState, unitId: string, text: string): string {
  return `${s.world.units[unitId]?.def.name ?? unitId} (${unitId}): ${text}`;
}

async function drainQueue(runId: string): Promise<void> {
  const row = await getRunById(runId);
  if (!row || (await openTurn(runId))) return;
  const queued = await listQueue(runId);
  if (queued.length === 0) return;
  const s = row.state_json;
  const text = queued.map((q) => labelLine(s, q.unit_id, q.text)).join("\n");
  await clearQueue(
    runId,
    queued.map((q) => q.user_id),
  );
  await beginTurn(runId, row.user_id, { text, to: null });
}

/**
 * A member says something. Solo: starts the DM's turn. Multiplayer: starts it when the DM is
 * free (with every line queued meanwhile), else queues the line for the DM's next turn.
 */
export async function say(
  runId: string,
  userId: string,
  input: { text: string; to: string | null },
): Promise<{ turn: StoredTurn | null; queued: boolean }> {
  const loaded = await loadRun(runId, userId);
  if (!isGroupRun(loaded.state))
    return { turn: await beginTurn(runId, userId, input), queued: false };
  const unit = unitOf(loaded.state, userId, loaded.row.user_id);
  if (!unit) throw new SoloError(403, "You have no hero in this adventure.", "NOT_A_MEMBER");
  if (loaded.state.status !== "active")
    throw new SoloError(409, "This adventure is over.", "RUN_OVER");
  if (await openTurn(runId)) {
    await queueLine(runId, userId, unit, input.text);
    return { turn: null, queued: true };
  }
  const queued = (await listQueue(runId)).filter((q) => q.user_id !== userId);
  const lines = [
    ...queued.map((q) => labelLine(loaded.state, q.unit_id, q.text)),
    labelLine(loaded.state, unit, input.text),
  ];
  await clearQueue(runId, [...queued.map((q) => q.user_id), userId]);
  try {
    return {
      turn: await beginTurn(runId, userId, { text: lines.join("\n"), to: input.to }),
      queued: false,
    };
  } catch (err) {
    // The DM started speaking in between: keep the line for its next turn.
    if (err instanceof SoloError && err.code === "TURN_OPEN") {
      await queueLine(runId, userId, unit, input.text);
      return { turn: null, queued: true };
    }
    throw err;
  }
}

async function maybeFold(runId: string, language: string): Promise<void> {
  const mem = await recentExchanges(runId);
  if (mem.foldable.length === 0) return;
  const text = await foldChronicle(mem.chronicle, mem.foldable, language);
  await setMemory(runId, "chronicle", "main", text, mem.chronicleSeq);
}

/** The player presses Roll on a paused turn. */
export async function rollForTurn(
  runId: string,
  userId: string,
  turnId: string,
): Promise<StoredTurn> {
  const resume = await withRunLock(runId, async () => {
    const loaded = await loadRun(runId, userId);
    const turn = await getTurn(turnId);
    if (!turn || turn.run_id !== runId) throw new SoloError(404, "No such turn.", "NOT_FOUND");
    if (turn.status !== "awaiting-roll" || !turn.pending_json)
      throw new SoloError(409, "Nothing to roll.", "NO_ROLL");
    const p = turn.pending_json;
    const roller = controllerOf(loaded.state, p.who);
    if (roller && roller !== userId)
      throw new SoloError(403, `It's ${p.whoName}'s roll.`, "NOT_YOUR_ROLL");
    const cmd: RunCommand = {
      type: "check",
      who: p.who,
      ability: p.ability as "str",
      skill: (p.skill ?? null) as "athletics" | null,
      dc: p.dc ?? 10,
      advantage: p.advantage,
      reason: p.reason,
      clue: p.clue,
    };
    let r = applyRunCommand(loaded.pack, loaded.state, cmd);
    if (r.refused && p.clue) r = applyRunCommand(loaded.pack, loaded.state, { ...cmd, clue: null });
    if (r.refused) {
      // The roll can't be made (the hero went down, is paralysed…). Never leave the run stuck on
      // a Roll button that always fails: hand the reason back to the DM as the roll's result.
      await updateTurn(turnId, { status: "processing", pending: null });
      const messages = [
        ...(turn.messages_json as ModelMessage[]),
        rollResultMessage(
          p.toolCallId,
          `NO ROLL: ${r.refused}. The check could not be made — narrate what happens instead, or ask a hero who can act.`,
        ),
      ];
      return { messages };
    }
    await appendCommands(
      runId,
      loaded.state.seq,
      [{ command: cmd, events: r.events, actor: "player", turnId }],
      r.state,
    );
    publish(runId, { type: "events", seq: r.state.seq, events: r.events });
    await updateTurn(turnId, { status: "processing", pending: null });
    const summary = summarizeEvents(r.state, loaded.pack, r.events);
    const messages = [
      ...(turn.messages_json as ModelMessage[]),
      rollResultMessage(p.toolCallId, summary),
    ];
    return { messages };
  });
  void processTurn(runId, userId, turnId, resume.messages).catch((err) =>
    console.error("[dnd-solo] resume crashed", err),
  );
  const t = await getTurn(turnId);
  if (!t) throw new SoloError(404, "No such turn.", "NOT_FOUND");
  return t;
}

/* -------------------------------------------------------------- battles */

function battleSummary(pack: AdventurePack, s: RunState, events: readonly EngineEvent[]): string {
  return summarizeEvents(
    s,
    pack,
    events.filter((e) => e.type !== "check"),
  )
    .split("\n")
    .slice(-40)
    .join("\n");
}

async function applyPlayerCommands(
  runId: string,
  userId: string,
  seq: number,
  build: (loaded: LoadedRun) => RunCommand[],
): Promise<{ view: RunView; events: EngineEvent[]; refused: string | null }> {
  let aftermath: string | null = null;
  const out = await withRunLock(runId, async () => {
    const loaded = await loadRun(runId, userId);
    if (loaded.state.seq !== seq)
      throw new SoloError(409, "The table moved on — refreshing.", "STALE");
    if (await openTurn(runId))
      throw new SoloError(409, "Wait for the Dungeon Master.", "TURN_OPEN");
    let s = loaded.state;
    const entries: CommandEntry[] = [];
    const events: EngineEvent[] = [];
    const inBattle = s.world.battle !== null;
    for (const cmd of build(loaded)) {
      const r = applyRunCommand(loaded.pack, s, cmd);
      if (r.refused) {
        return { view: await runView(loaded, userId), events: r.events, refused: r.refused };
      }
      s = r.state;
      entries.push({ command: cmd, events: r.events, actor: "player", turnId: null });
      events.push(...r.events);
    }
    if (s.world.battle) {
      const auto = playAutomaticTurns(loaded.pack, s, ["player"], 400, standInsFor(runId, s));
      s = auto.state;
      for (const st of auto.steps)
        entries.push({ command: st.command, events: st.events, actor: "ai", turnId: null });
      events.push(...auto.events);
    }
    await appendCommands(runId, loaded.state.seq, entries, s);
    publish(runId, { type: "events", seq: s.seq, events });
    const view = await runView({ ...loaded, state: s }, userId);
    publish(runId, { type: "run", run: view });
    if (inBattle && !s.world.battle && s.status === "active")
      aftermath = battleSummary(loaded.pack, s, events);
    return { view, events, refused: null };
  });
  if (aftermath !== null && aiAvailable()) {
    const text = aftermath;
    void beginTurn(runId, userId, {
      text: "(The fight is over.)",
      to: null,
      auto: true,
      battleSummary: text,
    }).catch(() => undefined);
  }
  return out;
}

export async function battleCommand(
  runId: string,
  userId: string,
  seq: number,
  cmd: BattleCommand,
) {
  return applyPlayerCommands(runId, userId, seq, (loaded) => {
    const actor = loaded.state.world.battle?.turnState.unit;
    const u = actor ? loaded.state.world.units[actor] : undefined;
    if (!u || u.control !== "player")
      throw new SoloError(409, "It isn't your turn.", "NOT_YOUR_TURN");
    const owner = actor ? controllerOf(loaded.state, actor) : null;
    if (owner && owner !== userId)
      throw new SoloError(409, `It's ${u.def.name}'s turn.`, "NOT_YOUR_TURN");
    if (cmd.unit !== actor) throw new SoloError(400, "That isn't your hero.", "NOT_YOUR_UNIT");
    return [{ type: "battle", cmd }];
  });
}

export async function playerAction(
  runId: string,
  userId: string,
  seq: number,
  action: PlayerAction,
) {
  return applyPlayerCommands(runId, userId, seq, (loaded) => {
    switch (action.type) {
      case "short-rest":
        return [{ type: "short-rest", hitDice: action.hitDice }];
      case "long-rest":
        return [{ type: "long-rest" }];
      case "level-up": {
        if (!loaded.state.party.includes(action.unit))
          throw new SoloError(400, "Not in your party.", "BAD_UNIT");
        // Multiplayer: your own hero; companions are the host's to level.
        const owner = controllerOf(loaded.state, action.unit) ?? loaded.row.user_id;
        if (isGroupRun(loaded.state) && owner !== userId)
          throw new SoloError(403, "That hero is someone else's to level up.", "NOT_YOURS");
        return [
          {
            type: "level-up",
            unit: action.unit,
            hp: action.hp,
            spells: action.spells,
            cantrips: action.cantrips,
          },
        ];
      }
      case "move-party":
        return [{ type: "move-party", to: action.to }];
      case "flee":
        return [{ type: "end-encounter", outcome: "fled" }];
    }
  });
}

/* --------------------------------------------------------------- rewind */

export async function rewind(runId: string, userId: string, seq: number): Promise<RunView> {
  return withRunLock(runId, async () => {
    const loaded = await loadRun(runId, userId);
    if (isGroupRun(loaded.state) && loaded.row.user_id !== userId)
      throw new SoloError(403, "Only the host can turn back time.", "NOT_HOST");
    const saves = await listAutosaves(runId);
    if (!saves.some((a) => a.seq === seq))
      throw new SoloError(400, "You can only go back to a saved moment.", "NOT_AUTOSAVE");
    if (await openTurn(runId))
      throw new SoloError(409, "Wait for the Dungeon Master first.", "TURN_OPEN");
    const initial = createRun(loaded.pack, loaded.row.start_json);
    const cmds = (await listCommands(runId, 0))
      .filter((c) => c.seq <= seq)
      .map((c) => c.command_json);
    const state = replayRun(loaded.pack, initial, cmds);
    await truncateRun(runId, seq, state);
    const view = await runView({ ...loaded, state }, userId);
    publish(runId, { type: "run", run: view });
    return view;
  });
}

/* ----------------------------------------------------------- adventures */

export async function adventures() {
  return (await listPublished()).map(({ pack, version }) => ({
    id: pack.meta.id,
    version,
    title: pack.meta.title,
    tagline: pack.meta.tagline,
    blurb: pack.meta.blurb,
    kind: pack.meta.kind,
    levelRange: pack.meta.levelRange,
    startLevel: pack.meta.startLevel,
    art: adventureArtUrl(pack.meta.art),
    premades: pack.premades.map((p) => ({
      id: p.id,
      name: p.builder.name,
      classId: p.builder.classId,
      speciesId: p.builder.speciesId,
      role: p.role,
      persona: p.persona,
      portrait: adventureArtUrl(p.portrait),
    })),
  }));
}

/**
 * Multiplayer: a member went away. When their hero's battle turn is up and they are still gone
 * after the grace, the stand-in plays it (and every automatic turn after it).
 */
export async function nudgeRun(runId: string): Promise<void> {
  const row = await getRunById(runId);
  if (!row || row.status !== "active") return;
  const s = row.state_json;
  const actor = s.world.battle?.turnState.unit;
  if (!actor || !standInsFor(runId, s).has(actor)) return;
  if (await openTurn(runId)) return;
  await applyPlayerCommands(runId, row.user_id, s.seq, () => []).catch(() => undefined);
}

/* ---------------------------------------------------------------- lobby */

async function lobbyView(row: LobbyRow, viewer: string): Promise<LobbyView> {
  const published = (await listPublished()).find((p) => p.pack.meta.id === row.pack_id);
  const pack = published?.pack;
  const seats = row.seats_json.map((x) => LobbySeatSchema.parse(x));
  const users = await usersById(seats.map((x) => x.userId));
  return {
    id: row.id,
    code: row.invite_code,
    packId: row.pack_id,
    adventureTitle: pack?.meta.title ?? row.pack_id,
    hostId: row.host_id,
    you: viewer,
    seats: seats.map((seat) => {
      const hero = seat.hero ? LobbyHeroSchema.safeParse(seat.hero) : null;
      const h = hero?.success ? hero.data : null;
      const u = users.get(seat.userId);
      return {
        userId: seat.userId,
        name: firstName(u?.name ?? null),
        picture: u?.picture ?? null,
        hero: h,
        heroLabel: h && pack ? heroLabel(h, pack) : null,
      };
    }),
    companions: row.companions_json,
    options: row.options_json as LobbyView["options"],
    status: row.status,
    runId: row.run_id,
  };
}

function heroLabel(h: LobbyHero, pack: AdventurePack): string {
  if (h.kind === "quick") return `${h.name} — ${h.speciesId} ${h.classId}`;
  const p = pack.premades.find((x) => x.id === h.premadeId);
  return p ? `${p.builder.name} — ${p.builder.speciesId} ${p.builder.classId}` : h.premadeId;
}

async function usersById(
  ids: readonly string[],
): Promise<Map<string, { name: string | null; picture: string | null }>> {
  const out = new Map<string, { name: string | null; picture: string | null }>();
  for (const m of await lookupUsers(ids)) out.set(m.id, { name: m.name, picture: m.picture });
  return out;
}

async function lobbyFor(lobbyId: string, userId: string): Promise<LobbyRow> {
  const row = await getLobby(lobbyId);
  if (!row || !row.seats_json.some((x) => LobbySeatSchema.parse(x).userId === userId))
    throw new SoloError(404, "No such party.", "NOT_FOUND");
  return row;
}

export async function openLobby(
  userId: string,
  packId: string,
  options: RunStart["options"],
): Promise<LobbyView> {
  if (!(await listPublished()).some((p) => p.pack.meta.id === packId))
    throw new SoloError(404, "That adventure isn't available.", "NOT_FOUND");
  return lobbyView(await createLobby({ hostId: userId, packId, options }), userId);
}

export async function getLobbyView(lobbyId: string, userId: string): Promise<LobbyView> {
  return lobbyView(await lobbyFor(lobbyId, userId), userId);
}

export async function myLobbies(userId: string): Promise<LobbyView[]> {
  return Promise.all((await listOpenLobbies(userId)).map((r) => lobbyView(r, userId)));
}

export async function joinLobby(userId: string, code: string): Promise<LobbyView> {
  const row = await getLobbyByCode(code);
  if (!row) throw new SoloError(404, "No open party has that code.", "NOT_FOUND");
  const seats = row.seats_json.map((x) => LobbySeatSchema.parse(x));
  if (!seats.some((x) => x.userId === userId)) {
    if (seats.length + row.companions_json.length >= MAX_GROUP_PLAYERS)
      throw new SoloError(409, "That party is full.", "FULL");
    seats.push({ userId, hero: null });
    await updateLobby(row.id, { seats });
  }
  return getLobbyView(row.id, userId);
}

export async function leaveLobby(userId: string, lobbyId: string): Promise<void> {
  const row = await lobbyFor(lobbyId, userId);
  if (row.status !== "open") return;
  if (row.host_id === userId) {
    await updateLobby(row.id, { status: "closed" });
    return;
  }
  const seats = row.seats_json
    .map((x) => LobbySeatSchema.parse(x))
    .filter((x) => x.userId !== userId);
  await updateLobby(row.id, { seats });
}

export async function pickLobbyHero(
  userId: string,
  lobbyId: string,
  hero: LobbyHero,
): Promise<LobbyView> {
  const row = await lobbyFor(lobbyId, userId);
  if (row.status !== "open") throw new SoloError(409, "This party has already set off.", "STARTED");
  const seats = row.seats_json.map((x) => LobbySeatSchema.parse(x));
  if (hero.kind === "premade") {
    const pack = (await listPublished()).find((p) => p.pack.meta.id === row.pack_id)?.pack;
    if (!pack?.premades.some((p) => p.id === hero.premadeId))
      throw new SoloError(400, "That hero isn't in this adventure.", "BAD_PARTY");
    const taken = seats.some(
      (x) =>
        x.userId !== userId &&
        LobbyHeroSchema.safeParse(x.hero).data?.kind === "premade" &&
        (x.hero as { premadeId: string }).premadeId === hero.premadeId,
    );
    if (taken || row.companions_json.includes(hero.premadeId))
      throw new SoloError(409, "Someone already brings that hero.", "TAKEN");
  }
  await updateLobby(row.id, {
    seats: seats.map((x) => (x.userId === userId ? { ...x, hero } : x)),
  });
  return getLobbyView(row.id, userId);
}

export async function setLobbyCompanions(
  userId: string,
  lobbyId: string,
  companions: string[],
): Promise<LobbyView> {
  const row = await lobbyFor(lobbyId, userId);
  if (row.host_id !== userId)
    throw new SoloError(403, "Only the host picks companions.", "NOT_HOST");
  const seats = row.seats_json.map((x) => LobbySeatSchema.parse(x));
  const pack = (await listPublished()).find((p) => p.pack.meta.id === row.pack_id)?.pack;
  const heroPremades = new Set(
    seats
      .map((x) => LobbyHeroSchema.safeParse(x.hero).data)
      .flatMap((h) => (h?.kind === "premade" ? [h.premadeId] : [])),
  );
  const clean = [...new Set(companions)].filter(
    (id) => pack?.premades.some((p) => p.id === id) && !heroPremades.has(id),
  );
  if (seats.length + clean.length > MAX_GROUP_PLAYERS)
    throw new SoloError(400, `A party is at most ${MAX_GROUP_PLAYERS}.`, "FULL");
  await updateLobby(row.id, { companions: clean });
  return getLobbyView(row.id, userId);
}

export async function setLobbyOptions(
  userId: string,
  lobbyId: string,
  options: RunStart["options"],
): Promise<LobbyView> {
  const row = await lobbyFor(lobbyId, userId);
  if (row.host_id !== userId)
    throw new SoloError(403, "Only the host sets the options.", "NOT_HOST");
  await updateLobby(row.id, { options });
  return getLobbyView(row.id, userId);
}

/** The host sets off: every seated member with a hero plays it; companions fill the party. */
export async function startLobby(userId: string, lobbyId: string): Promise<string> {
  const row = await lobbyFor(lobbyId, userId);
  if (row.host_id !== userId)
    throw new SoloError(403, "Only the host starts the adventure.", "NOT_HOST");
  if (row.status === "started" && row.run_id) return row.run_id;
  if (row.status !== "open") throw new SoloError(409, "This party was closed.", "CLOSED");
  const seats = row.seats_json.map((x) => LobbySeatSchema.parse(x));
  const ready = seats.flatMap((x) => {
    const h = LobbyHeroSchema.safeParse(x.hero);
    return h.success ? [{ userId: x.userId, hero: h.data }] : [];
  });
  if (ready.length < seats.length)
    throw new SoloError(409, "Everyone needs a hero first.", "NOT_READY");
  if (ready.length < 2)
    throw new SoloError(
      409,
      "A party needs at least two people — play Singleplayer alone.",
      "NOT_READY",
    );
  // The host's hero comes first, so it is the run's `hero`.
  ready.sort((a, b) => (a.userId === row.host_id ? -1 : b.userId === row.host_id ? 1 : 0));
  const party: NewPartyMember[] = [
    ...ready.map((r) => ({ ...r.hero, control: "player" as const })),
    ...row.companions_json.map((premadeId) => ({
      kind: "premade" as const,
      premadeId,
      control: "companion" as const,
    })),
  ];
  const controllers = Object.fromEntries(ready.map((r, i) => [`pc${i + 1}`, r.userId]));
  // Mark it started first, so a double click can't make two runs.
  await updateLobby(row.id, { status: "started" });
  try {
    const runId = await createAndOpen({
      ownerId: row.host_id,
      packId: row.pack_id,
      party,
      options: row.options_json as RunStart["options"],
      controllers,
    });
    await updateLobby(row.id, { runId });
    return runId;
  } catch (err) {
    await updateLobby(row.id, { status: "open" });
    throw err;
  }
}
