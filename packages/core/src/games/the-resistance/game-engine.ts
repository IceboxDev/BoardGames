/**
 * The Resistance engine: base game, Targeting, Blind Spies, The Plot Thickens
 * and every module (RULES.md; open points in `rulings.ts`).
 *
 * The game is a QUEUE: decision steps the table waits for, and tasks that run
 * on their own. `advance` runs tasks until a step needs someone. Each action
 * is checked against `getLegalActions` and applied to a clone; the machine
 * wraps it in `safeApply`. Pure: randomness comes from the state's seed.
 */

import { rngFrom, rngStateFromSeed, shuffle } from "../../lib/rng";
import type { CharacterId } from "./characters";
import { sideOf } from "./characters";
import type { PlotCardId } from "./plot-cards";
import { PLOT_CARDS, plotDeckFor, plotDrawCount } from "./plot-cards";
import type {
  ChiefCard,
  MissionCard,
  ProposalRecord,
  Role,
  RoundEvent,
  RoundRecord,
  Variants,
  WinReason,
} from "./record";
import { VariantsSchema } from "./record";
import { revealSightings } from "./reveal";
import {
  combinations,
  failsNeeded,
  finalSuccess,
  isApproved,
  MAX_REJECTIONS,
  MISSIONS,
  passed,
  tablePosition,
  teamSizeFor,
  WINS_NEEDED,
} from "./rules";
import { lineUp, setupProblems } from "./setup";
import type {
  AIStrategyId,
  GameState,
  Phase,
  QueueItem,
  ResistanceAction,
  Step,
  Task,
  WindowCard,
} from "./types";

export interface ResistanceSetup {
  playerCount: number;
  strategies: (AIStrategyId | null)[];
  variants: Variants | Parameters<typeof VariantsSchema.parse>[0];
  seed: number;
  /** Everyone's name at the table, by seat. */
  names?: string[];
}

const task = (t: Task): QueueItem => ({ kind: "task", task: t });
const plotWindow = (card: WindowCard, at: number): QueueItem => ({
  kind: "plot-window",
  card,
  order: null,
  at,
});

export function createInitialState({
  playerCount,
  strategies,
  variants: rawVariants,
  seed,
  names,
}: ResistanceSetup): GameState {
  const variants = VariantsSchema.parse(rawVariants);
  const problems = setupProblems(playerCount, variants);
  if (problems.length > 0) throw new Error(`Unplayable table: ${problems.join("; ")}`);
  const carrier = { rngState: rngStateFromSeed(seed) };
  const rng = rngFrom(carrier);
  const characters: CharacterId[] = shuffle(lineUp(playerCount, variants), rng);
  const roles: Role[] = characters.map(sideOf);
  const firstLeader = Math.floor(rng() * playerCount);
  const plotDeck = variants.plotCards ? shuffle(plotDeckFor(playerCount), rng) : [];
  const loyaltyDeck = variants.modules.defector
    ? shuffle([false, false, false, true, true], rng)
    : [];
  const state: GameState = {
    rngState: carrier.rngState,
    record: {
      playerCount,
      variants,
      firstLeader,
      rounds: [{ proposals: [], result: null, events: [] }],
      roles,
      characters,
      winner: null,
      winReason: null,
      talk: [],
      ...(names ? { names: names.map((n) => n.slice(0, 40)) } : {}),
    },
    allegiance: [...roles],
    characters: [...characters],
    sightings: revealSightings(characters, variants),
    queue: [task("begin-round")],
    phase: "proposing",
    pendingVotes: Array(playerCount).fill(null),
    pendingCards: Array(playerCount).fill(null),
    ready: Array(playerCount).fill(false),
    plotDeck,
    plotHands: Array.from({ length: playerCount }, () => []),
    plotDrawn: [],
    strongLeaderBlocked: false,
    loyaltyDeck,
    inquisitor: variants.modules.inquisitor
      ? { holder: (firstLeader + playerCount - 1) % playerCount, past: [] }
      : null,
    revealedHunters: [],
    accused: { resistance: [], spy: [] },
    earlyAccuseUsed: false,
    blameUsed: false,
    mission: { spotlight: null, switched: null, lookedAt: [], setAside: null },
    strategies,
  };
  carrier.rngState = state.rngState;
  advance(state);
  return state;
}

// ---------------------------------------------------------------------------
// Small reads
// ---------------------------------------------------------------------------

function round(state: GameState): RoundRecord {
  const r = state.record.rounds.at(-1);
  if (!r) throw new Error("No round in progress");
  return r;
}

function lastProposal(state: GameState): ProposalRecord {
  const p = round(state).proposals.at(-1);
  if (!p) throw new Error("No proposal on the table");
  return p;
}

/** 1-based round number = missions resolved + 1. */
function roundNumber(state: GameState): number {
  return state.record.rounds.filter((r) => r.result).length + (round(state).result ? 0 : 1);
}

