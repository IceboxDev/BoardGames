// Stand-in bots for the online game, so one person can play it alone: as
// the Storyteller with a bot town, or as a player with a bot Storyteller
// and bot neighbours. They are deliberately dumb — scripted, seeded and
// fair — and a real AI replaces them later behind the same seam:
//
//   nextBotPlan(game, bots) → what the next bot does, and when
//   runBotPlan(game, plan)  → the game after it (through `applyOnline`)
//
// A bot PLAYER decides from its own `playerView` only, so it can't know
// anything its seat doesn't. The bot STORYTELLER reads the whole game, as a
// Storyteller does. Both move through the same actions a person sends.

import { CHARACTERS, type CharacterId, sheetOrderOf } from "../characters.ts";
import { currentNightStep, type NightStep, nightStepId, winPrompts } from "../companion.ts";
import { slayerShot } from "../decisions.ts";
import { suggestedInfo } from "../info.ts";
import { STORYTELLER_SEAT } from "../manifest.ts";
import type { CompanionState } from "../schema.ts";
import { type WakeChoice, wakePrompt, wakersOf } from "../wake-prompts.ts";
import {
  type OnlineAction,
  type PlayerAction,
  STORYTELLER_KINDS,
  StorytellerActionSchema,
  type StorytellerMove,
} from "./actions.ts";
import { nightAsk, nominateAsk, playerRequest, voteAsk } from "./ai/asks.ts";
import type { BotBrain } from "./ai/brain.ts";
import { dayPartOf, describePayload, flat, quoted, storytellerBrief } from "./ai/brief.ts";
import {
  dawnOf,
  FLOOR_LINES_PER_DAY,
  FLOOR_LINES_PER_DAY_UNWATCHED,
  floorBasis,
  floorKey,
  peopleInCircle,
  rankSpeakers,
  readingMs,
  speakerFacts,
  WHISPERS_PER_DAY_GUARD,
} from "./ai/floor.ts";
import { characterNamed, chooseLie, lieOptions } from "./ai/lies.ts";
import type { StoredAnswer } from "./ai/types.ts";
import { applyOnline, chairOf, nameOf, roomSeatOf } from "./apply.ts";
import { type Resolution, resolutionsFor } from "./resolutions.ts";
import type { BotcOnline, DayTimerKind, RoomSeat } from "./state.ts";
import { type PlayerView, playerView } from "./view.ts";

/** Bot town names, by room seat. */
export const BOT_NAMES = [
  "Storyteller",
  "Ada",
  "Basil",
  "Clara",
  "Dorian",
  "Edith",
  "Felix",
  "Greta",
  "Hugo",
  "Iris",
  "Jasper",
  "Kit",
  "Lena",
  "Milo",
  "Nell",
  "Otto",
  "Pip",
  "Quinn",
  "Rosa",
  "Silas",
  "Tess",
] as const;

// How long a bot "takes", in ms after the last thing that happened.
const READ_MS = 900;
const THINK_MS = 1600;
const HAND_MS = 250;
const ST_MS = 1300;
/** A bot's nomination once every person is ready to end the day. */
const NOMINATE_NOW_MS = 2000;
/** …and how long the Storyteller then waits for one before closing the floor. */
const LAST_CALL_MS = 3500;
/** After "Night N falls": the town has a moment before anyone is woken. */
const NIGHTFALL_MS = 3500;
/** The night's last beat before the town wakes. */
const DAWN_MS = 2500;
/** After dawn, before the discussion timer starts (the deaths sink in). */
const MORNING_MS = 3000;

// How long an AI bot may think before the stand-in answers for it.
const NIGHT_DEADLINE_MS = 25_000;
const VOTE_DEADLINE_MS = 20_000;
const NOMINATE_DEADLINE_MS = 20_000;
/** How long past a nomination's deadline the Storyteller still waits for it to be made. */
const NOMINATE_GRACE_MS = 5000;
const TALK_DEADLINE_MS = 30_000;
const ST_DEADLINE_MS = 20_000;

// The bot Storyteller runs the day on timers everyone sees; it moves on when
// one runs out, or sooner once every person in the town says they're ready.
const DISCUSSION_S = 60;
const NOMINATIONS_S = 60;
/** Nominations stay open this much longer after each vote. */
const MORE_NOMINATIONS_S = 30;
/** A nomination's accusation and defence, before the clock starts. */
const DEFENCE_S = 10;
/** Between the last vote and nightfall. */
const DUSK_S = 6;

export type BotMove = PlayerAction | StorytellerMove;

/** One bot's next beat: the actions it sends, in order, once `at` comes. */
export interface BotPlan {
  readonly seat: RoomSeat;
  readonly actions: readonly BotMove[];
  /** Epoch ms. */
  readonly at: number;
  /** Breaks ties between plans due at once (lower goes first). */
  readonly priority?: number;
}

