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
  createRun,
  type PartyMember,
  type RunStart,
  type RunState,
} from "@boardgames/core/games/dungeons-and-dragons/run/state";
import { buildRunView } from "@boardgames/core/games/dungeons-and-dragons/run/view";
import { randomSeed } from "@boardgames/core/lib/rng";
import type {
  CreateRunRequest,
  FeedResponse,
  NewPartyMember,
  PlayerAction,
  RunSummary,
  RunView,
  TurnView,
} from "@boardgames/core/protocol";
import { CreateRunRequestSchema, displayCharacterName } from "@boardgames/core/protocol";
import type { ModelMessage } from "ai";
import { aiAvailable } from "../ai/config.ts";
import { getCharacter } from "../dnd-characters-db.ts";
import {
  type DmOutcome,
  foldChronicle,
  rollResultMessage,
  runDm,
  summarizeEvents,
  type TurnSession,
} from "./dm.ts";
import { publish } from "./hub.ts";
import { companionFloor, type Exchange, turnBrief } from "./prompts.ts";
import {
  addAutosave,
  addSpend,
  appendCommands,
  type CommandEntry,
  getMemory,
  getPackVersion,
  getRun,
  getTurn,
  insertRun,
  insertTurn,
  listAutosaves,
  listCommands,
  listPublished,
  listRuns,
  listTurns,
  openTurn,
  type RunRow,
  type StoredTurn,
  setMemory,
  spendToday,
  truncateRun,
  updateTurn,
} from "./store.ts";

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
export const TURN_BUDGET_USD = () => envNum("DND_SOLO_TURN_BUDGET_USD", 0.6);
export const RUN_BUDGET_USD = () => envNum("DND_SOLO_RUN_BUDGET_USD", 40);
export const DAILY_BUDGET_USD = () => envNum("DND_SOLO_DAILY_USD", 8);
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

async function dmResting(row: RunRow, userId: string): Promise<string | null> {
  if (!aiAvailable()) return "The Dungeon Master is away (AI is switched off). Battles still play.";
  if (row.spend_usd >= RUN_BUDGET_USD())
    return "This adventure has used its Dungeon Master budget.";
  if ((await spendToday(userId)) >= DAILY_BUDGET_USD())
    return "The Dungeon Master is resting until tomorrow (daily limit).";
  return null;
}

export async function runView(loaded: LoadedRun, userId: string): Promise<RunView> {
  return buildRunView(loaded.pack, loaded.state, {
    id: loaded.row.id,
    autosaves: await listAutosaves(loaded.row.id),
    dmResting: await dmResting(loaded.row, userId),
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
    const hero = s.world.units[s.hero];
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
    });
  }
  return out;
}

/* ---------------------------------------------------------------- start */

async function resolveMember(
  m: NewPartyMember,
  i: number,
  pack: AdventurePack,
  userId: string,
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
  if (m.kind === "premade") {
    const p = pack.premades.find((x) => x.id === m.premadeId);
    if (!p) throw new SoloError(400, `Unknown companion "${m.premadeId}".`, "BAD_PARTY");
    return {
      kind: "builder",
      id,
      control: m.control,
      input: { ...p.builder, persona: p.persona, portrait: null },
    };
  }
  const c = await getCharacter(m.characterId, userId);
  if (!c || !c.sheet)
    throw new SoloError(400, "That character sheet isn't available.", "BAD_PARTY");
  return {
    kind: "sheet",
    id,
    control: m.control,
    characterId: c.id,
    name: displayCharacterName(c.sheet, c.sourceFilename),
    sheet: c.sheet,
  };
}

export async function startRun(userId: string, raw: CreateRunRequest): Promise<string> {
  const req = CreateRunRequestSchema.parse(raw);
  const published = (await listPublished()).find((p) => p.pack.meta.id === req.packId);
  if (!published) throw new SoloError(404, "That adventure isn't available.", "NOT_FOUND");
  if (req.party.filter((m) => m.control === "player").length !== 1)
    throw new SoloError(400, "Exactly one hero is yours to play.", "BAD_PARTY");
  const party = await Promise.all(
    req.party.map((m, i) => resolveMember(m, i, published.pack, userId)),
  );
  const start: RunStart = {
    packId: req.packId,
    packVersion: published.version,
    seed: randomSeed() | 0,
    party,
    options: req.options,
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
  const runId = await insertRun({ userId, start, state, title: hero?.def.name ?? "Hero" });
  await addAutosave(
    runId,
    0,
    `The start — ${published.pack.locations.find((l) => l.id === state.location)?.name ?? ""}`,
  );
  // The DM opens the adventure.
  if (aiAvailable())
    await beginTurn(runId, userId, {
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
    const resting = await dmResting(loaded.row, userId);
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
      const auto = playAutomaticTurns(loaded.pack, s, ["player"]);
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
  });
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
    if (r.refused) throw new SoloError(409, r.refused, "REFUSED");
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
      const auto = playAutomaticTurns(loaded.pack, s, ["player"]);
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
      case "level-up":
        if (!loaded.state.party.includes(action.unit))
          throw new SoloError(400, "Not in your party.", "BAD_UNIT");
        return [
          {
            type: "level-up",
            unit: action.unit,
            hp: action.hp,
            spells: action.spells,
            cantrips: action.cantrips,
          },
        ];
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
    art: pack.meta.art ? `/api/dnd/files/${pack.meta.art}/content` : null,
    premades: pack.premades.map((p) => ({
      id: p.id,
      name: p.builder.name,
      classId: p.builder.classId,
      speciesId: p.builder.speciesId,
      role: p.role,
      persona: p.persona,
    })),
  }));
}