/** Lines said at the table so far: where a record entry sits among the talk. */
function talked(state: GameState): number {
  return state.record.talk?.length ?? 0;
}

type EventInput = RoundEvent extends infer E
  ? E extends RoundEvent
    ? Omit<E, "at">
    : never
  : never;

function event(state: GameState, e: EventInput): void {
  const r = round(state);
  r.events ??= [];
  r.events.push({ ...e, at: r.proposals.length, talk: talked(state) } as RoundEvent);
}

/**
 * The leader acting now: while an approved team's mission is being run, the
 * leader who proposed it (the record already passes the lead on); otherwise
 * the next proposal's leader.
 */
export function leaderNow(state: GameState): number {
  const r = state.record.rounds.at(-1);
  const p = r?.proposals.at(-1);
  if (r && p && !r.result && p.votes !== null && passed(p, state.record.playerCount)) {
    return p.leader;
  }
  return tablePosition(state.record).leader;
}

function seatOf(state: GameState, character: CharacterId): number {
  return state.characters.indexOf(character);
}

/** Seats from the leader clockwise. */
function fromLeader(state: GameState): number[] {
  const n = state.record.playerCount;
  const leader = leaderNow(state);
  return Array.from({ length: n }, (_, i) => (leader + i) % n);
}

function head(state: GameState): Step {
  const item = state.queue[0];
  if (!item || item.kind === "task") return { kind: "game-over" };
  return item;
}

export function currentStep(state: GameState): Step {
  return head(state);
}

// ---------------------------------------------------------------------------
// Mission cards
// ---------------------------------------------------------------------------

/** The hand every team member holds this mission. */
export function missionHand(state: GameState): MissionCard[] {
  const m = state.record.variants.modules;
  const hand: MissionCard[] = ["success", "fail"];
  if (m.rogue) hand.push("rogue-success");
  if (m.reverser) hand.push("reverse");
  if (m.hunter && state.record.playerCount >= 7) hand.push("chief-fail");
  return hand;
}

/** What `seat` may play, by current loyalty and character. */
export function playableCards(state: GameState, seat: number): MissionCard[] {
  const character = state.characters[seat];
  const loyalty = state.allegiance[seat];
  const watched = lastProposal(state).watch === seat;
  const bigHunter = Boolean(state.record.variants.modules.hunter) && state.record.playerCount >= 7;
  if (loyalty === "resistance") {
    const cards: MissionCard[] = ["success"];
    if (character === "rogue-resistance" && !watched) cards.push("rogue-success");
    if (character === "reverser-resistance") cards.push("reverse");
    return cards;
  }
  if (character === "reverser-spy") return ["success", "reverse"];
  if (character === "chief-spy" && bigHunter) return ["success", "chief-fail"];
  return ["success", "fail"];
}

// ---------------------------------------------------------------------------
// Legal actions
// ---------------------------------------------------------------------------

function inRange(state: GameState, seat: number): boolean {
  return seat >= 0 && seat < state.record.playerCount;
}

function others(state: GameState, seat: number): number[] {
  return Array.from({ length: state.record.playerCount }, (_, i) => i).filter((i) => i !== seat);
}

function neighbours(state: GameState, seat: number): number[] {
  const n = state.record.playerCount;
  return [...new Set([(seat + n - 1) % n, (seat + 1) % n])];
}

/** Seats that may act on the current step (several for simultaneous steps). */
export function actorsOf(state: GameState): number[] {
  const step = head(state);
  const n = state.record.playerCount;
  const all = Array.from({ length: n }, (_, i) => i);
  switch (step.kind) {
    case "propose":
    case "plot-give":
    case "trapper":
      return [leaderNow(state)];
    case "assign":
      return [leaderNow(state)];
    case "plot-resolve":
      return [step.seat];
    case "plot-window": {
      const seat = step.order?.[step.at];
      return seat === undefined ? [] : [seat];
    }
    case "discuss":
      return all.filter((s) => !state.ready[s]);
    case "vote": {
      const early = earlyVoters(state);
      const voters = step.early ? early : all.filter((s) => !early.includes(s));
      return voters.filter((s) => state.pendingVotes[s] === null);
    }
    case "play":
      return lastProposal(state).team.filter((s) => state.pendingCards[s] === null);
    case "sergeant": {
      const sgt = lastProposal(state).sergeant;
      return sgt === undefined ? [] : [sgt];
    }
    case "early-accuse":
    case "accuse": {
      const side = step.kind === "accuse" ? step.side : "spy";
      const hunter = seatOf(state, side === "resistance" ? "hunter-resistance" : "hunter-spy");
      return hunter < 0 ? [] : [hunter];
    }
    case "assassinate": {
      const a = seatOf(state, "assassin");
      return a < 0 ? [] : [a];
    }
    case "investigate":
      return [step.investigator];
    case "show":
      return [step.target];
    case "inquire":
      return state.inquisitor ? [state.inquisitor.holder] : [];
    case "game-over":
      return [];
  }
}