/** A stable roll in [0, 1) for one bot decision: the same game and question, the same answer. */
function roll(seed: number, ...parts: (string | number)[]): number {
  let h = seed ^ 0x9e3779b9;
  for (const ch of parts.join("|")) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

/** A seeded pick-n from `from`. */
function pickSome<T>(from: readonly T[], n: number, seed: number, salt: string): T[] {
  return [...from]
    .map((x, i) => ({ x, k: roll(seed, salt, i) }))
    .sort((a, b) => a.k - b.k)
    .slice(0, n)
    .map((e) => e.x);
}

function lastActionAt(game: BotcOnline): number {
  return game.log.at(-1)?.at ?? 0;
}

const plan = (seat: RoomSeat, actions: BotMove[], at: number, priority = 0): BotPlan => ({
  seat,
  actions,
  at,
  priority,
});

// ── Bot players ─────────────────────────────────────────────────────────

/** What the seat's own view says about its team: am I evil, and who are my fellows. */
function knowledgeOf(view: PlayerView): { evil: boolean; fellows: Set<RoomSeat> } {
  const shown = view.me.shown;
  const type = shown ? CHARACTERS[shown.character].type : undefined;
  const evil = shown?.alignment === "evil" || type === "minion" || type === "demon";
  const fellows = new Set<RoomSeat>();
  for (const d of view.me.inbox) {
    if (d.payload.kind !== "evil-team") continue;
    if (d.payload.demon !== undefined) fellows.add(d.payload.demon);
    for (const m of d.payload.minions) fellows.add(m);
  }
  fellows.delete(view.you);
  return { evil, fellows };
}

/** When today dawned (the public day's `since`), or `null` at night and before the first day. */
function dawnAt(view: Pick<PlayerView, "day">): number | null {
  return view.day.since ?? null;
}

function nightChoice(view: PlayerView, seed: number): PlayerAction | null {
  const wake = view.me.wake;
  if (!wake || wake.choice) return null;
  const prompt = wake.prompt;
  const { evil, fellows } = knowledgeOf(view);
  const salt = `${wake.stepId}:${view.phase.kind === "night" ? view.phase.number : 0}`;
  const script = sheetOrderOf(view.edition).filter((c) => CHARACTERS[c].type !== "traveller");
  const someCharacter = () =>
    script[Math.floor(roll(seed, view.you, salt, "character") * script.length)];

  const pickPlayers = (min: number, max: number, ok: (seat: RoomSeat) => boolean) => {
    const open = view.town.filter((t) => !t.left && ok(t.seat));
    const pool = open.map((t) => t.seat);
    // Point at the living and away from yourself; evil bots spare their own
    // while there is anyone else (an Imp with only Minions left kills one).
    const living = open.filter((t) => t.alive && t.seat !== view.you).map((t) => t.seat);
    const strangers = living.filter((seat) => !(evil && fellows.has(seat)));
    const enough = (list: RoomSeat[]) => list.length >= Math.max(1, min);
    const from = enough(strangers) ? strangers : enough(living) ? living : pool;
    const n = Math.min(max, from.length);
    return n < min ? null : pickSome(from, n, seed, `${view.you}:${salt}`);
  };

  switch (prompt.kind) {
    case "info":
      return null;
    case "players": {
      const seats = pickPlayers(prompt.min, prompt.max, (s) => {
        const t = view.town.find((x) => x.seat === s);
        if (!t) return false;
        if (!prompt.allowSelf && s === view.you) return false;
        if (prompt.excluded.includes(s)) return false;
        if (prompt.filter === "alive" && !t.alive) return false;
        if (prompt.filter === "dead" && t.alive) return false;
        return true;
      });
      return seats ? { kind: "night-choice", stepId: wake.stepId, choice: { seats } } : null;
    }
    case "character": {
      const character = someCharacter();
      return character
        ? { kind: "night-choice", stepId: wake.stepId, choice: { seats: [], character } }
        : null;
    }
    case "player-and-character": {
      const seats = pickPlayers(1, 1, (s) => s !== view.you);
      const character = someCharacter();
      return seats && character
        ? { kind: "night-choice", stepId: wake.stepId, choice: { seats, character } }
        : null;
    }
  }
}

/** A line for the town square: the character this bot says it is. */
function claimLine(view: PlayerView, seed: number): string | null {
  const shown = view.me.shown;
  if (!shown) return null;
  const { evil } = knowledgeOf(view);
  let claim: CharacterId = shown.character;
  if (evil) {
    // Bluff: the Demon's bluffs when it has them, else any Townsfolk.
    const bluffs = view.me.inbox.flatMap((d) =>
      d.payload.kind === "evil-team" ? (d.payload.bluffs ?? []) : [],
    );
    const townsfolk = sheetOrderOf(view.edition).filter((c) => CHARACTERS[c].type === "townsfolk");
    const pool = bluffs.length > 0 ? bluffs : townsfolk;
    claim = pool[Math.floor(roll(seed, view.you, "bluff") * pool.length)] ?? claim;
  }
  const name = CHARACTERS[claim].name;
  const lines =
    view.config.language === "de"
      ? [`Ich bin ${name}.`, `Für alle: ich bin ${name}.`, `${name} hier. Noch nichts Nützliches.`]
      : [
          `I'm the ${name}.`,
          `For what it's worth, I'm the ${name}.`,
          `${name} here. Nothing useful yet.`,
        ];
  const night = view.phase.kind === "day" ? view.phase.number : 0;
  return lines[Math.floor(roll(seed, view.you, "line", night) * lines.length)] ?? null;
}

/** The stand-in's hand: evil shields its own and piles onto the good; the dead save their one vote. */
function standInRaise(
  view: PlayerView,
  seed: number,
  vote: NonNullable<PlayerView["day"]["vote"]>,
  evil: boolean,
  fellows: ReadonlySet<RoomSeat>,
  alive: boolean,
): boolean {
  const day = view.phase.kind === "day" ? view.phase.number : 0;
  const lean = evil ? (fellows.has(vote.nominee) ? 0.05 : 0.7) : 0.45;
  const chance = alive || vote.kind === "exile" ? lean : lean * 0.3;
  return vote.nominee !== view.you && roll(seed, view.you, "hand", day, vote.nominee) < chance;
}

/**
 * A raised hand, timed to go up as the clock hand comes round to it, so the
 * town sees the vote happen voter by voter. `null` until the hand is near.
 */
function handPlan(
  seat: RoomSeat,
  view: PlayerView,
  seed: number,
  vote: NonNullable<PlayerView["day"]["vote"]>,
  last: number,
): BotPlan | null {
  const at = vote.order.indexOf(seat);
  if (vote.status !== "running" || at !== vote.locked || vote.nextTickAt === null) return null;
  const day = view.phase.kind === "day" ? view.phase.number : 0;
  const lift = 400 + Math.floor(roll(seed, seat, "lift", day, vote.nominee) * 600);
  return plan(
    seat,
    [{ kind: "hand", up: true }],
    Math.max(last + HAND_MS, vote.nextTickAt - lift),
    at,
  );
}

/**
 * `hurry`: every person in the town has said they're ready, so a bot that
 * means to nominate does it now, before the Storyteller closes the floor.
 */
function playerPlan(
  game: BotcOnline,
  seat: RoomSeat,
  last: number,
  hurry: boolean,
  brain?: BotBrain,
): BotPlan | null {
  const view = playerView(game, seat);
  if (view.stage === "over") return null;
  const seed = game.seed;
  const me = view.town.find((t) => t.seat === seat);

  const unread = view.me.inbox.find((d) => !d.read);
  if (unread) return plan(seat, [{ kind: "dismiss-info", id: unread.id }], last + READ_MS);
  if (view.me.shown && !view.me.shown.acknowledged) {
    return plan(seat, [{ kind: "ack-character" }], last + READ_MS);
  }

  const tier = brain?.tierOf(seat) ?? null;
  if (brain && tier) return aiPlayerPlan(game, view, last, hurry, brain);

  const choice = nightChoice(view, seed);
  if (choice) return plan(seat, [choice], last + THINK_MS);

  if (view.phase.kind !== "day" || !me || me.left) return null;
  const day = view.phase.number;
  const { evil, fellows } = knowledgeOf(view);

  const vote = view.day.vote;
  if (vote && vote.status !== "done") {
    const at = vote.order.indexOf(seat);
    if (at < vote.locked || at === -1 || vote.hands[at]) return null;
    if (!me.alive && !me.ghostVote && vote.kind === "execution") return null;
    if (!standInRaise(view, seed, vote, evil, fellows, me.alive)) return null;
    return handPlan(seat, view, seed, vote, last);
  }

  // Say who you are, once a day, during the discussion.
  const dawn = dawnAt(view);
  const timer = view.day.timer ?? null;
  if (
    dawn !== null &&
    me.alive &&
    view.chatSettings.publicOpen &&
    !view.day.nominationsOpen &&
    roll(seed, seat, "talk", day) < 0.6 &&
    !view.chat.some((m) => m.from === seat && m.at >= dawn)
  ) {
    const text = claimLine(view, seed);
    if (text && timer?.kind === "discussion") {
      const span = Math.max(0, timer.endsAt - timer.startedAt - 8000);
      const at = timer.startedAt + 3000 + Math.floor(roll(seed, seat, "talk-at", day) * span);
      return plan(seat, [{ kind: "chat", text }], Math.max(at, last + READ_MS));
    }
  }

  // Maybe nominate someone while the nominations timer runs and the floor is clear.
  const settled = !vote || vote.result !== undefined;
  if (
    view.day.nominationsOpen &&
    timer?.kind === "nominations" &&
    settled &&
    me.alive &&
    !view.day.nominators.includes(seat) &&
    roll(seed, seat, "nominate", day) < 0.35
  ) {
    const pool = view.town
      .filter(
        (t) =>
          t.seat !== seat &&
          t.alive &&
          !t.left &&
          !t.traveller &&
          !view.day.nominees.includes(t.seat) &&
          !(evil && fellows.has(t.seat)),
      )
      .map((t) => t.seat);
    const [nominee] = pickSome(pool, 1, seed, `nominee:${seat}:${day}`);
    if (nominee !== undefined) {
      // Somewhere in the timer's window, never in its last seconds.
      const span = Math.max(0, timer.endsAt - timer.startedAt - 12_000);
      const offset = roll(seed, seat, "nominate-at", day, view.day.nominees.length) * span;
      const at = hurry
        ? last + NOMINATE_NOW_MS
        : Math.max(last + 2500, timer.startedAt + 6000 + Math.floor(offset));
      if (hurry || at < timer.endsAt - 3000) {
        return plan(seat, [{ kind: "nominate", nominee }], at);
      }
    }
  }
  return null;
}

// ── AI player seats ─────────────────────────────────────────────────────
//
// The same beats as the stand-in — when to look, when the clock hand comes
// round, when the floor is open — but the choices are the agent's, asked of
// its brain. While an answer is out the bot simply waits (the machine wakes
// the planner when it comes back); the deadline hands it the stand-in's.

/** The nominees a seat could still put up today. */
/**
 * An AI player bot that may still nominate today: alive, hasn't nominated,
 * and its answer is still being thought, or says a name not yet called.
 */
function nominationOwed(game: BotcOnline, seat: RoomSeat, brain: BotBrain): boolean {
  if (seat === STORYTELLER_SEAT || !brain.tierOf(seat)) return false;
  const view = playerView(game, seat);
  if (view.stage === "over" || view.phase.kind !== "day") return false;
  const me = view.town.find((t) => t.seat === seat);
  if (!me?.alive || me.left || view.day.nominators.includes(seat)) return false;
  const pool = nomineePool(view, seat);
  if (pool.length === 0) return false;
  const day = view.phase.number;
  const current = view.day.nominees.length;
  for (let round = current; round >= 0; round--) {
    const s = brain.peek(`nominate:${day}:${round}:${seat}`);
    if (s?.answer.kind !== "nominate") continue;
    if (s.answer.nominee === null) return false;
    // A name already called: asked again next round, unless this is that round.
    return pool.includes(s.answer.nominee) || round < current;
  }
  return true;
}

function nomineePool(view: PlayerView, seat: RoomSeat): RoomSeat[] {
  return view.town
    .filter(
      (t) =>
        t.seat !== seat &&
        t.alive &&
        !t.left &&
        !t.traveller &&
        !view.day.nominees.includes(t.seat),
    )
    .map((t) => t.seat);
}

function aiPlayerPlan(
  game: BotcOnline,
  view: PlayerView,
  last: number,
  hurry: boolean,
  brain: BotBrain,
): BotPlan | null {
  const seat = view.you;
  const seed = game.seed;
  const me = view.town.find((t) => t.seat === seat);

  // The night: a woken bot answers its prompt.
  const wake = view.me.wake;
  if (wake && !wake.choice) {
    const ask = nightAsk(view);
    const fallback = nightChoice(view, seed);
    if (!ask || !fallback || fallback.kind !== "night-choice") return null;
    const night = view.phase.kind === "night" ? view.phase.number : 0;
    const stored = brain.ask({
      key: `night:${night}:${wake.stepId}:${seat}`,
      seat,
      deadlineMs: NIGHT_DEADLINE_MS,
      request: (mind, t) => playerRequest(view, mind, t, ask),
      fallback: () => ({
        kind: "night",
        seats: fallback.choice.seats,
        ...(fallback.choice.character ? { character: fallback.choice.character } : {}),
      }),
    });
    if (!stored || stored.answer.kind !== "night") return null;
    const { seats, character } = stored.answer;
    const choice = {
      seats: [...seats],
      ...(character ? { character: character as typeof fallback.choice.character } : {}),
    };
    return plan(
      seat,
      [{ kind: "night-choice", stepId: wake.stepId, choice }],
      Math.max(last + THINK_MS, stored.at + 600),
    );
  }

  if (view.phase.kind !== "day" || !me || me.left) return null;
  const day = view.phase.number;
  const { evil, fellows } = knowledgeOf(view);

  // A vote: decided while the nominee speaks, raised as the clock hand arrives.
  const vote = view.day.vote;
  if (vote && vote.status !== "done") {
    const at = vote.order.indexOf(seat);
    if (at < vote.locked || at === -1 || vote.hands[at]) return null;
    const ghost = !me.alive && vote.kind === "execution";
    if (ghost && !me.ghostVote) return null;
    const fallbackRaise = standInRaise(view, seed, vote, evil, fellows, me.alive);
    const stored = brain.ask({
      key: `vote:${day}:${vote.nominator}:${vote.nominee}:${seat}`,
      seat,
      deadlineMs: VOTE_DEADLINE_MS,
      request: (mind, t) => playerRequest(view, mind, t, voteAsk(view, vote, ghost)),
      fallback: () => ({ kind: "vote", raise: fallbackRaise }),
    });
    const raise = stored?.answer.kind === "vote" ? stored.answer.raise : fallbackRaise;
    return raise ? handPlan(seat, view, seed, vote, last) : null;
  }

  const timer = view.day.timer ?? null;

  // A whisper to this bot: answered privately and off the floor (a couple a day).
  const reply = whisperReplyPlan(game, view, last, brain);
  if (reply) return reply;

  // Nominate: one answer a day, asked again only if its nominee is gone.
  const settled = !vote || vote.result !== undefined;
  if (
    view.day.nominationsOpen &&
    timer?.kind === "nominations" &&
    settled &&
    me.alive &&
    !view.day.nominators.includes(seat)
  ) {
    const pool = nomineePool(view, seat);
    let answer: { nominee: RoomSeat | null; accusation?: string; at: number } | undefined;
    let open = true;
    for (let round = view.day.nominees.length; round >= 0; round--) {
      const s = brain.peek(`nominate:${day}:${round}:${seat}`);
      if (s?.answer.kind !== "nominate") continue;
      if (s.answer.nominee === null) open = false;
      else if (pool.includes(s.answer.nominee)) {
        answer = {
          nominee: s.answer.nominee,
          at: s.at,
          ...(s.answer.accusation ? { accusation: s.answer.accusation } : {}),
        };
      }
      break;
    }
    if (open && !answer && pool.length > 0) {
      const round = view.day.nominees.length;
      const lean = evil ? pool.filter((s) => !fellows.has(s)) : pool;
      const fallbackNominee =
        roll(seed, seat, "nominate", day, round) < 0.35
          ? (pickSome(lean.length > 0 ? lean : pool, 1, seed, `nominee:${seat}:${day}`)[0] ?? null)
          : null;
      const s = brain.ask({
        key: `nominate:${day}:${round}:${seat}`,
        seat,
        deadlineMs: NOMINATE_DEADLINE_MS,
        request: (mind, t) => playerRequest(view, mind, t, nominateAsk(view, pool)),
        fallback: () => ({ kind: "nominate", nominee: fallbackNominee }),
      });
      if (
        s?.answer.kind === "nominate" &&
        s.answer.nominee !== null &&
        pool.includes(s.answer.nominee)
      ) {
        answer = {
          nominee: s.answer.nominee,
          at: s.at,
          ...(s.answer.accusation ? { accusation: s.answer.accusation } : {}),
        };
      }
    }
    if (answer?.nominee != null) {
      const stagger =
        1500 + Math.floor(roll(seed, seat, "nominate-at", day, view.day.nominees.length) * 6000);
      const at = hurry
        ? last + NOMINATE_NOW_MS
        : Math.max(last + 2500, answer.at + stagger, timer.startedAt + 4000);
      if (hurry || at < timer.endsAt - 3000) {
        const actions: BotMove[] = [{ kind: "nominate", nominee: answer.nominee }];
        if (answer.accusation && view.chatSettings.publicOpen) {
          actions.push({ kind: "chat", text: answer.accusation });
        }
        return plan(seat, actions, at);
      }
    }
  }

  return null;
}

/** Answer the newest unanswered whisper to this bot, or deliver the answer already written. */
function whisperReplyPlan(
  game: BotcOnline,
  view: PlayerView,
  last: number,
  brain: BotBrain,
): BotPlan | null {
  if (view.phase.kind !== "day" || !view.config.whispers || !view.chatSettings.whispersOpen) {
    return null;
  }
  const seat = view.you;
  const day = view.phase.number;
  const dawn = dawnAt(view) ?? 0;
  const toMe = view.whispers.filter((w) => w.to === seat && w.from !== seat && w.at >= dawn);
  // How much to whisper is the bot's call (it may answer null); only a runaway guard caps it.
  const sentToday = () => view.whispers.filter((x) => x.from === seat && x.at >= dawn).length;
  for (const w of toMe) {
    const key = `whisper-reply:${day}:${seat}:${w.id}`;
    const stored = brain.peek(key);
    if (stored) {
      const m = stored.answer.kind === "talk" ? stored.answer.messages[0] : undefined;
      if (!m) continue;
      const sent = view.whispers.some(
        (x) => x.from === seat && x.to === w.from && x.at >= w.at && x.text === m.text,
      );
      if (sent || sentToday() >= WHISPERS_PER_DAY_GUARD) continue;
      const action: PlayerAction = { kind: "whisper", to: w.from, text: m.text };
      if (!applyOnline(game, seat, action, last).ok) continue;
      return plan(seat, [action], Math.max(last + READ_MS, stored.at + 600));
    }
    if (sentToday() >= WHISPERS_PER_DAY_GUARD) return null;
    // Only the newest whisper from each sender is worth an answer.
    if (toMe.some((x) => x.from === w.from && x.id > w.id)) continue;
    const from = flat(view.names[w.from] ?? `Player ${w.from}`).slice(0, 40);
    brain.ask({
      key,
      seat,
      deadlineMs: TALK_DEADLINE_MS,
      request: (mind, t) =>
        playerRequest(view, mind, t, {
          kind: "whisper-reply",
          from: w.from,
          said: `${from}: ${quoted(w.text)}`,
        }),
      fallback: () => ({ kind: "talk", messages: [] }),
    });
    return null;
  }
  return null;
}

// ── The floor: the AI bots' square talk, one speaker at a time (ai/floor.ts) ──

/** Who has the floor now, and the line they're writing (or have written). */
export interface FloorState {
  /** The square as it stood when this line was asked for (`floorBasis`). */
  readonly basis: number;
  readonly speaker: RoomSeat;
  /** The decision's key (`floorKey`): any other floor call in flight is stale. */
  readonly key: string;
  /** The answer, once written (a line to say: passes are skipped over). */
  readonly stored?: StoredAnswer;
  /** A person sits in the circle: lines wait until one of them asks to hear the next. */
  readonly watched: boolean;
  /** A person asked to hear the line on this basis. */
  readonly called: boolean;
}

const FLOOR_PARTS: ReadonlySet<string> = new Set(["discussion", "nominations", "defence"]);

/** A floor answer's square line, if it has one (a pass has none). */
function floorLine(stored: StoredAnswer | undefined): string | null {
  if (stored?.answer.kind !== "talk") return null;
  return stored.answer.messages.find((m) => m.to === null)?.text ?? null;
}

/**
 * The floor right now: the judge's pick among the AI player bots and their
 * line. Asking the brain starts the line being written (the machine puts the
 * decision to the agent), so the speaker's line is always on its way.
 */
export function floorState(
  game: BotcOnline,
  bots: readonly RoomSeat[],
  brain: BotBrain,
): FloorState | null {
  const phase = game.companion?.phase;
  if (game.stage !== "play" || phase?.kind !== "day" || !game.chatSettings.publicOpen) return null;
  const seats = bots.filter((s) => s !== STORYTELLER_SEAT && brain.tierOf(s) !== null);
  const first = seats[0];
  if (first === undefined) return null;
  const views = new Map(seats.map((s) => [s, playerView(game, s)] as const));
  const sample = views.get(first);
  if (!sample || !FLOOR_PARTS.has(dayPartOf(sample) ?? "")) return null;

  const day = phase.day;
  const basis = floorBasis(game);
  const people = peopleInCircle(game, bots);
  const watched = people.length > 0;
  const cap =
    watched || brain.tuning.talk === "watched"
      ? FLOOR_LINES_PER_DAY
      : FLOOR_LINES_PER_DAY_UNWATCHED;
  const passed = (seat: RoomSeat) => {
    const stored = brain.peek(floorKey(day, basis, seat));
    return stored !== undefined && floorLine(stored) === null;
  };
  const facts = seats.flatMap((seat) => {
    const view = views.get(seat);
    if (!view || view.town.find((t) => t.seat === seat)?.left) return [];
    return [
      speakerFacts(game, seat, {
        people,
        infoAt: view.me.inbox.filter((d) => d.payload.kind !== "evil-team").at(-1)?.at ?? null,
        passed: passed(seat),
        cap,
      }),
    ];
  });
  const speaker = rankSpeakers(facts, (seat) => roll(game.seed, "floor", day, basis, seat))[0];
  if (speaker === undefined) return null;
  const view = views.get(speaker);
  if (!view) return null;

  const key = floorKey(day, basis, speaker);
  const dawn = dawnOf(game) ?? 0;
  const mine = game.chat.filter((m) => m.from === speaker && m.at >= dawn);
  const lastMine = mine.at(-1)?.id ?? -1;
  const nameOf = (s: number) => flat(game.names[s] ?? `Player ${s}`).slice(0, 40);
  const sinceYouSpoke = game.chat
    .filter((m) => m.at >= dawn && m.id > lastMine)
    .slice(-12)
    .map((m) => `${nameOf(m.from)}: ${quoted(m.text)}`);
  const fallbackLine =
    mine.length === 0 && roll(game.seed, speaker, "talk", day) < 0.6
      ? claimLine(view, game.seed)
      : null;
  const stored = brain.ask({
    key,
    seat: speaker,
    deadlineMs: TALK_DEADLINE_MS,
    request: (mind, t) =>
      playerRequest(view, mind, t, {
        kind: "floor",
        sinceYouSpoke,
        canWhisper:
          game.config.whispers &&
          game.chatSettings.whispersOpen &&
          game.whispers.filter((w) => w.from === speaker && w.at >= dawn).length <
            WHISPERS_PER_DAY_GUARD,
        canShoot: !game.requests.some((r) => r.from === speaker && r.kind === "slayer"),
      }),
    fallback: () => ({
      kind: "talk",
      messages: fallbackLine ? [{ to: null, text: fallbackLine }] : [],
    }),
  });
  return {
    basis,
    speaker,
    key,
    ...(stored ? { stored } : {}),
    watched,
    called: brain.floorCalled() === basis,
  };
}

/** The floor's next line, when it may be spoken: asked for (a person in the circle) or read in time. */
function floorPlan(
  game: BotcOnline,
  bots: readonly RoomSeat[],
  brain: BotBrain,
  last: number,
): BotPlan | null {
  const floor = floorState(game, bots, brain);
  const stored = floor?.stored;
  const line = floorLine(stored);
  if (!floor || !stored || line === null) return null;
  if (floor.watched && !floor.called) return null;
  const seat = floor.speaker;
  const actions: BotMove[] = [{ kind: "chat", text: line }];
  if (stored.answer.kind === "talk") {
    const whisper = stored.answer.messages.find((m) => m.to !== null);
    const dawn = dawnAt(game) ?? 0;
    const sentToday = game.whispers.filter((x) => x.from === seat && x.at >= dawn).length;
    if (whisper && whisper.to !== null && sentToday < WHISPERS_PER_DAY_GUARD) {
      const w: PlayerAction = { kind: "whisper", to: whisper.to, text: whisper.text };
      if (applyOnline(game, seat, w, last).ok) actions.push(w);
    }
    const shoot = stored.answer.shoot;
    if (shoot !== undefined && !game.requests.some((r) => r.from === seat && r.kind === "slayer")) {
      actions.push({ kind: "request", request: "slayer", targets: [shoot] });
    }
  }
  const prev = game.chat.at(-1);
  const at = floor.watched
    ? Math.max(last + READ_MS, stored.at + 300)
    : Math.max(last + READ_MS, stored.at, prev ? prev.at + readingMs(prev.text) : 0);
  return plan(seat, actions, at);
}

// ── The bot Storyteller ─────────────────────────────────────────────────

/** The AI players' public covers (room seat → character), for the Storyteller's lies. */
function coversOf(brain: BotBrain | undefined): Record<string, CharacterId> {
  const out: Record<string, CharacterId> = {};
  for (const [seat, name] of Object.entries(brain?.claims() ?? {})) {
    const id = characterNamed(name);
    if (id) out[seat] = id;
  }
  return out;
}

function stepSeed(seed: number, night: number, id: string): () => number {
  let n = 0;
  return () => roll(seed, "info", night, id, n++);
}

/** Every option kills the Demon and hands the Imp to someone: the heir is the Storyteller's call. */
function isHeirChoice(options: readonly Resolution[]): boolean {
  return options.length > 1 && options.every((o) => o.grave);
}

/**
 * Which of a step's resolutions the bot Storyteller takes. Usually the first
 * (the ability works). Where the rules leave the pick to the Storyteller —
 * whom the Sailor's drink falls on, which Innkeeper guest is drunk, the
 * Imp's heir — it's a seeded roll: always sparing the Sailor made a last good
 * Sailor unkillable, and a Bad Moon Rising game never ended.
 */
function pickResolution(
  options: readonly Resolution[],
  step: NightStep,
  seed: number,
  night: number,
): Resolution | undefined {
  const discretion =
    step.kind === "wake" &&
    (step.character === "sailor" || step.character === "innkeeper" || isHeirChoice(options));
  if (!discretion || options.length < 2) return options[0];
  return options[Math.floor(roll(seed, "resolve", night, nightStepId(step)) * options.length)];
}

/** The night, one step a beat: wake, wait for an answer, apply it, tell them, move on. */
function nightBeat(game: BotcOnline, state: CompanionState, brain?: BotBrain): BotMove[] | null {
  const step = currentNightStep(state);
  if (!step) return null;
  if (step.kind === "dawn") return [{ kind: "dawn" }];
  const next: BotMove = {
    kind: "grimoire",
    action: { type: "moveNightCursor", delta: 1 },
    label: "Move the night on",
  };
  const id = nightStepId(step);
  const wakers = wakersOf(state, step).flatMap((c) => {
    const rs = roomSeatOf(game, c);
    return rs === undefined ? [] : [rs];
  });
  // Nobody to wake (a Storyteller-only step): leave it be.
  if (wakers.length === 0) return [next];
  if (game.wake?.stepId !== id) return [{ kind: "wake", stepId: id }];

  const asks = step.kind === "wake" && wakePrompt(state, step).kind !== "info";
  const answer = Object.values(game.wake.choices)[0];
  if (asks && !answer) return null; // their move
  const choice: WakeChoice | undefined = answer
    ? {
        seats: answer.seats.flatMap((rs) => {
          const c = chairOf(game, rs);
          return c === undefined ? [] : [c];
        }),
        ...(answer.character ? { character: answer.character } : {}),
      }
    : undefined;

  const night = state.phase.kind === "night" ? state.phase.night : 0;
  let lieDraws = 0;
  const actions: BotMove[] = [];
  const ai = brain?.tierOf(STORYTELLER_SEAT) ? brain : undefined;
  const options = resolutionsFor(state, step, choice);
  let resolution = pickResolution(options, step, game.seed, night);
  if (ai && step.kind === "wake" && isHeirChoice(options)) {
    const stored = ai.ask({
      key: `st-heir:${night}:${id}`,
      seat: STORYTELLER_SEAT,
      deadlineMs: ST_DEADLINE_MS,
      request: (mind, tier) => ({
        role: "storyteller",
        tier,
        brief: storytellerBrief(game, state, mind.notes, ai.claims()),
        ask: { kind: "st-heir", options: options.map((o) => o.label) },
      }),
      fallback: () => ({
        kind: "st-heir",
        option: Math.max(0, resolution ? options.indexOf(resolution) : 0),
      }),
    });
    if (!stored) return null;
    if (stored.answer.kind === "st-heir") resolution = options[stored.answer.option] ?? resolution;
  }
  if (resolution)
    actions.push({ kind: "grimoire", action: resolution.action, label: resolution.label });
  const told = suggestedInfo(state, step, {
    ...(choice ? { choice } : {}),
    seatId: (c) => roomSeatOf(game, c) ?? c,
    rng: stepSeed(game.seed, night, id),
  });
  if (told) {
    const believed = step.kind === "wake" ? state.players[step.seat]?.believedCharacter : undefined;
    const lie =
      told.voided && step.kind === "wake"
        ? (() => {
            const ctx = {
              state,
              character: step.character,
              truth: told.payload,
              seats: state.players.flatMap((p) =>
                !p.left && p.roomSeat !== undefined ? [p.roomSeat] : [],
              ),
              wakers,
              ...(believed ? { believed } : {}),
            };
            const options = lieOptions(ctx);
            return options ? { ...ctx, options } : null;
          })()
        : null;
    // A drunk or poisoned player hears a lie that could be true, picked to help
    // evil (`chooseLie`); the `lies: "model"` arm asks the model instead.
    let payload = lie
      ? chooseLie({
          ...lie,
          ...(answer ? { picked: answer.seats } : {}),
          covers: coversOf(brain),
          rng: () => roll(game.seed, "lie", night, id, lieDraws++),
        })
      : told.payload;
    if (ai && lie && step.kind === "wake" && ai.tuning.lies === "model") {
      const truth = told.payload;
      const options = lie.options;
      const who = wakers.map((s) => nameOf(game, s)).join(", ");
      const why = step.isDrunk
        ? "is secretly the Drunk"
        : step.poisoned
          ? "is poisoned"
          : "is drunk";
      const fallback = payload;
      const stored = ai.ask({
        key: `st-info:${night}:${id}`,
        seat: STORYTELLER_SEAT,
        deadlineMs: ST_DEADLINE_MS,
        request: (mind, tier) => ({
          role: "storyteller",
          tier,
          brief: storytellerBrief(game, state, mind.notes, ai.claims()),
          ask: {
            kind: "st-info",
            player: who,
            character: CHARACTERS[step.character].name,
            truth: describePayload(truth, game.names),
            truthPayload: truth,
            why: `${who} ${why}: their information may be false.`,
            options,
          },
        }),
        fallback: () => ({ kind: "st-info", payload: fallback }),
      });
      if (!stored) return null;
      if (stored.answer.kind === "st-info") payload = stored.answer.payload;
    }
    actions.push({ kind: "send-info", to: wakers, payload, record: true });
  }
  actions.push({ kind: "sleep" }, next);
  return actions;
}

/** The Storyteller's ruling on a claim: only a real, sober Slayer's shot does anything. */
function ruleOn(game: BotcOnline, state: CompanionState): BotMove[] | null {
  const req = game.requests.find((r) => r.status === "open");
  if (!req) return null;
  const shooter = chairOf(game, req.from);
  const target = req.targets[0] !== undefined ? chairOf(game, req.targets[0]) : undefined;
  if (req.kind === "slayer" && shooter !== undefined && target !== undefined) {
    const dies = slayerShot(state, shooter, target).kind === "dies";
    return [
      { kind: "grimoire", action: { type: "recordSlayerShot", shooter, target, dies } },
      {
        kind: "resolve-request",
        id: req.id,
        status: "resolved",
        note: dies ? `${nameOf(game, req.targets[0] ?? 0)} dies.` : "Nothing happens.",
      },
    ];
  }
  return [{ kind: "resolve-request", id: req.id, status: "dismissed", note: "Nothing happens." }];
}

/** The game's end when the Grimoire says it's decided (the Scarlet Woman steps up instead). */
function judge(state: CompanionState): BotMove[] | null {
  const [prompt] = winPrompts(state);
  if (!prompt) return null;
  switch (prompt.kind) {
    case "good-wins":
      return [{ kind: "end-game", winner: "good", reason: prompt.reason }];
    case "evil-wins":
      return [{ kind: "end-game", winner: "evil", reason: prompt.reason }];
    case "scarlet-woman": {
      const demon = state.players.find((p) => !p.alive && CHARACTERS[p.character].type === "demon");
      return [
        {
          kind: "grimoire",
          action: {
            type: "changeCharacter",
            seat: prompt.seat,
            character: demon?.character ?? "imp",
          },
          label: "The Scarlet Woman becomes the Demon",
        },
      ];
    }
    // A stand-in can't run the Mastermind's extra day: the Demon is dead, good wins.
    case "mastermind":
      return [{ kind: "end-game", winner: "good", reason: "the Demon is dead" }];
  }
}

/** When the current night fell (its "Night N falls." line), or `null`. */
function nightfallAt(game: BotcOnline): number | null {
  for (let i = game.timeline.length - 1; i >= 0; i--) {
    const t = game.timeline[i];
    if (t?.kind === "phase" && t.text.startsWith("Night ")) return t.at;
  }
  return null;
}

/** The people playing in the town (room seats, not bots, still at the table). */
function peopleIn(game: BotcOnline, bots: readonly RoomSeat[]): RoomSeat[] {
  return (game.companion?.players ?? []).flatMap((p) =>
    p.roomSeat === undefined || p.left || bots.includes(p.roomSeat) ? [] : [p.roomSeat],
  );
}

/** Every person playing in the town has said they're ready (never true with nobody to ask). */
function everyoneReady(game: BotcOnline, bots: readonly RoomSeat[]): boolean {
  const people = peopleIn(game, bots);
  const ready = game.day.ready ?? [];
  return people.length > 0 && people.every((s) => ready.includes(s));
}

/**
 * The table runs without countdowns (`timers` off, Singleplayer) and has a
 * person to wait for. A town of bots alone still keeps time.
 */
function untimedTable(game: BotcOnline, bots: readonly RoomSeat[]): boolean {
  return !game.config.timers && peopleIn(game, bots).length > 0;
}

const startTimer = (timer: DayTimerKind, seconds: number, untimed = false): BotMove => ({
  kind: "timer",
  timer,
  seconds,
  ...(untimed ? { untimed: true } : {}),
});

/** The day, on timers: discussion → nominations (each with its defence and vote) → dusk. */
function dayPlan(
  game: BotcOnline,
  state: CompanionState,
  last: number,
  bots: readonly RoomSeat[],
  beat: (actions: BotMove[] | null, at?: number) => BotPlan | null,
  brain?: BotBrain,
): BotPlan | null {
  const ruling = ruleOn(game, state);
  if (ruling) return beat(ruling);
  const end = judge(state);
  if (end) return beat(end);

  const day = game.day;
  const timer = day.timer ?? null;
  const ready = everyoneReady(game, bots);
  // Untimed: a timer only paces the bots; the day moves on when the people
  // say they're ready, never because time ran out.
  const untimed = untimedTable(game, bots);
  // The `talk:watched` bench arm: a watched town's longer day (people read, think
  // and press Ready), so its 6 lines a bot a day have room to be said.
  const stretch = brain?.tuning.talk === "watched" ? 3 : 1;
  const time = (kind: DayTimerKind, seconds: number) =>
    startTimer(kind, kind === "defence" ? seconds : seconds * stretch, untimed);
  /** When a timer's part of the day is over: it ran out, or everyone is ready (`null`: not yet). */
  const after = (t: { endsAt: number }, early = ST_MS) =>
    ready ? last + early : untimed ? null : Math.max(last + ST_MS, t.endsAt);
  const beatAfter = (actions: BotMove[], t: { endsAt: number }, early?: number) => {
    const at = after(t, early);
    return at === null ? null : beat(actions, at);
  };

  const vote = day.vote;
  if (vote?.status === "open") {
    if (timer?.kind !== "defence") return beat([time("defence", DEFENCE_S)], last + 600);
    const waitFor = untimed ? peopleIn(game, bots) : [];
    return beatAfter([{ kind: "start-vote", ...(waitFor.length ? { waitFor } : {}) }], timer);
  }
  if (vote?.status === "paused") return beat([{ kind: "resume-vote" }]);
  if (vote?.status === "running") return null;
  if (vote?.status === "done" && !vote.result) {
    return beat([{ kind: "confirm-vote" }, time("nominations", MORE_NOMINATIONS_S)]);
  }

  // Dusk is a beat to read the day's end, not a wait: untimed, it passes on its own (no countdown shown).
  if (timer?.kind === "dusk") {
    return beat([{ kind: "end-day" }], ready ? last + ST_MS : Math.max(last + ST_MS, timer.endsAt));
  }
  if (!day.nominationsOpen) {
    if (timer?.kind === "discussion") {
      return beatAfter(
        [{ kind: "nominations", open: true }, time("nominations", NOMINATIONS_S)],
        timer,
      );
    }
    return beat([time("discussion", DISCUSSION_S)], last + MORNING_MS);
  }
  if (timer?.kind !== "nominations") return beat([time("nominations", NOMINATIONS_S)]);
  // Nominations are over: close them, execute whoever is on the block, then dusk.
  const executeFirst = state.day.aboutToDie && state.day.executed === undefined;
  // Ready early, but a bot is still deciding whom to nominate (its answer takes
  // seconds): wait for it, never past the decision's own deadline.
  if (ready && brain && bots.some((seat) => nominationOwed(game, seat, brain))) {
    const cap = timer.startedAt + NOMINATE_DEADLINE_MS + NOMINATE_GRACE_MS;
    return beat(
      [
        { kind: "nominations", open: false },
        ...(executeFirst
          ? [{ kind: "execute" } as const]
          : [{ kind: "announce", text: "Nobody is executed today." } as const]),
        time("dusk", DUSK_S),
      ],
      Math.max(last + LAST_CALL_MS, cap),
    );
  }
  return beatAfter(
    [
      { kind: "nominations", open: false },
      ...(executeFirst
        ? [{ kind: "execute" } as const]
        : [{ kind: "announce", text: "Nobody is executed today." } as const]),
      time("dusk", DUSK_S),
    ],
    // Ready to end the day: a last call, so the bots still nominate first.
    timer,
    LAST_CALL_MS,
  );
}

function storytellerPlan(
  game: BotcOnline,
  last: number,
  bots: readonly RoomSeat[],
  brain?: BotBrain,
): BotPlan | null {
  const st = STORYTELLER_SEAT;
  const beat = (actions: BotMove[] | null, at = last + ST_MS) =>
    actions ? plan(st, actions, at, -1) : null;
  switch (game.stage) {
    case "over":
      return null;
    case "setup":
      return game.setup?.bag ? beat([{ kind: "deal" }]) : null;
    case "reveal": {
      if (!game.shown.some(Boolean)) return beat([{ kind: "reveal-characters" }]);
      const seen = (game.companion?.players ?? []).every(
        (p) => p.roomSeat === undefined || game.shown[p.roomSeat]?.acknowledged,
      );
      return seen ? beat([{ kind: "begin-night" }]) : null;
    }
    case "play":
      break;
  }
  const state = game.companion;
  if (!state) return null;
  if (state.phase.kind === "night") {
    const actions = nightBeat(game, state, brain);
    if (!actions) return null;
    const fell = nightfallAt(game) ?? last;
    const hold = actions[0]?.kind === "dawn" ? last + DAWN_MS : fell + NIGHTFALL_MS;
    return beat(actions, Math.max(last + ST_MS, hold));
  }
  if (state.phase.kind !== "day") return null;
  return dayPlan(game, state, last, bots, beat, brain);
}

// ── The seam ────────────────────────────────────────────────────────────

/**
 * The next thing a bot does, and when — the earliest of every bot's plan.
 * `skip` holds seats whose plan was just refused, until the game moves on.
 */
export function nextBotPlan(
  game: BotcOnline,
  bots: readonly RoomSeat[],
  skip: ReadonlySet<RoomSeat> = new Set(),
  brain?: BotBrain,
): BotPlan | null {
  if (game.stage === "over" || bots.length === 0) return null;
  const last = lastActionAt(game);
  const hurry = game.stage === "play" && everyoneReady(game, bots);
  let best: BotPlan | null = null;
  for (const seat of bots) {
    if (skip.has(seat)) continue;
    const p =
      seat === STORYTELLER_SEAT
        ? storytellerPlan(game, last, bots, brain)
        : playerPlan(game, seat, last, hurry, brain);
    if (!p) continue;
    if (!best || p.at < best.at || (p.at === best.at && (p.priority ?? 0) < (best.priority ?? 0))) {
      best = p;
    }
  }
  // The AI bots' square talk: one speaker at a time (floorState).
  const floor = brain ? floorPlan(game, bots, brain, last) : null;
  if (floor && !skip.has(floor.seat) && (!best || floor.at < best.at)) best = floor;
  return best;
}

function isStorytellerMove(move: BotMove): move is StorytellerMove {
  return STORYTELLER_KINDS.has(move.kind);
}

/** Stamp a Storyteller move with the revision it is made against. */
function toAction(game: BotcOnline, move: BotMove): OnlineAction | null {
  if (!isStorytellerMove(move)) return move;
  const parsed = StorytellerActionSchema.safeParse({ ...move, rev: game.rev });
  return parsed.success ? parsed.data : null;
}

/**
 * Play `plan`'s actions in order through `applyOnline`. Returns the game after
 * them, and whether the first was refused (the caller then skips that bot
 * until something else happens).
 */
export function runBotPlan(
  game: BotcOnline,
  botPlan: BotPlan,
  now: number,
): { game: BotcOnline; refused: string | null } {
  let next = game;
  for (const move of botPlan.actions) {
    const action = toAction(next, move);
    const result = action
      ? applyOnline(next, botPlan.seat, action, now)
      : { ok: false as const, reason: "malformed bot action" };
    if (!result.ok) {
      return { game: next, refused: next === game ? result.reason : null };
    }
    next = result.game;
  }
  return { game: next, refused: null };
}