function earlyVoters(state: GameState): number[] {
  return state.plotHands.flatMap((hand, s) => (hand.includes("opinion-maker") ? [s] : []));
}

/** Everything `seat` may do now, `say` excepted (free text is validated apart). */
export function getLegalActions(state: GameState, seat: number): ResistanceAction[] {
  if (!inRange(state, seat) || state.phase === "game-over") return [];
  const step = head(state);
  const extra = blameActions(state, seat, step);
  if (!actorsOf(state).includes(seat)) return extra;
  const { record } = state;
  const n = record.playerCount;

  switch (step.kind) {
    case "propose": {
      const pos = tablePosition(record);
      return pos.openMissions.flatMap((mission) =>
        combinations(n, teamSizeFor(n, mission, record.variants)).map(
          (team): ResistanceAction => ({ type: "propose", mission, team }),
        ),
      );
    }
    case "assign":
      return assignTargets(state, step.token).map((s) => ({
        type: "assign",
        token: step.token,
        seat: s,
      }));
    case "plot-give": {
      const cards = [...new Set(state.plotDrawn)];
      return cards.flatMap((card) =>
        others(state, seat).map((to): ResistanceAction => ({ type: "give-plot", card, to })),
      );
    }
    case "plot-resolve":
      return resolveTargets(state, step.card, seat).map((t) =>
        step.card === "take-responsibility"
          ? { type: "use-plot", card: step.card, target: t.from, take: t.card }
          : { type: "use-plot", card: step.card, target: t.from },
      );
    case "plot-window": {
      const plays = windowTargets(state, step.card, seat).map(
        (target): ResistanceAction =>
          target === null
            ? { type: "use-plot", card: step.card }
            : { type: "use-plot", card: step.card, target },
      );
      return [...plays, { type: "pass-plot" }];
    }
    case "discuss":
      return [{ type: "ready" }, ...extra];
    case "vote":
      return [
        { type: "vote", approve: true },
        { type: "vote", approve: false },
      ];
    case "play":
      return playableCards(state, seat).map((card) => ({ type: "play", card }));
    case "sergeant": {
      const team = lastProposal(state).team;
      const targets = team.filter((s) => s !== seat && s !== state.mission.spotlight);
      return [
        ...targets.map((target): ResistanceAction => ({ type: "switch", target })),
        { type: "switch", target: null },
      ];
    }
    case "trapper":
      return lastProposal(state).team.map((target) => ({ type: "set-aside", target }));
    case "early-accuse":
      return [
        ...accuseTargets(state, "spy", seat).map(
          (target): ResistanceAction => ({ type: "accuse", target }),
        ),
        { type: "accuse", target: null },
      ];
    case "accuse": {
      const targets = accuseTargets(state, step.side, seat);
      return targets.map((target) => ({ type: "accuse", target }));
    }
    case "assassinate":
      return others(state, seat).map((target) => ({ type: "assassinate", target }));
    case "investigate":
      return others(state, seat).map((target) => ({ type: "investigate", target }));
    case "show": {
      const big = n >= 7;
      const cards: ChiefCard[] = [big ? "resistance-chief" : "chief", "not-a-chief"];
      return cards.map((card) => ({ type: "show", card }));
    }
    case "inquire": {
      const past = state.inquisitor?.past ?? [];
      return others(state, seat)
        .filter((s) => !past.includes(s))
        .map((target) => ({ type: "inquire", target }));
    }
    case "game-over":
      return [];
  }
}

function blameActions(state: GameState, seat: number, step: Step): ResistanceAction[] {
  if (!state.record.variants.modules.hunter?.blame || state.blameUsed) return [];
  if (step.kind !== "discuss" || step.topic !== "team") return [];
  if (state.characters[seat] !== "deep-agent") return [];
  return others(state, seat).map((target) => ({ type: "blame", target }));
}

function assignTargets(state: GameState, token: "sergeant" | "investigator" | "watch"): number[] {
  const p = lastProposal(state);
  const leader = leaderNow(state);
  if (token === "investigator") {
    return others(state, leader).filter((s) => !p.team.includes(s));
  }
  if (token === "sergeant") return p.team.filter((s) => s !== leader);
  return [...p.team];
}

function resolveTargets(
  state: GameState,
  card: PlotCardId,
  seat: number,
): { from: number; card?: PlotCardId }[] {
  switch (card) {
    case "overheard-conversation":
      return neighbours(state, seat).map((from) => ({ from }));
    case "establish-confidence":
    case "open-up":
      return others(state, seat).map((from) => ({ from }));
    case "take-responsibility":
      return others(state, seat).flatMap((from) =>
        [...new Set(state.plotHands[from] ?? [])].map((c) => ({ from, card: c })),
      );
    default:
      return [];
  }
}

/** A window card's targets; `[null]` = it names nobody. */
function windowTargets(state: GameState, card: WindowCard, seat: number): (number | null)[] {
  if (card === "strong-leader" || card === "no-confidence") return [null];
  const team = lastProposal(state).team;
  if (card === "in-the-spotlight") return [...team];
  // Keeping a Close Eye: another member's played card nobody looked at yet.
  return team.filter((s) => s !== seat && !state.mission.lookedAt.includes(s));
}

function accuseTargets(state: GameState, side: Role, hunter: number): number[] {
  const done = state.accused[side];
  return others(state, hunter).filter((s) => !done.includes(s));
}

function windowEligible(state: GameState, card: WindowCard): number[] {
  const holders = fromLeader(state).filter((s) => state.plotHands[s]?.includes(card));
  switch (card) {
    case "strong-leader": {
      if (state.strongLeaderBlocked) return [];
      const leader = leaderNow(state);
      return holders.filter((s) => s !== leader);
    }
    case "keeping-a-close-eye":
      return holders.filter((s) => windowTargets(state, card, s).length > 0);
    default:
      return holders;
  }
}

/** The leader acts during proposing; -1 while several seats may act or after the game. */
export function getActivePlayer(state: GameState): number {
  const actors = actorsOf(state);
  const step = head(state);
  const simultaneous = step.kind === "discuss" || step.kind === "vote" || step.kind === "play";
  if (simultaneous || actors.length !== 1) return -1;
  return actors[0] ?? -1;
}

/** Seats still owing something on a simultaneous step. */
export function pendingSeats(state: GameState): number[] {
  return actorsOf(state);
}

// ---------------------------------------------------------------------------
// Apply
// ---------------------------------------------------------------------------

export function sameAction(a: ResistanceAction, b: ResistanceAction): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

function canonical(a: ResistanceAction): unknown {
  const entries = Object.entries(a)
    .filter(([, v]) => v !== undefined)
    .sort(([x], [y]) => x.localeCompare(y));
  return Object.fromEntries(entries);
}

/** Table talk: anyone seated, any time before the end. */
export function canSay(state: GameState, seat: number): boolean {
  return inRange(state, seat) && state.phase !== "game-over";
}

export const MAX_LINE = 300;

/**
 * Apply one seat's action. Throws on anything illegal — the machine wraps this
 * in `safeApply`, and the validator only ever passes engine-listed actions
 * (or a `say` it has trimmed).
 */
export function applyAction(state: GameState, seat: number, action: ResistanceAction): GameState {
  const next = structuredClone(state);
  if (action.type === "say") {
    if (!canSay(state, seat)) throw new Error("Can't talk now");
    const text = action.text.trim().slice(0, MAX_LINE);
    if (!text) throw new Error("Nothing said");
    const r = round(next);
    next.record.talk ??= [];
    next.record.talk.push({
      seat,
      text,
      round: next.record.rounds.length - 1,
      at: r.proposals.length,
    });
    return next;
  }
  const legal = getLegalActions(state, seat);
  if (!legal.some((a) => sameAction(a, action))) {
    throw new Error(`Illegal Resistance action for seat ${seat}: ${JSON.stringify(action)}`);
  }
  applyLegal(next, seat, action);
  advance(next);
  return next;
}

function applyLegal(state: GameState, seat: number, action: ResistanceAction): void {
  const step = head(state);
  const n = state.record.playerCount;
  switch (action.type) {
    case "propose": {
      round(state).proposals.push({
        leader: seat,
        mission: action.mission,
        team: [...action.team].sort((a, b) => a - b),
        votes: null,
        talk: talked(state),
      });
      state.queue.shift();
      return;
    }
    case "assign": {
      const p = lastProposal(state);
      p[action.token] = action.seat;
      state.queue.shift();
      return;
    }
    case "give-plot": {
      const i = state.plotDrawn.indexOf(action.card);
      state.plotDrawn.splice(i, 1);
      event(state, { type: "plot-give", from: seat, to: action.to, card: action.card });
      if (state.plotDrawn.length === 0) state.queue.shift();
      receivePlot(state, action.to, action.card);
      return;
    }
    case "use-plot":
      playPlotCard(state, seat, action, step);
      return;
    case "pass-plot": {
      if (step.kind !== "plot-window") throw new Error("Nothing to pass");
      event(state, { type: "plot-pass", seat, card: step.card });
      step.at++;
      return;
    }
    case "ready":
      state.ready[seat] = true;
      if (state.ready.every(Boolean)) state.queue.shift();
      return;
    case "vote": {
      state.pendingVotes[seat] = action.approve;
      if (actorsOf(state).length > 0) return;
      if (step.kind === "vote" && step.early) {
        state.queue.shift();
        return;
      }
      const p = lastProposal(state);
      const early = earlyVoters(state);
      p.votes = state.pendingVotes.map((v) => v === true);
      p.votedTalk = talked(state);
      if (early.length > 0) p.earlyVoters = early;
      state.pendingVotes = Array(n).fill(null);
      state.strongLeaderBlocked = false;
      state.queue.shift();
      if (isApproved(p.votes, n)) {
        state.queue.unshift(plotWindow("no-confidence", 0), task("settle-vote"));
      } else {
        state.queue.unshift(task("settle-vote"));
      }
      return;
    }
    case "play":
      state.pendingCards[seat] = action.card;
      if (actorsOf(state).length === 0) state.queue.shift();
      return;
    case "switch": {
      const sergeant = seat;
      if (action.target === null) {
        event(state, { type: "sergeant", sergeant, target: null });
      } else {
        const played = state.pendingCards[action.target];
        if (!played) throw new Error("No card to switch");
        const hand = missionHand(state);
        const other = hand.find((c) => c !== played);
        if (!other || hand.length !== 2) throw new Error("Switch needs a two-card hand");
        state.pendingCards[action.target] = other;
        state.mission.switched = action.target;
        event(state, { type: "sergeant", sergeant, target: action.target, seen: played });
      }
      state.queue.shift();
      return;
    }
    case "set-aside": {
      const seen = state.pendingCards[action.target];
      if (!seen) throw new Error("No card to set aside");
      event(state, { type: "trapper", leader: seat, target: action.target, seen });
      state.mission.setAside = action.target;
      state.queue.shift();
      return;
    }
    case "accuse":
      accuse(state, seat, action.target, step);
      return;
    case "assassinate": {
      const correct = state.characters[action.target] === "commander";
      event(state, { type: "assassination", assassin: seat, target: action.target, correct });
      state.queue.shift();
      if (correct) endGame(state, "spy", "commander-assassinated");
      else endGame(state, "resistance", "commander-survived");
      return;
    }
    case "investigate": {
      state.queue.shift();
      const target = action.target;
      if (state.characters[target] === "dummy-agent") {
        state.queue.unshift({ kind: "show", target, investigator: seat });
        return;
      }
      event(state, {
        type: "investigation",
        investigator: seat,
        target,
        shown: chiefCardOf(state, target),
      });
      return;
    }
    case "show": {
      if (step.kind !== "show") throw new Error("Nothing to show");
      event(state, {
        type: "investigation",
        investigator: step.investigator,
        target: seat,
        shown: action.card,
      });
      state.queue.shift();
      return;
    }
    case "inquire": {
      const inq = state.inquisitor;
      if (!inq) throw new Error("No Inquisitor");
      event(state, {
        type: "inquisitor",
        holder: seat,
        target: action.target,
        seen: state.allegiance[action.target],
      });
      inq.past.push(seat);
      inq.holder = action.target;
      state.queue.shift();
      return;
    }
    case "blame": {
      const correct = state.characters[action.target] === "pretender";
      event(state, { type: "blame", seat, target: action.target, correct });
      state.blameUsed = true;
      state.revealedHunters.push(seat);
      if (correct) {
        const [a, b] = [seat, action.target];
        const ca = state.characters[a];
        const cb = state.characters[b];
        const la = state.allegiance[a];
        const lb = state.allegiance[b];
        if (ca && cb && la && lb) {
          state.characters[a] = cb;
          state.characters[b] = ca;
          state.allegiance[a] = lb;
          state.allegiance[b] = la;
        }
      }
      return;
    }
  }
}

function chiefCardOf(state: GameState, seat: number): ChiefCard {
  const c = state.characters[seat];
  const big = state.record.playerCount >= 7;
  if (c === "chief-resistance") return big ? "resistance-chief" : "chief";
  if (c === "chief-spy") return big ? "spy-chief" : "chief";
  return "not-a-chief";
}

function receivePlot(state: GameState, to: number, card: PlotCardId): void {
  const hand = state.plotHands[to];
  if (!hand) return;
  if (PLOT_CARDS[card].kind !== "now") {
    hand.push(card);
    return;
  }
  // ★: used at once. Establish Confidence is the leader's to use.
  const user = card === "establish-confidence" ? leaderNow(state) : to;
  if (resolveTargets(state, card, user).length === 0) {
    event(state, { type: "plot-play", seat: user, card });
    return;
  }
  state.queue.unshift({ kind: "plot-resolve", seat: user, card });
}

function playPlotCard(
  state: GameState,
  seat: number,
  action: Extract<ResistanceAction, { type: "use-plot" }>,
  step: Step,
): void {
  const card = action.card;
  if (step.kind === "plot-resolve") {
    state.queue.shift();
    const target = action.target;
    switch (card) {
      case "overheard-conversation":
        if (target === undefined) throw new Error("Overheard needs a neighbour");
        event(state, {
          type: "plot-play",
          seat,
          card,
          target,
          seen: state.allegiance[target],
          viewer: seat,
        });
        return;
      case "establish-confidence":
      case "open-up":
        if (target === undefined) throw new Error(`${card} needs a viewer`);
        event(state, {
          type: "plot-play",
          seat,
          card,
          target,
          seen: state.allegiance[seat],
          viewer: target,
        });
        return;
      case "take-responsibility": {
        if (target === undefined || !action.take) throw new Error("Take what, from whom?");
        const from = state.plotHands[target];
        const i = from?.indexOf(action.take) ?? -1;
        if (!from || i < 0) throw new Error("That card isn't there");
        from.splice(i, 1);
        state.plotHands[seat]?.push(action.take);
        event(state, { type: "plot-play", seat, card, target, took: action.take });
        return;
      }
      default:
        throw new Error(`${card} isn't resolved this way`);
    }
  }
  if (step.kind !== "plot-window") throw new Error("No plot card can be used now");
  const hand = state.plotHands[seat];
  const i = hand?.indexOf(card) ?? -1;
  if (!hand || i < 0) throw new Error("Card not held");
  hand.splice(i, 1);
  step.at++;
  switch (card) {
    case "strong-leader":
      event(state, { type: "plot-play", seat, card });
      state.strongLeaderBlocked = true;
      // The rest of the window is moot: the lead moved before anyone acted.
      state.queue.shift();
      return;
    case "no-confidence":
      lastProposal(state).overturnedBy = seat;
      event(state, { type: "plot-play", seat, card });
      state.queue.shift();
      return;
    case "in-the-spotlight":
      if (action.target === undefined) throw new Error("Spotlight on whom?");
      state.mission.spotlight = action.target;
      event(state, { type: "plot-play", seat, card, target: action.target });
      state.queue.shift();
      return;
    case "keeping-a-close-eye": {
      const target = action.target;
      if (target === undefined) throw new Error("Look at whose card?");
      state.mission.lookedAt.push(target);
      event(state, {
        type: "plot-play",
        seat,
        card,
        target,
        seen: state.pendingCards[target] ?? undefined,
        viewer: seat,
      });
      return;
    }
    default:
      throw new Error(`${card} can't be played in a window`);
  }
}

function accuse(state: GameState, seat: number, target: number | null, step: Step): void {
  if (step.kind !== "early-accuse" && step.kind !== "accuse") throw new Error("No accusation now");
  const side: Role = step.kind === "accuse" ? step.side : "spy";
  const early = step.kind === "early-accuse";
  state.queue.shift();
  if (early) state.earlyAccuseUsed = true;
  if (target === null) return;
  if (!state.revealedHunters.includes(seat)) state.revealedHunters.push(seat);
  state.accused[side].push(target);
  const c = state.characters[target];
  const correct =
    side === "resistance" ? c === "chief-spy" : c === "chief-resistance" || c === "coordinator";
  event(state, { type: "accusation", hunter: seat, side, target, correct, early });
  if (correct) {
    endGame(state, side, "chief-accused");
    return;
  }
  // Wrong: the mission just played turns over (*R:hunterResistanceAccuse*).
  const result = lastResolved(state);
  if (result) result.flips = (result.flips ?? 0) + 1;
  // Early: play goes on to the three-of-a-kind check as normal; otherwise re-check.
  if (!early) state.queue.unshift(task("check-three"));
}

function lastResolved(state: GameState) {
  return [...state.record.rounds].reverse().find((r) => r.result)?.result ?? null;
}

function endGame(state: GameState, winner: Role, reason: WinReason, rogue?: number): void {
  const { record } = state;
  record.winner = winner;
  record.winReason = reason;
  record.finalRoles = [...state.allegiance];
  record.rogueWinner = rogue ?? null;
  state.queue = [{ kind: "game-over" }];
  state.phase = "game-over";
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

/** Run tasks and skip empty steps until someone must decide. */
export function advance(state: GameState): void {
  for (let guard = 0; guard < 200; guard++) {
    const item = state.queue[0];
    if (!item) {
      state.queue = [{ kind: "game-over" }];
      break;
    }
    if (item.kind === "task") {
      state.queue.shift();
      runTask(state, item.task);
      continue;
    }
    if (item.kind === "plot-window" && item.order === null) {
      item.order = windowEligible(state, item.card);
      item.at = 0;
    }
    if (item.kind !== "game-over" && actorsOf(state).length === 0) {
      state.queue.shift();
      continue;
    }
    break;
  }
  state.phase = phaseOf(state);
}

function phaseOf(state: GameState): Phase {
  const step = head(state);
  switch (step.kind) {
    case "game-over":
      return "game-over";
    case "discuss":
      return step.topic === "mission"
        ? "after-mission"
        : step.topic === "team"
          ? "discussion"
          : "endgame";
    case "vote":
      return "voting";
    case "play":
    case "sergeant":
    case "trapper":
      return "mission";
    case "plot-window":
      return step.card === "no-confidence"
        ? "voting"
        : step.card === "strong-leader"
          ? "proposing"
          : "mission";
    case "early-accuse":
    case "investigate":
    case "show":
    case "inquire":
      return "after-mission";
    case "accuse":
    case "assassinate":
      return "endgame";
    default:
      return "proposing";
  }
}

function startDiscussion(topic: "team" | "mission" | "assassination"): QueueItem {
  return { kind: "discuss", topic };
}

function runTask(state: GameState, t: Task): void {
  const { record } = state;
  const n = record.playerCount;
  const m = record.variants.modules;
  switch (t) {
    case "begin-round": {
      if (m.defector && roundNumber(state) >= 3) {
        const change = state.loyaltyDeck.shift() ?? false;
        event(state, { type: "loyalty-flip", change });
        if (change) {
          const a = seatOf(state, "defector-resistance");
          const b = seatOf(state, "defector-spy");
          const la = state.allegiance[a];
          const lb = state.allegiance[b];
          if (la && lb) {
            state.allegiance[a] = lb;
            state.allegiance[b] = la;
          }
        }
      }
      state.mission = { spotlight: null, switched: null, lookedAt: [], setAside: null };
      state.queue.unshift(task("begin-proposal"));
      return;
    }
    case "begin-proposal": {
      const first = round(state).proposals.length === 0;
      const at = round(state).proposals.length;
      const items: QueueItem[] = [plotWindow("strong-leader", at)];
      if (first && record.variants.plotCards) items.push(task("draw-plot"));
      items.push({ kind: "propose" });
      if (m.sergeant) items.push({ kind: "assign", token: "sergeant" });
      if (m.hunter && roundNumber(state) < MISSIONS) {
        items.push({ kind: "assign", token: "investigator" });
      }
      items.push(startDiscussion("team"));
      // Opinion Makers vote first (skipped when nobody holds one by then).
      items.push({ kind: "vote", early: true }, { kind: "vote", early: false });
      state.ready = Array(n).fill(false);
      state.pendingVotes = Array(n).fill(null);
      state.queue.unshift(...items);
      return;
    }
    case "draw-plot": {
      const count = Math.min(plotDrawCount(n), state.plotDeck.length);
      const cards = state.plotDeck.splice(0, count);
      if (cards.length === 0) return;
      event(state, { type: "plot-draw", leader: leaderNow(state), cards });
      // A copy: giving a card away must not take it out of the record.
      state.plotDrawn = [...cards];
      state.queue.unshift({ kind: "plot-give" });
      return;
    }
    case "settle-vote": {
      const p = lastProposal(state);
      const pos = tablePosition(record);
      if (p.votes && isApproved(p.votes, n) && p.overturnedBy === undefined) {
        const items: QueueItem[] = [];
        if (m.rogue && watchApplies(state)) items.push({ kind: "assign", token: "watch" });
        items.push(plotWindow("in-the-spotlight", round(state).proposals.length));
        items.push({ kind: "play" });
        if (p.sergeant !== undefined) items.push({ kind: "sergeant" });
        items.push(plotWindow("keeping-a-close-eye", round(state).proposals.length));
        if (m.trapper) items.push({ kind: "trapper" });
        items.push(task("reveal"));
        state.pendingCards = Array(n).fill(null);
        state.mission = { spotlight: null, switched: null, lookedAt: [], setAside: null };
        state.queue.unshift(...items);
        return;
      }
      if (pos.rejections >= MAX_REJECTIONS) {
        endGame(state, "spy", "five-rejections");
        return;
      }
      state.queue.unshift(task("begin-proposal"));
      return;
    }
    case "reveal": {
      reveal(state);
      state.queue.unshift(task("after-reveal"));
      return;
    }
    case "after-reveal": {
      if (rogueWins(state)) return;
      const items: QueueItem[] = [];
      if (earlyAccusationOpen(state)) items.push({ kind: "early-accuse" });
      items.push(task("check-three"));
      state.queue.unshift(...items);
      return;
    }
    case "check-three": {
      if (state.phase === "game-over" || record.winner) return;
      const pos = tablePosition(record);
      if (pos.successes >= WINS_NEEDED) {
        if (m.assassin) {
          state.ready = Array(n).fill(false);
          state.queue.unshift(startDiscussion("assassination"), { kind: "assassinate" });
          return;
        }
        if (m.hunter && seatOf(state, "hunter-resistance") >= 0) {
          if (accuseTargets(state, "resistance", seatOf(state, "hunter-resistance")).length > 0) {
            state.queue.unshift({ kind: "accuse", side: "resistance" });
            return;
          }
        }
        endGame(state, "resistance", "three-successes");
        return;
      }
      if (pos.fails >= WINS_NEEDED) {
        if (m.hunter && seatOf(state, "hunter-spy") >= 0) {
          if (accuseTargets(state, "spy", seatOf(state, "hunter-spy")).length > 0) {
            state.queue.unshift({ kind: "accuse", side: "spy" });
            return;
          }
        }
        endGame(state, "spy", "three-fails");
        return;
      }
      const items: QueueItem[] = [];
      const investigator = investigatorNow(state);
      if (investigator !== null) items.push({ kind: "investigate", investigator });
      items.push(task("inquisitor"));
      state.ready = Array(n).fill(false);
      items.push(startDiscussion("mission"));
      items.push(task("end-round"));
      state.queue.unshift(...items);
      return;
    }
    case "inquisitor": {
      const resolved = record.rounds.filter((r) => r.result).length;
      if (state.inquisitor && resolved >= 2 && resolved <= 4) {
        state.queue.unshift({ kind: "inquire" });
      }
      return;
    }
    case "end-round": {
      if (record.winner) return;
      record.rounds.push({ proposals: [], result: null, events: [] });
      state.queue.unshift(task("begin-round"));
      return;
    }
  }
}

function watchApplies(state: GameState): boolean {
  if (state.record.playerCount > 6) return true;
  const approvedBefore = state.record.rounds.filter((r) => r.result).length;
  return approvedBefore >= 2;
}

function investigatorNow(state: GameState): number | null {
  if (!state.record.variants.modules.hunter) return null;
  const r = [...state.record.rounds].reverse().find((x) => x.result);
  const result = r?.result;
  const proposal = r?.proposals.at(-1);
  if (!result || !proposal || proposal.investigator === undefined) return null;
  return finalSuccess(result) ? proposal.leader : proposal.investigator;
}

function reveal(state: GameState): void {
  const { record } = state;
  const n = record.playerCount;
  const p = lastProposal(state);
  const setAside = state.mission.setAside;
  const counted = p.team.filter((s) => s !== setAside);
  const cards = state.pendingCards.map((c, s) => (p.team.includes(s) ? c : null));
  const shown = counted.map((s) => cards[s]);
  const fails = shown.filter((c) => c === "fail" || c === "chief-fail").length;
  const chiefFails = shown.filter((c) => c === "chief-fail").length;
  const reverses = shown.filter((c) => c === "reverse").length;
  const rogueSuccesses = shown.filter((c) => c === "rogue-success").length;
  let success = fails < failsNeeded(n, p.mission);
  if (reverses === 1) success = !success;
  const m = record.variants.modules;
  round(state).result = {
    talk: talked(state),
    mission: p.mission,
    team: counted,
    fails,
    success,
    ...(m.hunter && n >= 7 ? { chiefFails } : {}),
    ...(m.reverser ? { reverses } : {}),
    ...(m.rogue ? { rogueSuccesses } : {}),
    ...(setAside !== null ? { setAside } : {}),
    ...(state.mission.spotlight !== null
      ? {
          spotlight: {
            seat: state.mission.spotlight,
            card: cards[state.mission.spotlight] ?? "success",
          },
        }
      : {}),
    cards,
  };
  state.pendingCards = Array(n).fill(null);
}

/** A Rogue wins alone on the third success / failure (RULES.md "Rogue Agent"). */
function rogueWins(state: GameState): boolean {
  const { record } = state;
  if (!record.variants.modules.rogue) return false;
  const pos = tablePosition(record);
  const result = lastResolved(state);
  if (!result) return false;
  const counted = record.rounds.flatMap((r) => (r.result ? [r.result] : []));
  const earlier = counted.slice(0, -1);
  const playedOn = (seat: number, card: MissionCard, r: typeof result) =>
    r.team.includes(seat) && r.cards?.[seat] === card;

  const resRogue = state.characters.indexOf("rogue-resistance");
  if (
    resRogue >= 0 &&
    pos.successes >= WINS_NEEDED &&
    finalSuccess(result) &&
    state.allegiance[resRogue] === "resistance" &&
    playedOn(resRogue, "rogue-success", result) &&
    earlier.some((r) => playedOn(resRogue, "rogue-success", r))
  ) {
    endGame(state, "resistance", "rogue", resRogue);
    return true;
  }
  const spyRogue = state.characters.indexOf("rogue-spy");
  if (
    spyRogue >= 0 &&
    pos.fails >= WINS_NEEDED &&
    !finalSuccess(result) &&
    state.allegiance[spyRogue] === "spy" &&
    playedOn(spyRogue, "fail", result) &&
    earlier.some((r) => playedOn(spyRogue, "fail", r))
  ) {
    endGame(state, "spy", "rogue", spyRogue);
    return true;
  }
  return false;
}

/** The spy Hunter may accuse early when the spy Chief failed this mission. */
function earlyAccusationOpen(state: GameState): boolean {
  const { record } = state;
  if (!record.variants.modules.hunter || state.earlyAccuseUsed) return false;
  if (seatOf(state, "hunter-spy") < 0) return false;
  const result = lastResolved(state);
  if (!result || result.success) return false;
  const chiefs = state.characters.flatMap((c, s) => (c === "chief-spy" ? [s] : []));
  if (record.playerCount >= 7) return (result.chiefFails ?? 0) > 0;
  return chiefs.some((s) => result.team.includes(s) && result.cards?.[s] === "fail");
}
